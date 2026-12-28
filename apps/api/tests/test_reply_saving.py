from uuid import UUID

from sqlalchemy import select, update

from app.core.models import AiUsage, Chunk, Citation, Document, Message
from app.features.chat import reply_events, retry, service
from app.features.chat.reply_events import CHAT_DELETED_MESSAGE
from app.features.chat.schemas import ChatInput, RetryInput
from tests.fakes import FakeChatProvider, fake_chat_ai, understands, vector_pointing_at
from tests.test_chat import LOCAL_MODEL, ask, parse_events
from tests.test_chat_retry import contents, list_messages, newest_question


def start(session, conversation, provider, document_id=None, **ai):
    chat_input = ChatInput(
        question="Why?", model=LOCAL_MODEL, document_id=document_id or conversation["document"]["id"], context=[]
    )
    return reply_events.stream_reply(
        service.start_chat(
            session, conversation["user_id"], UUID(conversation["id"]), chat_input, fake_chat_ai(provider, **ai)
        )
    )


def finish(events) -> list[tuple[str, dict]]:
    return parse_events("".join(events))


def add_chunk(session, document_id: str) -> None:
    chunk = Chunk(
        document_id=document_id,
        chunk_index=0,
        text="Cells make energy.",
        embedding=vector_pointing_at(0),
        embedding_model="fake-embedder",
        location={"kind": "pdf", "page": 1},
    )
    session.add(chunk)
    session.execute(update(Document).where(Document.id == document_id).values(index_status="ready"))
    session.commit()


def reply_usage(session, conversation) -> list[tuple[int, int]]:
    session.expire_all()
    query = select(AiUsage.input_tokens, AiUsage.output_tokens).where(
        AiUsage.user_id == conversation["user_id"], AiUsage.kind == "chat"
    )
    return [tuple(row) for row in session.execute(query)]


def start_retry(session, conversation, question_id, provider, **ai):
    return reply_events.stream_reply(
        retry.start_retry(
            session,
            conversation["user_id"],
            conversation["id"],
            question_id,
            RetryInput(model=LOCAL_MODEL),
            fake_chat_ai(provider, **ai),
        )
    )


def test_deleting_the_chat_mid_reply_still_charges_and_says_so(client, session, conversation):
    events = start(session, conversation, FakeChatProvider(["First. ", "Second."]))
    next(events)

    client.delete(f"/conversations/{conversation['id']}", headers=conversation["headers"])
    rest = finish(events)

    assert rest == [("delta", {"text": "Second."}), ("error", {"detail": CHAT_DELETED_MESSAGE})]
    assert reply_usage(session, conversation) == [(100, 20), (100, 20)]


def test_deleting_the_chat_before_a_quiz_intro_says_so(client, session, conversation):
    events = start(session, conversation, FakeChatProvider(["Unused"]), rewriter=understands(wants_quiz=True))
    client.delete(f"/conversations/{conversation['id']}", headers=conversation["headers"])

    assert finish(events) == [("error", {"detail": CHAT_DELETED_MESSAGE})]


def test_a_reply_stopped_after_its_chat_was_deleted_is_charged(client, session, conversation):
    events = start(session, conversation, FakeChatProvider(["First. ", "Second."]))
    next(events)
    client.delete(f"/conversations/{conversation['id']}", headers=conversation["headers"])

    events.close()

    assert len(reply_usage(session, conversation)) == 2


def test_a_reply_outlives_the_document_it_was_asked_in_and_cites(client, session, conversation):
    document_id = conversation["document"]["id"]
    add_chunk(session, document_id)
    events = start(session, conversation, FakeChatProvider(["Cells ", "do [[S1]]."]))
    next(events)

    client.delete(f"/documents/{document_id}?confirm_emptied=true", headers=conversation["headers"])
    done = finish(events)[-1]

    assert done[0] == "done"
    assert done[1]["status"] == "completed"
    assert [(item["document_id"], item["available"]) for item in done[1]["citations"]] == [(None, False)]
    saved = list_messages(client, conversation)[-1]
    assert saved["content"] == "Cells do [[S1]]."
    assert [(item["document_id"], item["available"]) for item in saved["citations"]] == [(None, False)]
    assert session.scalars(select(Citation.document_id)).all() == [None]


def test_two_retries_at_once_leave_one_reply(client, session, conversation, fake_ai):
    fake_ai(FakeChatProvider(["Old."]))
    ask(client, conversation, question="Why?")
    question_id = newest_question(client, conversation)["id"]
    first = start_retry(session, conversation, question_id, FakeChatProvider(["First."]))
    second = start_retry(session, conversation, question_id, FakeChatProvider(["Second."]))
    next(first)
    next(second)

    finish(first)
    finish(second)

    assert contents(client, conversation) == [("Why?", "completed"), ("Second.", "completed")]
    fake_ai(FakeChatProvider(["Third."]))
    finish(start_retry(session, conversation, question_id, FakeChatProvider(["Third."])))
    assert contents(client, conversation)[-1] == ("Third.", "completed")


def test_a_retry_keeps_a_reply_that_got_a_quiz_meanwhile(client, session, conversation, fake_ai):
    fake_ai(FakeChatProvider(["Old."]))
    ask(client, conversation, question="Why?")
    question_id = newest_question(client, conversation)["id"]
    events = start_retry(session, conversation, question_id, FakeChatProvider(["New."]))
    next(events)
    session.execute(update(Message).where(Message.role == "assistant").values(quiz_request={"prompt": "Quiz me"}))
    session.commit()

    finish(events)

    assert contents(client, conversation)[-1] == ("Old.", "completed")


def test_a_retry_leaves_later_questions_alone(client, session, conversation, fake_ai):
    fake_ai(FakeChatProvider(["Old."]))
    ask(client, conversation, question="Why?")
    question_id = newest_question(client, conversation)["id"]
    events = start_retry(session, conversation, question_id, FakeChatProvider(["New."]))
    next(events)
    fake_ai(FakeChatProvider(["Later answer."]))
    ask(client, conversation, question="Later?")

    finish(events)

    kept = [content for content, _ in contents(client, conversation)]
    assert "Later answer." in kept
    assert "New." in kept
    assert "Old." not in kept
