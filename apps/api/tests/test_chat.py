import json
from decimal import Decimal

from sqlalchemy import select

from app.core.ai.chat.models import CHAT_MODELS
from app.core.models import AiUsage, Chunk, Citation, Message
from app.features.chat import reply_events, service
from app.features.chat.schemas import ChatInput
from tests.fakes import FakeChatProvider, FakeEmbedder, fake_chat_ai, vector_pointing_at

LOCAL_MODEL = "qwen3:4b"


def parse_events(body: str) -> list[tuple[str, dict]]:
    events = []
    for block in body.strip().split("\n\n"):
        event_line, data_line = block.split("\n")
        events.append((event_line.removeprefix("event: "), json.loads(data_line.removeprefix("data: "))))
    return events


def ask(
    client,
    conversation,
    question="What is this about?",
    model=LOCAL_MODEL,
    context=None,
    document_id=None,
    scope=None,
    course_id=None,
    page=None,
):
    if document_id is None:
        document_id = conversation["document"]["id"]
    body = {
        "question": question,
        "model": model,
        "document_id": document_id,
        "context": context or [],
    }
    if page is not None:
        body["page"] = page
    if scope is not None:
        body["scope"] = scope
    if course_id is not None:
        body["course_id"] = course_id
    return client.post(
        f"/conversations/{conversation['id']}/messages/stream",
        json=body,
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
    context = [{"kind": "pdf", "page": 1, "text": "mitochondria"}]

    ask(client, conversation, context=context)

    prompt = json.loads(provider.requests[0].messages[-1].content)
    assert prompt["reader_context"] == [{"document": "notes.pdf", **context[0]}]


def test_reader_context_is_stored_with_its_document(client, session, conversation, fake_ai):
    fake_ai(FakeChatProvider(["OK"]))
    context = [{"kind": "pdf", "page": 1, "text": "mitochondria"}]

    ask(client, conversation, context=context)

    query = (
        select(Message.reader_context).where(Message.conversation_id == conversation["id"]).order_by(Message.created_at)
    )
    stored = session.scalars(query).all()
    expected = [{**context[0], "document_id": conversation["document"]["id"]}]
    assert stored == [expected, expected]


def test_null_characters_are_removed_before_saving(client, session, conversation, fake_ai):
    fake_ai(FakeChatProvider(["OK"]))
    context = [{"kind": "pdf", "page": 1, "text": "mito\x00chondria"}]

    response = ask(client, conversation, question="What\x00 is this?", context=context)

    assert response.status_code == 200
    query = select(Message).where(Message.conversation_id == conversation["id"], Message.role == "user")
    question = session.scalars(query).one()
    assert question.content == "What is this?"
    assert question.reader_context[0]["text"] == "mitochondria"


def test_one_conversation_can_be_used_from_two_documents(client, conversation, upload_document, fake_ai):
    provider = fake_ai(FakeChatProvider(["OK"]))
    other_document = upload_document(conversation["headers"], title="other.pdf")
    context = [{"kind": "pdf", "page": 1, "text": "Hello"}]

    ask(client, conversation, question="First?")
    response = ask(client, conversation, question="Second?", context=context, document_id=other_document["id"])

    assert response.status_code == 200
    prompt = json.loads(provider.requests[-1].messages[-1].content)
    assert prompt["reader_context"][0]["document"] == "other.pdf"


def test_chat_refuses_another_users_document(client, conversation, create_user, upload_document, fake_ai):
    fake_ai(FakeChatProvider(["OK"]))
    _, stranger_headers = create_user()
    stranger_document = upload_document(stranger_headers)

    response = ask(client, conversation, document_id=stranger_document["id"])

    assert response.status_code == 404


def test_chat_refuses_another_users_conversation(client, conversation, create_user, upload_document, fake_ai):
    fake_ai(FakeChatProvider(["OK"]))
    _, stranger_headers = create_user()
    stranger_document = upload_document(stranger_headers)
    stranger_view = {**conversation, "headers": stranger_headers}

    response = ask(client, stranger_view, document_id=stranger_document["id"])

    assert response.status_code == 404


def test_context_must_match_the_document_type(client, conversation, fake_ai):
    fake_ai(FakeChatProvider(["OK"]))

    response = ask(client, conversation, context=[{"kind": "slide", "slide": 1, "text": "wrong"}])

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


def test_global_daily_cap_blocks_paid_models(client, conversation, fake_ai, test_settings, monkeypatch, session):
    fake_ai(FakeChatProvider(["OK"]))
    monkeypatch.setattr(test_settings, "openai_api_key", "key")
    monkeypatch.setattr(test_settings, "global_daily_limit_usd", Decimal("0.01"))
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
    monkeypatch.setattr(test_settings, "global_daily_limit_usd", Decimal("1"))

    ask(client, conversation, model="gpt-6-luna")

    usage = session.scalar(select(AiUsage).where(AiUsage.kind == "chat", AiUsage.model == "gpt-6-luna"))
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
            location={"kind": "pdf", "page": 1},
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
    saved = session.scalars(select(Citation).where(Citation.document_id == document_id)).all()
    assert [(citation.source_id, citation.position) for citation in saved] == [("S1", 0)]


def test_evidence_uses_the_display_name(client, conversation, fake_ai, session):
    document_id = conversation["document"]["id"]
    session.add(
        Chunk(
            document_id=document_id,
            chunk_index=0,
            text="The mitochondria is the powerhouse of the cell.",
            embedding=vector_pointing_at(3),
            embedding_model=FakeEmbedder.model_name,
            location={"kind": "pdf", "page": 1},
        )
    )
    session.commit()
    rename = {"display_name": "Cell biology"}
    client.patch(f"/documents/{document_id}", json=rename, headers=conversation["headers"])
    provider = fake_ai(FakeChatProvider(["Energy [[S1]]."]), FakeEmbedder(query_position=3))

    response = ask(client, conversation)

    prompt = json.loads(provider.requests[0].messages[-1].content)
    assert prompt["library_evidence"][0]["document"] == "Cell biology"
    citations = parse_events(response.text)[-1][1]["citations"]
    assert citations[0]["display_name"] == "Cell biology"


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


def test_stopping_early_saves_a_stopped_reply(client, conversation, session):
    ai = fake_chat_ai(FakeChatProvider(["First part. ", "Second part."]))
    chat_input = ChatInput(
        question="Long answer please",
        model=LOCAL_MODEL,
        document_id=conversation["document"]["id"],
    )
    chat = service.start_chat(
        session,
        conversation["user_id"],
        conversation["id"],
        chat_input,
        ai,
    )

    events = reply_events.stream_reply(chat)
    first_event = next(events)
    events.close()

    assert first_event.startswith("event: delta")
    messages = client.get(f"/conversations/{conversation['id']}/messages", headers=conversation["headers"]).json()
    assert messages[-1]["status"] == "stopped"
    assert messages[-1]["content"] == "First part. "


def test_every_chat_model_has_its_cost_level():
    levels = {model.id: model.cost_level for model in CHAT_MODELS}

    assert levels == {
        "gpt-6-luna": "cheap",
        "claude-haiku-5-5": "cheap",
        "gpt-6.2-sol": "pricey",
        "claude-sonnet-5-5": "pricey",
        "qwen3:4b": "free",
        "llama3.2:3b": "free",
    }


def test_models_list_reports_cost_level(client, create_user):
    _, headers = create_user()

    models = client.get("/models", headers=headers).json()
    levels = {model["id"]: model["cost_level"] for model in models}

    assert levels["qwen3:4b"] == "free"
    assert levels["llama3.2:3b"] == "free"


def test_the_document_and_page_are_recorded(client, conversation, fake_ai, session):
    fake_ai(FakeChatProvider(["OK"]))

    ask(client, conversation, page=12)

    messages = session.scalars(select(Message).where(Message.conversation_id == conversation["id"])).all()
    places = {(message.role, str(message.document_id), message.page) for message in messages}
    document_id = conversation["document"]["id"]
    assert places == {("user", document_id, 12), ("assistant", document_id, 12)}


def test_a_page_below_one_is_refused(client, conversation, fake_ai):
    fake_ai(FakeChatProvider(["OK"]))

    assert ask(client, conversation, page=0).status_code == 422
