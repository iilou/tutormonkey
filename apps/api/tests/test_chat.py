import json
from decimal import Decimal

import pytest
from sqlalchemy import select

from app.core.models import AiUsage, Chunk
from app.features.chat import search, service
from app.features.chat.schemas import ChatInput
from tests.fakes import FakeChatProvider, FakeEmbedder, vector_pointing_at

LOCAL_MODEL = "qwen3:4b"


def parse_events(body: str) -> list[tuple[str, dict]]:
    events = []
    for block in body.strip().split("\n\n"):
        event_line, data_line = block.split("\n")
        events.append((event_line.removeprefix("event: "), json.loads(data_line.removeprefix("data: "))))
    return events


@pytest.fixture
def fake_ai(monkeypatch):
    def use(provider: FakeChatProvider, embedder: FakeEmbedder | None = None) -> FakeChatProvider:
        monkeypatch.setattr(service, "get_chat_provider", lambda model: provider)
        monkeypatch.setattr(search, "get_embedder", lambda: embedder or FakeEmbedder())
        return provider

    return use


@pytest.fixture
def conversation(client, create_user, upload_document):
    user_id, headers = create_user()
    document = upload_document(headers, content=b"The mitochondria is the powerhouse of the cell.")
    created = client.post(f"/documents/{document['id']}/conversations", json={"title": "Chat"}, headers=headers)
    return {"id": created.json()["id"], "document": document, "headers": headers, "user_id": user_id}


def ask(client, conversation, question="What is this about?", model=LOCAL_MODEL, context=None):
    return client.post(
        f"/conversations/{conversation['id']}/messages/stream",
        json={"question": question, "model": model, "context": context or []},
        headers=conversation["headers"],
    )


def test_reply_is_streamed_and_saved(client, conversation, fake_ai):
    fake_ai(FakeChatProvider(["Hello ", "reader."]))

    response = ask(client, conversation)

    assert response.status_code == 200
    events = parse_events(response.text)
    assert [event for event, _ in events] == ["delta", "delta", "done"]
    assert events[-1][1]["status"] == "completed"

    messages = client.get(f"/conversations/{conversation['id']}/messages", headers=conversation["headers"]).json()
    assert [(message["role"], message["content"]) for message in messages] == [
        ("user", "What is this about?"),
        ("assistant", "Hello reader."),
    ]


def test_reader_context_is_sent_to_the_model(client, conversation, fake_ai):
    provider = fake_ai(FakeChatProvider(["OK"]))
    context = [{"kind": "text", "start": 4, "end": 16, "text": "mitochondria"}]

    ask(client, conversation, context=context)

    prompt = json.loads(provider.requests[0].messages[-1].content)
    assert prompt["reader_context"] == context


def test_context_must_match_the_document_type(client, conversation, fake_ai):
    fake_ai(FakeChatProvider(["OK"]))

    response = ask(client, conversation, context=[{"kind": "pdf", "page": 1, "text": "wrong"}])

    assert response.status_code == 422


def test_earlier_turns_are_sent_as_history(client, conversation, fake_ai):
    provider = fake_ai(FakeChatProvider(["Answer"]))

    ask(client, conversation, question="First?")
    ask(client, conversation, question="Second?")

    second_request = provider.requests[1]
    assert [message.content for message in second_request.messages[:2]] == ["First?", "Answer"]


def test_provider_error_saves_a_failed_reply(client, conversation, fake_ai):
    fake_ai(FakeChatProvider(["Partial"], fail_with="The model provider is busy."))

    response = ask(client, conversation)

    events = parse_events(response.text)
    assert ("error", {"detail": "The model provider is busy."}) in events
    assert events[-1][1]["status"] == "failed"


def test_unavailable_model_is_rejected(client, conversation, fake_ai):
    fake_ai(FakeChatProvider(["OK"]))

    response = ask(client, conversation, model="gpt-6-luna")

    assert response.status_code == 422


def test_daily_spending_cap(client, conversation, fake_ai, test_settings, monkeypatch, session):
    fake_ai(FakeChatProvider(["OK"]))
    monkeypatch.setattr(test_settings, "openai_api_key", "key")
    monkeypatch.setattr(test_settings, "chat_daily_limit_usd", Decimal("0.01"))
    session.add(
        AiUsage(
            user_id=conversation["user_id"],
            kind="chat",
            model="gpt-6-luna",
            input_tokens=1,
            output_tokens=1,
            cost=Decimal("0.02"),
        )
    )
    session.commit()

    response = ask(client, conversation, model="gpt-6-luna")

    assert response.status_code == 429


def test_hosted_model_usage_is_recorded(client, conversation, fake_ai, test_settings, monkeypatch, session):
    fake_ai(FakeChatProvider(["OK"]))
    monkeypatch.setattr(test_settings, "openai_api_key", "key")
    monkeypatch.setattr(test_settings, "chat_daily_limit_usd", Decimal("1"))

    ask(client, conversation, model="gpt-6-luna")

    usage = session.scalar(select(AiUsage).where(AiUsage.kind == "chat"))
    assert usage.input_tokens == 100
    assert usage.output_tokens == 20
    assert usage.cost == Decimal("0.00002")


def test_library_evidence_becomes_citations(client, conversation, fake_ai, session):
    document_id = conversation["document"]["id"]
    session.add(
        Chunk(
            document_id=document_id,
            chunk_index=0,
            text="The mitochondria is the powerhouse of the cell.",
            embedding=vector_pointing_at(3),
            embedding_model=FakeEmbedder.model_name,
            location={"kind": "text", "start": 0, "end": 47},
        )
    )
    session.commit()
    provider = fake_ai(FakeChatProvider(["It makes energy [[S1]]. Not [[S9]]."]), FakeEmbedder(query_position=3))

    response = ask(client, conversation)

    prompt = json.loads(provider.requests[0].messages[-1].content)
    assert prompt["library_evidence"][0]["source_id"] == "S1"
    citations = parse_events(response.text)[-1][1]["citations"]
    assert [citation["source_id"] for citation in citations] == ["S1"]
    assert citations[0]["document_id"] == document_id


def test_library_search_can_be_turned_off(client, conversation, fake_ai, test_settings, monkeypatch):
    provider = fake_ai(FakeChatProvider(["OK"]))
    monkeypatch.setattr(test_settings, "library_search_enabled", False)

    ask(client, conversation)

    prompt = json.loads(provider.requests[0].messages[-1].content)
    assert prompt["library_evidence"] == []


def test_models_list_shows_only_available_models(client, create_user, test_settings, monkeypatch):
    _, headers = create_user()

    local_ids = [model["id"] for model in client.get("/models", headers=headers).json()]
    monkeypatch.setattr(test_settings, "environment", "production")
    production_ids = [model["id"] for model in client.get("/models", headers=headers).json()]

    assert LOCAL_MODEL in local_ids
    assert production_ids == []


def test_stopping_early_saves_a_stopped_reply(client, conversation, fake_ai, session):
    fake_ai(FakeChatProvider(["First part. ", "Second part."]))
    chat_input = ChatInput(question="Long answer please", model=LOCAL_MODEL)
    chat = service.start_chat(session, conversation["user_id"], conversation["id"], chat_input)

    events = service.stream_reply(chat)
    first_event = next(events)
    events.close()

    assert first_event.startswith("event: delta")
    messages = client.get(f"/conversations/{conversation['id']}/messages", headers=conversation["headers"]).json()
    assert messages[-1]["status"] == "stopped"
    assert messages[-1]["content"] == "First part. "
