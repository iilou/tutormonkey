import json
from datetime import UTC, datetime
from uuid import UUID, uuid4

import pytest
from sqlalchemy import func, select

from app.core.models import Conversation, Quiz, QuizQuestion
from tests.fakes import FakeQuizProvider
from tests.quizzes import CHOICE_QUESTION, SHORT_QUESTION, add_document, book_chunks, decide, slide_chunks

LOCAL_MODEL = "qwen3:4b"
NOT_ENOUGH = "I don't have enough info to make a quiz."


class Reader:
    def __init__(self, client, session, user_id, headers) -> None:
        self.client = client
        self.session = session
        self.user_id = user_id
        self.headers = headers
        self.document_id = add_document(session, user_id, book_chunks(20, chunks_per_page=1))

    def start(self, headers=None, **body):
        return self.client.post(
            f"/documents/{self.document_id}/quizzes",
            json={"model": LOCAL_MODEL, **body},
            headers=headers or self.headers,
        )

    def post(self, path: str, headers=None, **body):
        return self.client.post(path, json=body, headers=headers or self.headers)

    def next(self, quiz_id: str, headers=None):
        return self.post(f"/quizzes/{quiz_id}/questions", headers=headers, model=LOCAL_MODEL)

    def add_conversation(self, title: str = "Chat") -> str:
        conversation = Conversation(user_id=self.user_id, title=title)
        self.session.add(conversation)
        self.session.commit()
        return str(conversation.id)

    def close_question(self, quiz_id: str) -> None:
        question = self.session.scalar(
            select(QuizQuestion).where(QuizQuestion.quiz_id == UUID(quiz_id), QuizQuestion.status == "open")
        )
        question.status = "skipped"
        question.closed_at = datetime.now(UTC)
        self.session.commit()

    def count(self, model) -> int:
        return self.session.scalar(select(func.count()).select_from(model))


@pytest.fixture
def reader(client, session, create_user, fake_storage) -> Reader:
    user_id, headers = create_user()
    return Reader(client, session, user_id, headers)


def test_starting_returns_the_first_question(reader, fake_quiz_ai):
    fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))

    response = reader.start()

    assert response.status_code == 201, response.text
    quiz = response.json()
    assert quiz["document_id"] == str(reader.document_id)
    assert quiz["document_name"] == "Biology notes.pdf"
    assert quiz["file_type"] == "pdf"
    assert quiz["pages"] is None
    assert quiz["ended_at"] is None
    assert quiz["summary"] is None
    assert len(quiz["questions"]) == 1
    question = quiz["questions"][0]
    assert question["kind"] == "multiple_choice"
    assert question["question"] == CHOICE_QUESTION["question"]
    assert [option["id"] for option in question["options"]] == ["A", "B", "C", "D"]
    assert question["status"] == "open"


@pytest.mark.parametrize("reply", [CHOICE_QUESTION, SHORT_QUESTION])
def test_an_open_question_hides_its_answers(reader, fake_quiz_ai, reply):
    fake_quiz_ai(FakeQuizProvider([reply]))

    response = reader.start()

    question = response.json()["questions"][0]
    assert question["result"] is None
    assert question["verdict"] is None
    body = json.dumps(response.json())
    for secret in ["goes to the parent", "Splits keep it even", "correct_option", "part 0"]:
        assert secret not in body


def test_a_conversation_is_created_when_none_is_given(reader, fake_quiz_ai):
    fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))

    quiz = reader.start().json()

    conversation = reader.session.get(Conversation, UUID(quiz["conversation_id"]))
    assert conversation.title == "Quiz: Biology notes.pdf"
    assert conversation.user_id == reader.user_id


def test_long_document_names_are_cut_in_the_conversation_title(reader, fake_quiz_ai):
    fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))
    title = f"{'a' * 250}.pdf"
    reader.document_id = add_document(reader.session, reader.user_id, book_chunks(3), title=title)

    quiz = reader.start().json()

    conversation = reader.session.get(Conversation, UUID(quiz["conversation_id"]))
    assert conversation.title == f"Quiz: {title}"[:255]


def test_the_given_conversation_is_used(reader, fake_quiz_ai):
    fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))
    conversation_id = reader.add_conversation()

    quiz = reader.start(conversation_id=conversation_id).json()

    assert quiz["conversation_id"] == conversation_id
    assert reader.count(Conversation) == 1


def test_not_enough_info_saves_nothing(reader, fake_quiz_ai):
    fake_quiz_ai(FakeQuizProvider([decide("give_up")]))

    response = reader.start()

    assert response.status_code == 409
    assert response.json()["detail"] == NOT_ENOUGH
    assert reader.count(Quiz) == 0
    assert reader.count(Conversation) == 0


def test_a_blank_deck_makes_no_model_call(reader, fake_quiz_ai):
    provider = fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))
    reader.document_id = add_document(reader.session, reader.user_id, [], title="Deck.pptx", file_type="slides")

    response = reader.start(prompt="quiz me")

    assert response.status_code == 409
    assert response.json()["detail"] == NOT_ENOUGH
    assert provider.requests == []


