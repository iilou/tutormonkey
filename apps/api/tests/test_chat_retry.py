import json
from decimal import Decimal

import pytest
from sqlalchemy import func, select, update

from app.core.models import AiUsage, Annotation, Message
from app.features.chat import reply_events, retry
from app.features.chat.schemas import RetryInput
from tests.fakes import FakeChatProvider, fake_chat_ai
from tests.test_chat import LOCAL_MODEL, ask, parse_events


def list_messages(client, conversation) -> list[dict]:
    return client.get(f"/conversations/{conversation['id']}/messages", headers=conversation["headers"]).json()


def newest_question(client, conversation) -> dict:
    questions = [message for message in list_messages(client, conversation) if message["role"] == "user"]
    return questions[-1]


def retry_reply(client, conversation, question_id=None, model=LOCAL_MODEL, headers=None, **scope):
    if question_id is None:
        question_id = newest_question(client, conversation)["id"]
    return client.post(
        f"/conversations/{conversation['id']}/messages/{question_id}/retry",
        json={"model": model, **scope},
        headers=headers or conversation["headers"],
    )


def contents(client, conversation) -> list[tuple[str, str]]:
    return [(message["content"], message["status"]) for message in list_messages(client, conversation)]


def test_a_retry_replaces_a_failed_reply(client, conversation, fake_ai):
    fake_ai(FakeChatProvider([], fail_with="Busy."))
    ask(client, conversation, question="Why?")
    fake_ai(FakeChatProvider(["Because."]))

    response = retry_reply(client, conversation)

    assert parse_events(response.text)[-1][1]["status"] == "completed"
    assert contents(client, conversation) == [("Why?", "completed"), ("Because.", "completed")]


def test_a_retry_replaces_a_finished_reply(client, conversation, fake_ai):
    fake_ai(FakeChatProvider(["Old."]))
    ask(client, conversation, question="Why?")
    fake_ai(FakeChatProvider(["New."]))

    retry_reply(client, conversation)

    assert contents(client, conversation) == [("Why?", "completed"), ("New.", "completed")]


def test_a_question_that_never_got_a_reply_can_be_retried(client, conversation, fake_ai, session):
    fake_ai(FakeChatProvider(["Answer."]))
    ask(client, conversation, question="Why?")
    session.query(Message).filter(Message.role == "assistant").delete()
    session.commit()

    retry_reply(client, conversation)

    assert contents(client, conversation) == [("Why?", "completed"), ("Answer.", "completed")]


def test_a_failed_retry_keeps_the_old_reply_and_records_its_cost(client, conversation, fake_ai, session):
    fake_ai(FakeChatProvider(["Old."]))
    ask(client, conversation, question="Why?")
    old_reply = list_messages(client, conversation)[-1]
    calls_before = session.scalar(select(func.count()).where(AiUsage.kind == "chat"))
    fake_ai(FakeChatProvider(["Half"], fail_with="Busy."))

    response = retry_reply(client, conversation)

    events = parse_events(response.text)
    assert ("error", {"detail": "Busy."}) in events
    assert events[-1][1]["message_id"] == old_reply["id"]
    assert list_messages(client, conversation)[-1] == old_reply
    session.expire_all()
    assert session.scalar(select(func.count()).where(AiUsage.kind == "chat")) == calls_before * 2


def test_a_stopped_retry_keeps_the_old_reply(client, conversation, fake_ai, session):
    fake_ai(FakeChatProvider(["Old."]))
    ask(client, conversation, question="Why?")
    question_id = newest_question(client, conversation)["id"]
    chat = retry.start_retry(
        session,
        conversation["user_id"],
        conversation["id"],
        question_id,
        RetryInput(model=LOCAL_MODEL),
        fake_chat_ai(FakeChatProvider(["First. ", "Second."])),
    )
    assert not session.in_transaction()

    events = reply_events.stream_reply(chat)
    next(events)
    events.close()

    assert contents(client, conversation)[-1] == ("Old.", "completed")


def test_a_retry_that_fails_again_leaves_one_failed_reply(client, conversation, fake_ai):
    fake_ai(FakeChatProvider([], fail_with="Busy."))
    ask(client, conversation, question="Why?")

    retry_reply(client, conversation)

    assert contents(client, conversation) == [("Why?", "completed"), ("", "failed")]


