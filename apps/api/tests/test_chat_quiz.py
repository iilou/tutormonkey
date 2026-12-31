import json
from uuid import UUID

import pytest

from app.core.models import Document, Message
from app.features.chat import service
from app.features.chat.prompt import (
    APP_INSTRUCTIONS,
    QUIZ_FOLLOWS_INSTRUCTIONS,
    SEARCHED_INSTRUCTIONS,
    TUTOR_INSTRUCTIONS,
)
from app.features.chat.quiz_request import NOT_INDEXED_NOTICE, build_quiz_request, describe_quiz
from app.features.chat.schemas import ChatInput
from app.features.chat.understand import Understanding
from tests.fakes import FakeChatProvider, FakeEmbedder, FakeQuizProvider, fake_chat_ai, understands
from tests.quizzes import CHOICE_QUESTION
from tests.test_chat import ask, parse_events

ANSWER_INSTRUCTIONS = TUTOR_INSTRUCTIONS + SEARCHED_INSTRUCTIONS + APP_INSTRUCTIONS


@pytest.fixture
def chatting(reader):
    return {
        "id": reader.add_conversation(),
        "document": {"id": str(reader.document_id)},
        "headers": reader.headers,
        "user_id": reader.user_id,
    }


def last_message(reader) -> Message:
    return reader.session.query(Message).order_by(Message.created_at.desc()).first()


def read_prompt(provider: FakeChatProvider) -> dict:
    return json.loads(provider.requests[-1].messages[-1].content)


def test_a_quiz_request_gets_a_short_reply_without_a_chat_call(client, reader, chatting, fake_ai):
    embedder = FakeEmbedder()
    understander = understands(wants_quiz=True, start_page=10, end_page=30)
    provider = fake_ai(FakeChatProvider(["Unused"]), embedder, understander)

    response = ask(client, chatting, question="Can you test me on pages 10 to 30?")

    events = parse_events(response.text)
    assert [event for event, _ in events] == ["delta", "done"]
    assert events[0][1]["text"] == "Here's a quiz on pages 10–30."
    assert events[1][1]["has_quiz"] is True
    assert provider.requests == []
    assert embedder.queries == []
    message = last_message(reader)
    assert str(message.id) == events[1][1]["message_id"]
    assert message.quiz_request == {
        "start_page": 10,
        "end_page": 30,
        "topic": None,
        "prompt": "Can you test me on pages 10 to 30?",
    }


def test_the_saved_request_becomes_a_quiz(client, reader, chatting, fake_ai, fake_quiz_ai):
    fake_ai(FakeChatProvider(["Unused"]), rewriter=understands(wants_quiz=True))
    fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))
    done = parse_events(ask(client, chatting, question="Quiz me").text)[-1][1]

    quiz = reader.create(done["message_id"]).json()

    assert quiz["message_id"] == done["message_id"]
    assert len(quiz["questions"]) == 1


def test_an_explanation_and_a_quiz_come_in_one_reply(client, reader, chatting, fake_ai):
    understander = understands("B-trees", wants_quiz=True, other_request="Explain B-trees", topic="B-trees")
    provider = fake_ai(FakeChatProvider(["A B-tree is balanced."]), rewriter=understander)

    response = ask(client, chatting, question="Explain B-trees, then quiz me on them")

    assert parse_events(response.text)[-1][1]["has_quiz"] is True
    assert provider.requests[-1].instructions == ANSWER_INSTRUCTIONS + QUIZ_FOLLOWS_INSTRUCTIONS
    assert read_prompt(provider)["question"] == "Explain B-trees"
    message = last_message(reader)
    assert message.content == "A B-tree is balanced."
    assert message.quiz_request["topic"] == "B-trees"


def test_an_ordinary_question_offers_no_quiz(client, reader, chatting, fake_ai):
    provider = fake_ai(FakeChatProvider(["OK"]))

    response = ask(client, chatting)

    assert parse_events(response.text)[-1][1]["has_quiz"] is False
    assert last_message(reader).quiz_request is None
    assert provider.requests[-1].instructions == ANSWER_INSTRUCTIONS
    assert "recent_quiz" not in read_prompt(provider)


def test_a_failed_reply_offers_no_quiz(client, reader, chatting, fake_ai):
    understander = understands(wants_quiz=True, other_request="Explain B-trees")
    fake_ai(FakeChatProvider(["Half"], fail_with="Busy."), rewriter=understander)

    response = ask(client, chatting)

    assert parse_events(response.text)[-1][1]["has_quiz"] is False
    assert last_message(reader).quiz_request is None


def test_a_failed_detection_still_answers(client, reader, chatting, fake_ai):
    fake_ai(FakeChatProvider(["An answer."]), rewriter=FakeChatProvider([], fail_with="Busy."))

    ask(client, chatting, question="Quiz me")

    message = last_message(reader)
    assert (message.content, message.quiz_request) == ("An answer.", None)


@pytest.mark.parametrize("other_request", ["Explain B-trees", None])
def test_an_unindexed_document_offers_no_quiz(client, reader, chatting, fake_ai, other_request):
    reader.session.get(Document, reader.document_id).index_status = "processing"
    reader.session.commit()
    understander = understands(wants_quiz=True, other_request=other_request)
    fake_ai(FakeChatProvider(["An answer."]), rewriter=understander)

    events = parse_events(ask(client, chatting, question="Quiz me").text)

    assert events[-1][1]["has_quiz"] is False
    if other_request:
        assert ("notice", {"detail": NOT_INDEXED_NOTICE}) in events
    else:
        assert last_message(reader).content == NOT_INDEXED_NOTICE