def test_a_document_being_indexed_is_refused(reader, fake_quiz_ai):
    provider = fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))
    reader.document_id = add_document(reader.session, reader.user_id, book_chunks(3), index_status="processing")

    response = reader.start()

    assert response.status_code == 409
    assert response.json()["detail"] == "This document isn't indexed yet."
    assert provider.requests == []


def test_an_unavailable_model_is_refused(reader, fake_quiz_ai):
    fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))

    response = reader.start(model="claude-haiku-5-5")

    assert response.status_code == 422
    assert response.json()["detail"] == "Choose an available model."


@pytest.mark.parametrize(
    "body",
    [
        {"prompt": "quiz me", "pages": {"start": 1, "end": 2}},
        {"prompt": "   "},
        {"prompt": "x" * 2_001},
    ],
)
def test_bad_input_is_refused(reader, fake_quiz_ai, body):
    fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))

    assert reader.start(**body).status_code == 422


def test_pages_are_used_as_the_scope(reader, fake_quiz_ai):
    provider = fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))

    quiz = reader.start(pages={"start": 18, "end": 99}).json()

    assert quiz["pages"] == {"start": 18, "end": 20}
    assert [passage["text"].split()[1] for passage in provider.sent(0)["passages"]] == ["18", "19", "20"]


def test_the_page_range_in_the_prompt_is_used_and_the_prompt_is_kept(reader, fake_quiz_ai):
    scope = {"kind": "page_range", "start_page": 4, "end_page": 6}
    provider = fake_quiz_ai(FakeQuizProvider([scope, SHORT_QUESTION]))
    prompt = "quiz me on pages 4-6, make it hard"

    quiz = reader.start(prompt=prompt).json()
    reader.close_question(quiz["id"])
    reader.next(quiz["id"])

    assert quiz["pages"] == {"start": 4, "end": 6}
    assert provider.sent(1)["reader_prompt"] == prompt


def test_slides_can_be_quizzed(reader, fake_quiz_ai):
    fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))
    reader.document_id = add_document(
        reader.session, reader.user_id, slide_chunks(5), title="Deck.pptx", file_type="slides"
    )

    assert reader.start().json()["file_type"] == "slides"


def test_starting_ends_the_active_quiz(reader, fake_quiz_ai):
    fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))
    conversation_id = reader.add_conversation()
    reader.start(conversation_id=conversation_id)

    response = reader.start(conversation_id=conversation_id)

    assert response.status_code == 201
    quizzes = reader.client.get(f"/conversations/{conversation_id}/quizzes", headers=reader.headers).json()
    assert [quiz["ended_at"] is None for quiz in quizzes] == [False, True]


def test_a_failed_start_keeps_the_active_quiz(reader, fake_quiz_ai):
    fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION, decide("give_up")]))
    conversation_id = reader.add_conversation()
    first = reader.start(conversation_id=conversation_id).json()

    assert reader.start(conversation_id=conversation_id).status_code == 409

    assert reader.session.get(Quiz, UUID(first["id"])).ended_at is None


def test_a_racing_start_is_a_409(reader, fake_quiz_ai):
    conversation_id = reader.add_conversation()

    def start_another(request):
        reader.session.add(
            Quiz(
                user_id=reader.user_id,
                conversation_id=UUID(conversation_id),
                document_id=reader.document_id,
                used_chunk_indexes=[],
            )
        )
        reader.session.commit()

    fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION], on_call=start_another))

    response = reader.start(conversation_id=conversation_id)

    assert response.status_code == 409
    assert response.json()["detail"] == "A quiz just started in this conversation. Reload to see it."
    assert reader.count(Quiz) == 1


@pytest.mark.parametrize("model", ["document", "conversation"])
def test_deleting_things_while_a_question_is_written_is_a_404(reader, fake_quiz_ai, model):
    conversation_id = reader.add_conversation()
    paths = {
        "document": f"/documents/{reader.document_id}",
        "conversation": f"/conversations/{conversation_id}",
    }

    def delete(request):
        assert reader.client.delete(paths[model], headers=reader.headers).status_code == 204

    fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION], on_call=delete))

    assert reader.start(conversation_id=conversation_id).status_code == 404


def test_next_returns_the_open_question_without_a_model_call(reader, fake_quiz_ai):
    provider = fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))
    quiz = reader.start().json()

    response = reader.next(quiz["id"])

    assert response.json() == quiz
    assert len(provider.requests) == 1


def test_next_writes_a_new_question_from_unused_text(reader, fake_quiz_ai):
    provider = fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION, SHORT_QUESTION]))
    quiz = reader.start().json()
    reader.close_question(quiz["id"])

    updated = reader.next(quiz["id"]).json()

    assert [question["position"] for question in updated["questions"]] == [0, 1]
    first = {passage["text"] for passage in provider.sent(0)["passages"]}
    second = {passage["text"] for passage in provider.sent(1)["passages"]}
    assert not first & second
    assert provider.sent(1)["earlier_questions"] == [
        {"kind": "multiple_choice", "question": CHOICE_QUESTION["question"]}
    ]


