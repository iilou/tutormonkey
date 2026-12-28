import json
from datetime import UTC, datetime
from decimal import Decimal
from uuid import UUID

import pytest
from pydantic import SecretStr
from sqlalchemy import update

from app.core.models import Profile, Quiz, QuizQuestion
from tests.fakes import FakeQuizProvider
from tests.quizzes import CHOICE_QUESTION, LOCAL_MODEL, SHORT_QUESTION, book_chunks, replace_chunks

ANSWER = "Splits keep it even"


def mark(key_point_id: str, value: str, phrase: str | None = None, note: str | None = None) -> dict:
    return {"key_point_id": key_point_id, "mark": value, "answer_phrase": phrase, "note": note}


PARTIAL_GRADE = {
    "marks": [mark("K1", "full", "keep it even"), mark("K2", "missing", None, "You didn't say which key moves.")],
    "incorrect_claims": [
        {
            "claim": "Leaves can differ in depth",
            "correction": "All leaves are at the same depth.",
            "source_id": "S2",
            "contradicts_key_point_id": None,
        }
    ],
}
FULL_GRADE = {"marks": [mark("K1", "full"), mark("K2", "full")], "incorrect_claims": []}


class Quizzed:
    def __init__(self, reader, provider, quiz: dict) -> None:
        self.reader = reader
        self.provider = provider
        self.quiz = quiz
        self.question = quiz["questions"][0]
        self.path = f"/quizzes/{quiz['id']}/questions/{self.question['id']}"

    def answer(self, answer, model: str = LOCAL_MODEL, headers=None):
        return self.reader.post(f"{self.path}/answer", headers=headers, model=model, answer=answer)

    def skip(self, headers=None):
        return self.reader.post(f"{self.path}/skip", headers=headers)

    def reload(self) -> dict:
        quizzes = self.reader.list(self.quiz["conversation_id"]).json()
        return next(quiz for quiz in quizzes if quiz["id"] == self.quiz["id"])

    def row(self) -> QuizQuestion:
        self.reader.session.expire_all()
        return self.reader.session.get(QuizQuestion, UUID(self.question["id"]))

    def option(self, text: str) -> str:
        return next(option["id"] for option in self.question["options"] if option["text"] == text)


@pytest.fixture
def quizzed(reader, fake_quiz_ai):
    def start(*replies) -> Quizzed:
        provider = fake_quiz_ai(FakeQuizProvider(list(replies)))
        quiz = reader.start(pages={"start": 5, "end": 7}).json()
        return Quizzed(reader, provider, quiz)

    return start


def test_a_right_choice_is_checked_without_a_model_call(quizzed):
    asked = quizzed(CHOICE_QUESTION)
    right = asked.option("It moves up")

    result = asked.answer(right).json()

    assert result["status"] == "answered"
    assert result["answer"] == right
    assert result["verdict"] == "correct"
    assert result["result"]["correct_option_id"] == right
    assert result["result"]["explanation"] == "The middle key goes to the parent node."
    assert result["result"]["citation"]["location"] == {"kind": "pdf", "page": 5}
    assert result["result"]["citation"]["display_name"] == "Biology notes.pdf"
    assert len(asked.provider.requests) == 1
    assert asked.row().grading_model is None


def test_a_wrong_choice_shows_the_right_option(quizzed):
    asked = quizzed(CHOICE_QUESTION)

    result = asked.answer(asked.option("It stays")).json()

    assert result["verdict"] == "incorrect"
    assert result["result"]["correct_option_id"] == asked.option("It moves up")


def test_an_unknown_option_is_refused(quizzed):
    asked = quizzed(CHOICE_QUESTION)

    response = asked.answer("E")

    assert response.status_code == 422
    assert response.json()["detail"] == "Choose one of the options."
    assert asked.row().status == "open"


def test_a_short_answer_is_graded_by_the_sent_model(quizzed):
    asked = quizzed(SHORT_QUESTION, PARTIAL_GRADE)

    result = asked.answer(ANSWER, model="llama3.2:3b").json()

    assert result["verdict"] == "partial"
    first, second = result["result"]["key_points"]
    assert (first["mark"], first["answer_phrase"], first["note"]) == ("full", "keep it even", None)
    assert (second["mark"], second["note"]) == ("missing", "You didn't say which key moves.")
    assert first["text"] == "Splits keep it even"
    assert first["citation"]["location"] == {"kind": "pdf", "page": 5}
    claim = result["result"]["incorrect_claims"][0]
    assert claim["correction"] == "All leaves are at the same depth."
    assert claim["citation"]["location"] == {"kind": "pdf", "page": 6}
    row = asked.row()
    assert (row.model, row.grading_model) == (LOCAL_MODEL, "llama3.2:3b")
    assert row.grading_prompt_version == "quiz-grade-v1"
    sent = asked.provider.sent(1)
    assert sent["answer"] == ANSWER
    assert [passage["source_id"] for passage in sent["passages"]] == ["S1", "S2", "S3"]
    assert sent["key_points"][0] == {"id": "K1", "text": "Splits keep it even"}