def test_quizzes_work_in_blind_scope(client, reader, chatting, fake_ai):
    fake_ai(FakeChatProvider(["Unused"]), rewriter=understands(wants_quiz=True))

    ask(client, chatting, question="Quiz me", scope="none")

    assert last_message(reader).quiz_request is not None


def test_detection_sees_the_page_and_the_open_question(client, reader, chatting, fake_ai, fake_quiz_ai):
    fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))
    reader.start(conversation_id=chatting["id"])
    understander = understands()
    fake_ai(FakeChatProvider(["OK"]), rewriter=understander)

    ask(client, chatting, question="Why?", page=7)

    sent = read_prompt(understander)
    assert sent["current_page"] == 7
    assert sent["quiz_question"].startswith(CHOICE_QUESTION["question"])
    assert "It moves up" in sent["quiz_question"]


def test_chat_sees_the_quiz_and_the_readers_answer(client, reader, chatting, fake_ai, fake_quiz_ai):
    fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))
    quiz = reader.start(conversation_id=chatting["id"]).json()
    provider = fake_ai(FakeChatProvider(["OK"]))
    ask(client, chatting, question="Give me a hint")
    opened = read_prompt(provider)["recent_quiz"]["questions"][0]
    option = next(item["id"] for item in quiz["questions"][0]["options"] if item["text"] == "It stays")
    path = f"/quizzes/{quiz['id']}/questions/{quiz['questions'][0]['id']}/answer"
    reader.post(path, model="qwen3:4b", answer=option)

    ask(client, chatting, question="Why was that wrong?")

    answered = read_prompt(provider)["recent_quiz"]
    assert opened["status"] == "open"
    assert answered["questions"][0]["reader_answer"] == option
    assert answered["questions"][0]["verdict"] == "incorrect"
    assert answered["newest_question_passages"][0]["location"]["kind"] == "pdf"


def test_chat_sees_the_quiz_used_last_and_five_questions_of_it(client, reader, chatting, fake_ai, fake_quiz_ai):
    provider = fake_quiz_ai(FakeQuizProvider([{**CHOICE_QUESTION, "question": f"Question {n}?"} for n in range(8)]))
    first = reader.start(conversation_id=chatting["id"]).json()
    reader.start(conversation_id=chatting["id"])
    for _ in range(5):
        reader.close_question(first["id"])
        reader.next(first["id"])
    chat = fake_ai(FakeChatProvider(["OK"]))

    ask(client, chatting)

    questions = read_prompt(chat)["recent_quiz"]["questions"]
    assert len(provider.requests) == 7
    assert [question["number"] for question in questions] == [2, 3, 4, 5, 6]


def test_chat_never_sees_a_quiz_from_another_conversation(client, reader, chatting, fake_ai, fake_quiz_ai):
    fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))
    reader.start()
    provider = fake_ai(FakeChatProvider(["OK"]))

    ask(client, chatting)

    assert "recent_quiz" not in read_prompt(provider)


def understanding(**changes) -> Understanding:
    fields = {"search_query": "x", "wants_quiz": True, "other_request": None, "topic": None}
    return Understanding(**{**fields, "start_page": None, "end_page": None, **changes})


@pytest.mark.parametrize(
    ("changes", "file_type", "expected"),
    [
        ({}, "pdf", "Here's a quiz on the whole document."),
        ({"start_page": 4, "end_page": 4}, "pdf", "Here's a quiz on page 4."),
        ({"start_page": 4}, "slides", "Here's a quiz on slide 4."),
        ({"start_page": 40, "end_page": 100_000}, "pdf", "Here's a quiz on pages 40 to the end."),
        ({"topic": "  cell\n energy "}, "pdf", "Here's a quiz on cell energy."),
        ({"topic": "cells", "start_page": 1, "end_page": 9}, "pdf", "Here's a quiz on cells, pages 1–9."),
    ],
)
def test_the_intro_says_what_the_quiz_covers(changes, file_type, expected):
    assert describe_quiz(build_quiz_request(understanding(**changes), "Quiz me"), file_type) == expected


def test_page_zero_becomes_page_one():
    request = build_quiz_request(understanding(start_page=0, end_page=5), "Quiz me")

    assert (request.start_page, request.end_page) == (1, 5)


def test_absurd_pages_are_limited():
    request = build_quiz_request(understanding(start_page=-(10**12), end_page=10**12), "Quiz me")

    assert (request.start_page, request.end_page) == (1, 100_000)


def test_other_users_cannot_create_the_offered_quiz(client, reader, chatting, fake_ai, fake_quiz_ai, create_user):
    fake_ai(FakeChatProvider(["Unused"]), rewriter=understands(wants_quiz=True))
    fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))
    done = parse_events(ask(client, chatting, question="Quiz me").text)[-1][1]
    _, stranger = create_user()

    assert UUID(done["message_id"])
    assert reader.create(done["message_id"], headers=stranger).status_code == 404


def test_starting_a_chat_leaves_no_transaction_open(reader, chatting):
    chat_input = ChatInput(question="Why?", model="qwen3:4b", document_id=reader.document_id)

    service.start_chat(reader.session, reader.user_id, UUID(chatting["id"]), chat_input, fake_chat_ai(understands()))

    assert not reader.session.in_transaction()