def test_a_racing_next_returns_the_question_that_won(reader, fake_quiz_ai):
    provider = fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))
    quiz = reader.start().json()
    reader.close_question(quiz["id"])

    def win_the_race(request):
        provider.on_call = None
        assert reader.next(quiz["id"]).status_code == 200

    provider.on_call = win_the_race

    response = reader.next(quiz["id"])

    assert response.status_code == 200
    assert len(response.json()["questions"]) == 2


def test_running_out_ends_the_quiz_with_a_notice(reader, fake_quiz_ai):
    fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION, decide("give_up")]))
    quiz = reader.start(pages={"start": 1, "end": 3}).json()
    reader.close_question(quiz["id"])

    ended = reader.next(quiz["id"]).json()

    assert ended["ended_at"] is not None
    assert ended["notice"] == "I don't have enough info for another question."
    assert ended["summary"] == {"correct": 0, "partial": 0, "incorrect": 0, "missed": []}


def test_ending_twice_keeps_the_first_time(reader, fake_quiz_ai):
    fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))
    quiz = reader.start().json()

    first = reader.post(f"/quizzes/{quiz['id']}/end").json()
    second = reader.post(f"/quizzes/{quiz['id']}/end").json()

    assert first["ended_at"] is not None
    assert first["questions"][0]["result"] is None
    assert second == first


def test_an_ended_quiz_takes_no_more_questions(reader, fake_quiz_ai):
    fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))
    quiz = reader.start().json()
    reader.post(f"/quizzes/{quiz['id']}/end")

    response = reader.next(quiz["id"])

    assert response.status_code == 409
    assert response.json()["detail"] == "This quiz has ended."


def test_a_quiz_ended_while_a_question_is_written_stays_ended(reader, fake_quiz_ai):
    provider = fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))
    quiz = reader.start().json()
    reader.close_question(quiz["id"])
    provider.on_call = lambda request: reader.post(f"/quizzes/{quiz['id']}/end")

    assert reader.next(quiz["id"]).status_code == 409
    assert reader.count(QuizQuestion) == 1


def test_quizzes_are_listed_oldest_first(reader, fake_quiz_ai):
    fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))
    conversation_id = reader.add_conversation()
    started = [reader.start(conversation_id=conversation_id).json()["id"] for _ in range(3)]

    listed = reader.client.get(f"/conversations/{conversation_id}/quizzes", headers=reader.headers).json()

    assert [quiz["id"] for quiz in listed] == started
    assert all(len(quiz["questions"]) == 1 for quiz in listed)


def test_quiz_calls_share_the_chat_rate_limit(reader, fake_quiz_ai, test_settings, monkeypatch):
    monkeypatch.setattr(test_settings, "chat_requests_per_minute", 1)
    fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))
    quiz = reader.start().json()

    assert reader.next(quiz["id"]).status_code == 429


def test_quiz_traces_are_tagged(reader, fake_quiz_ai, spans):
    fake_quiz_ai(FakeQuizProvider([decide("look_ahead"), CHOICE_QUESTION]))

    quiz = reader.start(pages={"start": 1, "end": 9}).json()

    root = next(span for span in spans() if span.name == "quiz-question")
    assert "quiz" in root.attributes["langfuse.trace.tags"]
    assert root.attributes["user.id"] == str(reader.user_id)
    assert root.attributes["session.id"] == quiz["conversation_id"]
    metadata = {
        key.removeprefix("langfuse.observation.metadata."): json.loads(value)
        for key, value in root.attributes.items()
        if key.startswith("langfuse.observation.metadata.")
    }
    assert metadata["quiz_id"] == quiz["id"]
    assert metadata["question_id"] == quiz["questions"][0]["id"]
    assert metadata["scope"] == "pages 1-9"
    assert metadata["kind"] == "multiple_choice"
    assert metadata["decisions"] == ["look_ahead", "ask"]


@pytest.mark.parametrize("route", ["start", "start in conversation", "next", "end", "list"])
def test_other_users_get_404(reader, fake_quiz_ai, create_user, route):
    provider = fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))
    quiz = reader.start().json()
    stranger_id, stranger = create_user()
    calls = len(provider.requests)

    if route == "start":
        response = reader.start(headers=stranger)
    elif route == "start in conversation":
        reader.document_id = add_document(reader.session, stranger_id, book_chunks(3))
        response = reader.start(headers=stranger, conversation_id=quiz["conversation_id"])
    elif route == "next":
        response = reader.next(quiz["id"], headers=stranger)
    elif route == "end":
        response = reader.post(f"/quizzes/{quiz['id']}/end", headers=stranger)
    else:
        response = reader.client.get(f"/conversations/{quiz['conversation_id']}/quizzes", headers=stranger)

    assert response.status_code == 404
    assert len(provider.requests) == calls


def test_an_unknown_quiz_is_a_404(reader):
    assert reader.next(str(uuid4())).status_code == 404