def test_a_retry_reuses_the_page_and_passages_but_not_the_old_answer(client, conversation, fake_ai, session):
    fake_ai(FakeChatProvider(["First answer."]))
    ask(client, conversation, question="First?")
    context = [{"kind": "pdf", "page": 1, "text": "mitochondria"}]
    ask(client, conversation, question="Second?", context=context, page=7)
    provider = fake_ai(FakeChatProvider(["Better."]))

    retry_reply(client, conversation, scope="document")

    request = provider.requests[-1]
    assert [message.content for message in request.messages[:-1]] == ["First?", "First answer."]
    prompt = json.loads(request.messages[-1].content)
    assert prompt["reader_context"] == [{"document": "notes.pdf", **context[0]}]
    reply = session.scalars(select(Message).order_by(Message.created_at.desc())).first()
    assert (reply.page, reply.scope) == (7, "document")
    assert reply.reader_context == [{**context[0], "document_id": conversation["document"]["id"]}]


def test_only_the_newest_question_can_be_retried(client, conversation, fake_ai):
    fake_ai(FakeChatProvider(["Answer."]))
    ask(client, conversation, question="First?")
    first_id = newest_question(client, conversation)["id"]
    ask(client, conversation, question="Second?")

    response = retry_reply(client, conversation, question_id=first_id)

    assert response.status_code == 409
    assert len(list_messages(client, conversation)) == 4


def test_a_reply_cannot_be_retried_as_a_question(client, conversation, fake_ai):
    fake_ai(FakeChatProvider(["Answer."]))
    ask(client, conversation)
    reply_id = list_messages(client, conversation)[-1]["id"]

    assert retry_reply(client, conversation, question_id=reply_id).status_code == 404


def test_a_reply_with_a_quiz_cannot_be_replaced(client, conversation, fake_ai, session):
    fake_ai(FakeChatProvider(["Answer."]))
    ask(client, conversation)
    session.execute(update(Message).where(Message.role == "assistant").values(quiz_request={"prompt": "Quiz me"}))
    session.commit()

    response = retry_reply(client, conversation)

    assert response.status_code == 409
    assert contents(client, conversation)[-1] == ("Answer.", "completed")


def test_a_question_about_a_deleted_document_cannot_be_retried(client, conversation, fake_ai):
    fake_ai(FakeChatProvider(["Answer."]))
    ask(client, conversation)
    client.delete(f"/documents/{conversation['document']['id']}", headers=conversation["headers"])

    response = retry_reply(client, conversation)

    assert response.status_code == 409
    assert contents(client, conversation)[-1] == ("Answer.", "completed")


def test_a_saved_annotation_survives_a_retry(client, conversation, fake_ai, session):
    fake_ai(FakeChatProvider(["Old."]))
    ask(client, conversation)
    reply_id = list_messages(client, conversation)[-1]["id"]
    annotation = Annotation(
        document_id=conversation["document"]["id"], message_id=reply_id, page=1, title="Kept", content="Old."
    )
    session.add(annotation)
    session.commit()
    fake_ai(FakeChatProvider(["New."]))

    retry_reply(client, conversation)

    session.refresh(annotation)
    assert (annotation.content, annotation.message_id) == ("Old.", None)


@pytest.mark.parametrize("is_own_conversation", [False, True])
def test_other_users_cannot_retry_a_reply(client, conversation, create_user, fake_ai, is_own_conversation):
    fake_ai(FakeChatProvider(["Answer."]))
    ask(client, conversation)
    question_id = newest_question(client, conversation)["id"]
    _, stranger_headers = create_user()
    target = conversation
    if is_own_conversation:
        target = {
            "id": client.post("/conversations", json={"title": "Chat"}, headers=stranger_headers).json()["id"],
            "headers": stranger_headers,
        }

    response = retry_reply(client, target, question_id=question_id, headers=stranger_headers)

    assert response.status_code == 404
    assert contents(client, conversation)[-1] == ("Answer.", "completed")


def test_a_retry_is_refused_without_credit(client, conversation, fake_ai, test_settings, monkeypatch, session):
    fake_ai(FakeChatProvider(["Answer."]))
    ask(client, conversation)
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

    response = retry_reply(client, conversation, model="gpt-6-luna")

    assert response.status_code == 429
    assert contents(client, conversation)[-1] == ("Answer.", "completed")