def test_an_unavailable_model_cannot_grade(quizzed):
    asked = quizzed(SHORT_QUESTION, FULL_GRADE)

    response = asked.answer(ANSWER, model="claude-haiku-5-5")

    assert response.status_code == 422
    assert len(asked.provider.requests) == 1
    assert asked.row().status == "open"


def test_grading_uses_the_stored_passages_after_reindexing(quizzed):
    asked = quizzed(SHORT_QUESTION, FULL_GRADE)
    old_text = asked.provider.sent(0)["passages"][0]["text"]
    replace_chunks(asked.reader.session, asked.reader.document_id, book_chunks(1, characters=50))

    assert asked.answer(ANSWER).json()["verdict"] == "correct"

    assert asked.provider.sent(1)["passages"][0]["text"] == old_text


def test_deleting_the_document_removes_the_quiz(quizzed):
    asked = quizzed(SHORT_QUESTION, FULL_GRADE)
    reader = asked.reader
    reader.client.delete(f"/documents/{reader.document_id}?confirm_emptied=true", headers=reader.headers)

    assert asked.answer(ANSWER).status_code == 404


def test_deleting_the_document_while_an_answer_is_checked_is_a_404(quizzed):
    asked = quizzed(SHORT_QUESTION, FULL_GRADE)
    reader = asked.reader

    def delete_document(request):
        reader.client.delete(f"/documents/{reader.document_id}?confirm_emptied=true", headers=reader.headers)

    asked.provider.on_call = delete_document

    assert asked.answer(ANSWER).status_code == 404


def test_a_bad_grade_is_tried_once_more(quizzed):
    asked = quizzed(SHORT_QUESTION, {"marks": [], "incorrect_claims": []}, FULL_GRADE)

    assert asked.answer(ANSWER).json()["verdict"] == "correct"
    assert len(asked.provider.requests) == 3


@pytest.mark.parametrize("grade", ["Looks good!", {"marks": [], "incorrect_claims": []}])
def test_two_bad_grades_save_nothing(quizzed, grade):
    asked = quizzed(SHORT_QUESTION, grade)

    response = asked.answer(ANSWER)

    assert response.status_code == 503
    assert response.json()["detail"] == "Your answer couldn't be checked. Try again."
    assert len(asked.provider.requests) == 3
    assert asked.row().status == "open"
    assert asked.row().answer is None


def test_a_made_up_quote_is_dropped_and_traced(quizzed, spans):
    grade = {"marks": [mark("K1", "full", "perfectly balanced"), mark("K2", "full")], "incorrect_claims": []}
    asked = quizzed(SHORT_QUESTION, grade)

    result = asked.answer(ANSWER).json()

    assert result["result"]["key_points"][0]["answer_phrase"] is None
    finished = {span.name: span for span in spans()}
    assert "quiz-grade-fallback" in finished
    root = finished["quiz-grade"]
    assert "quiz" in root.attributes["langfuse.trace.tags"]
    assert json.loads(root.attributes["langfuse.observation.metadata.verdict"]) == "correct"


@pytest.mark.parametrize("reply", [CHOICE_QUESTION, SHORT_QUESTION])
def test_i_dont_know_is_incorrect_and_shows_the_answer(quizzed, reply):
    asked = quizzed(reply)

    result = asked.answer(None).json()

    assert (result["status"], result["verdict"], result["answer"]) == ("unknown", "incorrect", None)
    assert len(asked.provider.requests) == 1
    if reply is CHOICE_QUESTION:
        assert result["result"]["correct_option_id"] == asked.option("It moves up")
    else:
        assert [(point["text"], point["mark"]) for point in result["result"]["key_points"]] == [
            ("Splits keep it even", None),
            ("The middle key moves up", None),
        ]


