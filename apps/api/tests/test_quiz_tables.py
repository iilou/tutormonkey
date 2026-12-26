from datetime import UTC, datetime

import pytest
from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError

from app.core.models import Conversation, Message, Quiz, QuizQuestion
from tests.quizzes import add_document, book_chunks

NOW = datetime(2026, 12, 22, tzinfo=UTC)


@pytest.fixture
def quiz(session, create_user):
    user_id, _ = create_user()
    document_id = add_document(session, user_id, book_chunks(1))
    conversation = Conversation(user_id=user_id, title="Quiz")
    session.add(conversation)
    session.flush()
    quiz = make_quiz(session, user_id, conversation.id, document_id)
    session.add(quiz)
    session.flush()
    return quiz


def make_quiz(session, user_id, conversation_id, document_id, **changes) -> Quiz:
    message = Message(conversation_id=conversation_id, role="assistant", content="Quiz", status="completed")
    session.add(message)
    session.flush()
    fields = {"used_chunk_indexes": [0], "message_id": message.id, **changes}
    return Quiz(user_id=user_id, conversation_id=conversation_id, document_id=document_id, **fields)


def make_question(quiz: Quiz, **changes) -> QuizQuestion:
    fields = {
        "position": 0,
        "kind": "short_answer",
        "question": "Why?",
        "answer_key": {"key_points": []},
        "passages": [{"source_id": "S1"}],
        "model": "qwen3:4b",
        "prompt_version": "quiz-write-v1",
        "status": "open",
        **changes,
    }
    return QuizQuestion(
        quiz_id=quiz.id,
        user_id=quiz.user_id,
        conversation_id=quiz.conversation_id,
        document_id=quiz.document_id,
        **fields,
    )


def test_deleting_a_document_deletes_its_quizzes(session, quiz):
    session.add(make_question(quiz))
    session.flush()

    session.execute(text("delete from documents where id = :id"), {"id": quiz.document_id})

    assert session.scalar(select(func.count()).select_from(Quiz)) == 0
    assert session.scalar(select(func.count()).select_from(QuizQuestion)) == 0


def test_a_message_has_one_quiz(session, quiz):
    another = make_quiz(session, quiz.user_id, quiz.conversation_id, quiz.document_id, message_id=quiz.message_id)
    session.add(another)

    with pytest.raises(IntegrityError, match="quizzes_message_key"):
        session.flush()


def test_a_conversation_can_have_many_unfinished_quizzes(session, quiz):
    session.add(make_quiz(session, quiz.user_id, quiz.conversation_id, quiz.document_id))

    session.flush()


def test_only_a_reply_can_carry_a_quiz_request(session, quiz):
    session.add(
        Message(
            conversation_id=quiz.conversation_id,
            role="user",
            content="Quiz me",
            status="completed",
            quiz_request={"prompt": "Quiz me"},
        )
    )

    with pytest.raises(IntegrityError, match="messages_quiz_request_check"):
        session.flush()


def test_a_quiz_has_one_open_question(session, quiz):
    session.add_all([make_question(quiz), make_question(quiz, position=1)])

    with pytest.raises(IntegrityError, match="quiz_questions_open_key"):
        session.flush()


@pytest.mark.parametrize(
    "pages", [{"start_page": 3}, {"start_page": 3, "end_page": 2}, {"start_page": 0, "end_page": 2}]
)
def test_page_ranges_must_be_complete_and_ordered(session, quiz, pages):
    session.add(make_quiz(session, quiz.user_id, quiz.conversation_id, quiz.document_id, **pages))

    with pytest.raises(IntegrityError):
        session.flush()


@pytest.mark.parametrize(
    "changes",
    [
        {"status": "answered"},
        {"status": "answered", "answer": "Even", "closed_at": NOW},
        {"status": "open", "verdict": "correct"},
        {"status": "skipped", "closed_at": NOW, "verdict": "incorrect"},
        {"status": "unknown", "closed_at": NOW, "verdict": "incorrect", "answer": "Even"},
    ],
)
def test_question_states_must_be_consistent(session, quiz, changes):
    session.add(make_question(quiz, **changes))

    with pytest.raises(IntegrityError):
        session.flush()


def test_an_unknown_answer_can_be_stored_without_feedback(session, quiz):
    question = make_question(quiz, status="unknown", closed_at=NOW, verdict="incorrect", feedback=None)
    session.add(question)
    session.flush()

    has_no_feedback = session.scalar(select(QuizQuestion.feedback.is_(None)).where(QuizQuestion.id == question.id))

    assert has_no_feedback
