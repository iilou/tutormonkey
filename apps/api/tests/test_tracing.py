import json
from datetime import UTC, datetime, timedelta

import pytest

from app.core import tracing
from app.core.ai.chat.base import (
    ChatProviderError,
    ChatRequest,
    PromptMessage,
    output_speed,
    stream_chat,
)
from app.core.ai.chat.models import find_available_chat_model
from app.core.ai.embeddings.base import EmbeddingError, embed_query
from app.core.ai.rerankers.base import rerank_documents
from app.core.credits import is_global_limit_reached
from app.core.models import AiUsage, Chunk
from app.features.chat import rerank, rewrite, search, service
from tests.fakes import FakeChatProvider, FakeEmbedder, FakeReranker, vector_pointing_at


class BrokenEmbedder(FakeEmbedder):
    def embed_query(self, text):
        raise EmbeddingError("down")


@pytest.fixture
def traces(langfuse_client, span_exporter):
    langfuse_client.flush()
    span_exporter.clear()

    def finished() -> dict:
        langfuse_client.flush()
        return {span.name: span for span in span_exporter.get_finished_spans()}

    return finished


def fail_export(spans):
    raise RuntimeError("Langfuse is unreachable.")


def make_request(prompt_version: str = "chat-v1") -> ChatRequest:
    model = find_available_chat_model("qwen3:4b")
    return ChatRequest(model, "Be brief.", [PromptMessage("user", "Hi?")], prompt_version)


def attribute(span, name: str):
    value = span.attributes[f"langfuse.observation.{name}"]
    try:
        return json.loads(value)
    except (TypeError, ValueError):
        return value


def test_chat_generation_records_model_usage_cost_and_first_token(traces):
    provider = FakeChatProvider(["Hello ", "reader."])

    events = list(stream_chat(provider, make_request()))

    assert len(events) == 3
    generation = traces()["chat"]
    assert attribute(generation, "type") == "generation"
    assert attribute(generation, "model.name") == "qwen3:4b"
    assert attribute(generation, "output") == "Hello reader."
    assert attribute(generation, "usage_details") == {"input": 100, "output": 20}
    assert attribute(generation, "cost_details") == {"total": 0.0}
    assert attribute(generation, "input")[0] == {"role": "system", "content": "Be brief."}
    assert attribute(generation, "metadata.prompt_version") == "chat-v1"
    assert "langfuse.observation.completion_start_time" in generation.attributes


def test_output_speed_counts_from_the_first_token():
    two_seconds_ago = datetime.now(UTC) - timedelta(seconds=2)

    assert output_speed(20, two_seconds_ago) == pytest.approx(10, rel=0.05)
    assert output_speed(20, None) is None


def test_chat_generation_records_errors_and_reraises(traces):
    provider = FakeChatProvider(["Half"], fail_with="The model is busy.")

    with pytest.raises(ChatProviderError, match="The model is busy."):
        list(stream_chat(provider, make_request()))

    generation = traces()["chat"]
    assert attribute(generation, "level") == "ERROR"
    assert attribute(generation, "status_message") == "The model is busy."
    assert attribute(generation, "output") == "Half"


def test_stopped_chat_generation_is_still_ended(traces):
    stream = stream_chat(FakeChatProvider(["One ", "two."]), make_request())

    next(stream)
    stream.close()

    generation = traces()["chat"]
    assert attribute(generation, "level") == "WARNING"
    assert attribute(generation, "output") == "One "


def test_embedding_and_rerank_record_tokens_and_cost(traces):
    embed_query(FakeEmbedder(), "cells")
    rerank_documents(FakeReranker(), "cells", ["a", "b"])

    spans = traces()
    embedding = spans["embed-query"]
    assert attribute(embedding, "type") == "embedding"
    assert attribute(embedding, "model.name") == "fake-embedder"
    assert attribute(embedding, "usage_details") == {"input": 5}
    reranking = spans["rerank"]
    assert attribute(reranking, "type") == "generation"
    assert attribute(reranking, "usage_details") == {"input": 14}
    assert attribute(reranking, "output") == {"scores": [2.0, 1.0]}


def test_chat_reply_trace_nests_every_step(client, conversation, session, traces, monkeypatch):
    add_chunk(session, conversation)
    use_traced_fakes(monkeypatch)

    response = ask(client, conversation)

    assert response.status_code == 200
    spans = traces()
    root = spans["chat-reply"]
    assert root.parent is None
    for name in ("rewrite", "retrieve", "chat", "save-reply"):
        assert spans[name].parent.span_id == root.context.span_id
    for name in ("keyword-search", "embed-query", "vector-search", "rerank"):
        assert spans[name].parent.span_id == spans["retrieve"].context.span_id
    assert root.attributes["user.id"] == str(conversation["user_id"])
    assert root.attributes["session.id"] == conversation["id"]
    assert attribute(root, "output") == "It makes energy [[S1]]."
    assert attribute(root, "metadata.prompt_version") == "chat-v3"
    assert attribute(spans["retrieve"], "output")["passages"][0]["text"].startswith("The mitochondria")