def test_skipping_shows_nothing_and_does_not_count(quizzed):
    asked = quizzed(SHORT_QUESTION)

    assert asked.skip().status_code == 204

    quiz = asked.reload()
    assert quiz["questions"][0]["status"] == "skipped"
    assert quiz["questions"][0]["result"] is None
    assert quiz["summary"] == {"correct": 0, "partial": 0, "incorrect": 0, "missed": []}


def test_null_characters_are_removed(quizzed):
    asked = quizzed(SHORT_QUESTION, FULL_GRADE)

    assert asked.answer("Splits\x00 keep it even").json()["answer"] == ANSWER


@pytest.mark.parametrize("answer", ["   ", "\x00", "x" * 2_001])
def test_blank_and_long_answers_are_refused(quizzed, answer):
    asked = quizzed(SHORT_QUESTION, FULL_GRADE)

    assert asked.answer(answer).status_code == 422
    assert len(asked.provider.requests) == 1


def test_an_answer_must_be_sent(quizzed):
    asked = quizzed(SHORT_QUESTION)

    assert asked.reader.post(f"{asked.path}/answer", model=LOCAL_MODEL).status_code == 422


def test_a_closed_question_cannot_be_answered_or_skipped(quizzed):
    asked = quizzed(CHOICE_QUESTION)
    asked.answer(None)

    for response in [asked.answer("A"), asked.skip()]:
        assert response.status_code == 409
        assert response.json()["detail"] == "This question is already closed."


def test_an_exhausted_quiz_still_takes_an_answer(quizzed):
    asked = quizzed(CHOICE_QUESTION)
    asked.reader.session.execute(update(Quiz).values(exhausted_at=datetime(2026, 12, 25, tzinfo=UTC)))
    asked.reader.session.commit()

    assert asked.answer(None).status_code == 200


def test_two_answers_at_once_keep_the_first(quizzed):
    asked = quizzed(SHORT_QUESTION, FULL_GRADE)
    asked.provider.on_call = lambda request: asked.skip()

    assert asked.answer(ANSWER).status_code == 409
    assert asked.row().status == "skipped"


def test_the_summary_lists_what_was_missed(quizzed):
    asked = quizzed(SHORT_QUESTION, PARTIAL_GRADE)
    asked.answer(ANSWER)

    summary = asked.reload()["summary"]

    assert (summary["correct"], summary["partial"], summary["incorrect"]) == (0, 1, 0)
    assert [(item["text"], item["citation"]["location"]["page"]) for item in summary["missed"]] == [
        ("The middle key moves up", 5),
        ("All leaves are at the same depth.", 6),
    ]


def test_the_summary_lists_the_answers_of_unknown_and_missed_questions(quizzed):
    short = quizzed(SHORT_QUESTION)
    short.answer(None)
    choice = quizzed(CHOICE_QUESTION)
    choice.answer(choice.option("It stays"))

    assert [item["text"] for item in short.reload()["summary"]["missed"]] == [
        "Splits keep it even",
        "The middle key moves up",
    ]
    assert [item["text"] for item in choice.reload()["summary"]["missed"]] == ["It moves up"]


def test_a_right_choice_is_not_missed(quizzed):
    asked = quizzed(CHOICE_QUESTION)
    asked.answer(asked.option("It moves up"))

    assert asked.reload()["summary"] == {"correct": 1, "partial": 0, "incorrect": 0, "missed": []}


def test_grading_stops_when_credit_runs_out(quizzed, test_settings, monkeypatch):
    asked = quizzed(SHORT_QUESTION, FULL_GRADE)
    monkeypatch.setattr(test_settings, "anthropic_api_key", SecretStr("key"))
    monkeypatch.setattr(test_settings, "global_daily_limit_usd", Decimal(1))
    asked.reader.session.execute(update(Profile).values(llm_credit=Decimal("-0.01")))
    asked.reader.session.commit()

    response = asked.answer(ANSWER, model="claude-haiku-5-5")

    assert response.status_code == 429
    assert len(asked.provider.requests) == 1


def test_other_users_get_404(quizzed, create_user):
    asked = quizzed(CHOICE_QUESTION)
    _, stranger = create_user()

    assert asked.answer(None, headers=stranger).status_code == 404
    assert asked.skip(headers=stranger).status_code == 404
    assert asked.row().status == "open"


def test_a_question_from_another_quiz_is_a_404(quizzed):
    first = quizzed(CHOICE_QUESTION)
    second = quizzed(CHOICE_QUESTION)
    first.path = f"/quizzes/{first.quiz['id']}/questions/{second.question['id']}"

    assert first.answer(None).status_code == 404
