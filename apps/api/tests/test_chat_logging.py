import json
from decimal import Decimal
from pathlib import Path

from sqlalchemy import select

from app.core.ai.embeddings import EmbeddingError
from app.core.models import AiUsage, Chunk
from tests.fakes import FakeChatProvider, FakeEmbedder, vector_pointing_at
from tests.test_chat import ask, parse_events


def read_log(test_settings) -> list[dict]:
    lines = Path(test_settings.query_log_path).read_text(encoding="utf-8").splitlines()
    return [json.loads(line) for line in lines]


def stage(record: dict, name: str) -> dict:
    return next(item for item in record["stages"] if item["stage"] == name)


def add_chunk(session, document_id, position: int, text: str, chunk_index: int = 0) -> Chunk:
    chunk = Chunk(
        document_id=document_id,
        chunk_index=chunk_index,
        text=text,
        embedding=vector_pointing_at(position),
        embedding_model=FakeEmbedder.model_name,
        location={"kind": "text", "start": 0, "end": len(text)},
    )
    session.add(chunk)
    session.commit()
    return chunk


def test_each_query_writes_one_log_line_with_every_stage(client, conversation, fake_ai, session, test_settings):
    chunk = add_chunk(session, conversation["document"]["id"], 3, "Mitochondria make energy.")
    fake_ai(FakeChatProvider(["It makes energy [[S1]]."]), FakeEmbedder(query_position=3))

    ask(client, conversation, question="What does it do?")

    records = read_log(test_settings)
    assert len(records) == 1
    record = records[0]
    assert record["question"] == "What does it do?"
    assert record["rewritten_query"] == "rewritten query"
    assert record["errors"] == []
    assert [item["stage"] for item in record["stages"]] == [
        "rewrite",
        "keyword",
        "embed",
        "dense",
        "fusion",
        "rerank",
        "generation",
    ]
    assert all(isinstance(item["latency_ms"], int) for item in record["stages"])

    dense = stage(record, "dense")
    assert dense["chunks"][0]["chunk_id"] == str(chunk.id)
    assert dense["chunks"][0]["score"] > 0.99

    generation = stage(record, "generation")
    assert generation["status"] == "completed"
    assert generation["model"] == "qwen3:4b"
    assert generation["input_tokens"] == 100
    assert generation["output_tokens"] == 20
    assert generation["answer"] == "It makes energy [[S1]]."
    assert generation["prompt_chunk_ids"] == [str(chunk.id)]
    assert generation["cited_chunk_ids"] == [str(chunk.id)]
    assert "text" not in json.dumps(dense)


def test_rewritten_query_is_searched_and_original_question_is_answered(client, conversation, fake_ai):
    embedder = FakeEmbedder()
    provider = fake_ai(FakeChatProvider(["OK"]), embedder, FakeChatProvider(['"mitochondria function"']))

    ask(client, conversation, question="What does it do?")

    assert embedder.queries == ["mitochondria function"]
    prompt = json.loads(provider.requests[0].messages[-1].content)
    assert prompt["question"] == "What does it do?"


def test_rewrite_sees_history_and_reader_context(client, conversation, fake_ai):
    rewriter = FakeChatProvider(["query"])
    fake_ai(FakeChatProvider(["Answer"]), rewriter=rewriter)
    context = [{"kind": "text", "start": 4, "end": 16, "text": "mitochondria"}]

    ask(client, conversation, question="First?")
    ask(client, conversation, question="And that?", context=context)

    rewrite_data = json.loads(rewriter.requests[1].messages[0].content)
    assert rewrite_data["question"] == "And that?"
    assert rewrite_data["reader_context"] == context
    assert rewrite_data["recent_conversation"] == [{"question": "First?", "answer": "Answer"}]


def test_rewrite_failure_falls_back_to_the_original_question(client, conversation, fake_ai, test_settings):
    embedder = FakeEmbedder()
    fake_ai(FakeChatProvider(["OK"]), embedder, FakeChatProvider([], fail_with="busy"))

    response = ask(client, conversation, question="What is this?")

    assert parse_events(response.text)[-1][1]["status"] == "completed"
    assert embedder.queries == ["What is this?"]
    record = read_log(test_settings)[0]
    assert record["rewritten_query"] == "What is this?"
    assert stage(record, "rewrite")["error"] == "busy"


def test_unavailable_rewrite_model_falls_back(client, conversation, fake_ai, test_settings, monkeypatch):
    embedder = FakeEmbedder()
    fake_ai(FakeChatProvider(["OK"]), embedder)
    monkeypatch.setattr(test_settings, "rewrite_model", "gpt-6-luna")

    ask(client, conversation, question="What is this?")

    assert embedder.queries == ["What is this?"]
    assert stage(read_log(test_settings)[0], "rewrite")["error"] == "Rewrite model is unavailable."