def test_search_steps_record_ranked_results(client, conversation, session, traces, monkeypatch):
    chunk = add_chunk(session, conversation)
    use_traced_fakes(monkeypatch)

    ask(client, conversation)

    spans = traces()
    for name in ("keyword-search", "vector-search"):
        first = attribute(spans[name], "output")["results"][0]
        assert first["rank"] == 1
        assert first["chunk_id"] == str(chunk.id)
        assert first["display_name"] == conversation["document"]["display_name"]
        assert first["location"] == {"kind": "text", "start": 0, "end": 47}
        assert isinstance(first["score"], float)


def test_chat_still_works_when_tracing_breaks(client, conversation, session, span_exporter, traces, monkeypatch):
    monkeypatch.setattr(span_exporter, "export", fail_export)
    add_chunk(session, conversation)
    use_traced_fakes(monkeypatch)

    response = ask(client, conversation)
    traces()

    assert response.status_code == 200
    assert '"status": "completed"' in response.text
    assert session.query(AiUsage).filter(AiUsage.kind == "chat").count() == 2


def test_budget_checks_are_not_traced(session, traces):
    is_global_limit_reached(session)

    assert "budget-check" not in traces()


def test_record_fallback_is_a_warning_event(traces):
    tracing.record_fallback("keyword-search", "The database is down.")

    event = traces()["keyword-search-fallback"]
    assert attribute(event, "type") == "event"
    assert attribute(event, "level") == "WARNING"
    assert attribute(event, "status_message") == "The database is down."


def test_multiline_rewrite_records_a_fallback_under_the_reply(client, conversation, session, traces, monkeypatch):
    add_chunk(session, conversation)
    use_traced_fakes(monkeypatch)
    rewriter = FakeChatProvider(["line one\nline two"])
    monkeypatch.setattr(rewrite, "get_chat_provider", lambda model: rewriter)

    ask(client, conversation)

    spans = traces()
    fallback = spans["rewrite-fallback"]
    assert fallback.parent.span_id == spans["chat-reply"].context.span_id
    assert attribute(fallback, "level") == "WARNING"
    assert attribute(fallback, "status_message") == "The rewrite was more than one line."


def test_failed_rerank_records_a_fallback_under_retrieve(client, conversation, session, traces, monkeypatch):
    add_chunk(session, conversation)
    use_traced_fakes(monkeypatch)
    monkeypatch.setattr(rerank, "get_reranker", lambda: FakeReranker(fail=True))

    ask(client, conversation)

    spans = traces()
    fallback = spans["rerank-fallback"]
    assert fallback.parent.span_id == spans["retrieve"].context.span_id
    assert attribute(fallback, "status_message") == "Reranker is down."


def test_failed_query_embedding_records_a_fallback(client, conversation, session, traces, monkeypatch):
    add_chunk(session, conversation)
    use_traced_fakes(monkeypatch)
    monkeypatch.setattr(search, "get_embedder", lambda: BrokenEmbedder())

    ask(client, conversation)

    fallback = traces()["dense-search-fallback"]
    assert attribute(fallback, "level") == "WARNING"
    assert attribute(fallback, "status_message") == "Query embedding failed: down"


def test_chat_still_works_when_a_fallback_fires_and_tracing_breaks(
    client,
    conversation,
    session,
    span_exporter,
    traces,
    monkeypatch,
):
    monkeypatch.setattr(span_exporter, "export", fail_export)
    add_chunk(session, conversation)
    use_traced_fakes(monkeypatch)
    monkeypatch.setattr(rerank, "get_reranker", lambda: FakeReranker(fail=True))

    response = ask(client, conversation)
    traces()

    assert response.status_code == 200
    assert '"status": "completed"' in response.text


def test_tracing_is_off_without_keys(test_settings, monkeypatch):
    monkeypatch.setattr(test_settings, "tracing_enabled", True)
    monkeypatch.setattr(test_settings, "langfuse_public_key", None)

    assert not tracing.should_trace()


def add_chunk(session, conversation) -> Chunk:
    chunk = Chunk(
        document_id=conversation["document"]["id"],
        chunk_index=0,
        text="The mitochondria is the powerhouse of the cell.",
        embedding=vector_pointing_at(3),
        embedding_model=FakeEmbedder.model_name,
        location={"kind": "text", "start": 0, "end": 47},
    )
    session.add(chunk)
    session.commit()
    return chunk


def use_traced_fakes(monkeypatch) -> None:
    reply = FakeChatProvider(["It makes energy [[S1]]."])
    rewriter = FakeChatProvider(["mitochondria energy"])
    monkeypatch.setattr(service, "get_chat_provider", lambda model: reply)
    monkeypatch.setattr(rewrite, "get_chat_provider", lambda model: rewriter)
    monkeypatch.setattr(search, "get_embedder", lambda: FakeEmbedder(query_position=3))
    monkeypatch.setattr(rerank, "get_reranker", lambda: FakeReranker())


def ask(client, conversation):
    return client.post(
        f"/conversations/{conversation['id']}/messages/stream",
        json={
            "question": "What does it do?",
            "model": "qwen3:4b",
            "document_id": conversation["document"]["id"],
            "context": [],
        },
        headers=conversation["headers"],
    )