def test_hosted_rewrite_usage_is_recorded(client, conversation, fake_ai, test_settings, monkeypatch, session):
    fake_ai(FakeChatProvider(["OK"]))
    monkeypatch.setattr(test_settings, "rewrite_model", "claude-haiku-5-5")
    monkeypatch.setattr(test_settings, "anthropic_api_key", "key")
    monkeypatch.setattr(test_settings, "chat_daily_limit_usd", Decimal("1"))

    ask(client, conversation)

    usage = session.scalar(select(AiUsage).where(AiUsage.model == "claude-haiku-5-5"))
    assert usage.kind == "chat"
    assert usage.input_tokens == 100
    assert stage(read_log(test_settings)[0], "rewrite")["model"] == "claude-haiku-5-5"


def test_chunks_cut_by_the_evidence_budget_are_logged_as_dropped(client, conversation, fake_ai, session, test_settings):
    document_id = conversation["document"]["id"]
    kept = add_chunk(session, document_id, 3, "a" * 4_000, chunk_index=0)
    dropped = add_chunk(session, document_id, 4, "b" * 4_000, chunk_index=1)
    fake_ai(FakeChatProvider(["OK"]), FakeEmbedder(query_position=3))

    ask(client, conversation)

    generation = stage(read_log(test_settings)[0], "generation")
    assert generation["prompt_chunk_ids"] == [str(kept.id)]
    assert generation["dropped_chunk_ids"] == [str(dropped.id)]


def test_provider_error_is_logged(client, conversation, fake_ai, test_settings):
    fake_ai(FakeChatProvider(["Partial"], fail_with="The model provider is busy."))

    ask(client, conversation)

    generation = stage(read_log(test_settings)[0], "generation")
    assert generation["status"] == "failed"
    assert generation["error"] == "The model provider is busy."
    assert generation["answer"] == "Partial"


def test_logging_failure_never_breaks_a_reply(client, conversation, fake_ai, test_settings, monkeypatch, tmp_path):
    fake_ai(FakeChatProvider(["OK"]))
    monkeypatch.setattr(test_settings, "query_log_path", str(tmp_path))

    response = ask(client, conversation)

    assert parse_events(response.text)[-1][1]["status"] == "completed"


def test_search_notice_is_logged_as_an_error(client, conversation, fake_ai, test_settings):
    class BrokenEmbedder(FakeEmbedder):
        def embed_query(self, text):
            raise EmbeddingError("down")

    fake_ai(FakeChatProvider(["OK"]), BrokenEmbedder())

    ask(client, conversation)

    record = read_log(test_settings)[0]
    assert record["errors"] == ["Library search is unavailable right now. Answering from the reader context only."]
    assert stage(record, "embed")["error"] == "down"


def test_log_never_shows_another_users_chunks(
    client, conversation, fake_ai, session, test_settings, create_user, upload_document
):
    own = add_chunk(session, conversation["document"]["id"], 3, "Mine.")
    _, other_headers = create_user()
    other_document = upload_document(other_headers, content=b"Theirs.")
    add_chunk(session, other_document["id"], 3, "Theirs.")
    fake_ai(FakeChatProvider(["OK"]), FakeEmbedder(query_position=3))

    ask(client, conversation)

    dense = stage(read_log(test_settings)[0], "dense")
    assert [chunk["chunk_id"] for chunk in dense["chunks"]] == [str(own.id)]


def test_cut_off_rewrite_falls_back_to_the_original_question(client, conversation, fake_ai, test_settings):
    embedder = FakeEmbedder()
    rewriter = FakeChatProvider(["We are given the reader's question"], hit_output_limit=True)
    fake_ai(FakeChatProvider(["OK"]), embedder, rewriter)

    ask(client, conversation, question="what are embeddings")

    assert embedder.queries == ["what are embeddings"]
    rewrite_stage = stage(read_log(test_settings)[0], "rewrite")
    assert rewrite_stage["error"] == "Rewrite was cut off."
    assert rewrite_stage["raw_rewrite"] == "We are given the reader's question"


def test_multiline_rewrite_falls_back_to_the_original_question(client, conversation, fake_ai, test_settings):
    embedder = FakeEmbedder()
    fake_ai(FakeChatProvider(["OK"]), embedder, FakeChatProvider(["We are given:\n- a question"]))

    ask(client, conversation, question="what are embeddings")

    assert embedder.queries == ["what are embeddings"]
    assert stage(read_log(test_settings)[0], "rewrite")["error"] == "Rewrite was more than one line."
