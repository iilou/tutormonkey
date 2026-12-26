from dataclasses import dataclass
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.models import QuizQuestion

MAX_QUIZ_QUESTIONS = 5


@dataclass(frozen=True)
class RecentQuiz:
    newest_question: str
    data: dict


def load_recent_quiz(db: Session, user_id: UUID, conversation_id: UUID) -> RecentQuiz | None:
    last_used_at = func.greatest(QuizQuestion.created_at, QuizQuestion.closed_at)
    latest_quiz = (
        select(QuizQuestion.quiz_id)
        .where(QuizQuestion.conversation_id == conversation_id, QuizQuestion.user_id == user_id)
        .order_by(last_used_at.desc())
        .limit(1)
        .scalar_subquery()
    )
    query = (
        select(QuizQuestion)
        .where(QuizQuestion.quiz_id == latest_quiz)
        .order_by(QuizQuestion.position.desc())
        .limit(MAX_QUIZ_QUESTIONS)
    )
    questions = list(db.scalars(query))[::-1]
    if not questions:
        return None
    newest = questions[-1]
    data = {
        "questions": [describe_question(question) for question in questions],
        "newest_question_passages": [
            {"location": passage["location"], "text": passage["text"]} for passage in newest.passages
        ],
    }
    return RecentQuiz(newest_question=describe_wording(newest), data=data)


def describe_question(question: QuizQuestion) -> dict:
    described = {
        "number": question.position + 1,
        "question": question.question,
        "status": question.status,
        "reader_answer": question.answer,
        "verdict": question.verdict,
    }
    answer_key = question.answer_key
    if question.kind == "multiple_choice":
        return {
            **described,
            "options": answer_key["options"],
            "right_option": answer_key["correct_option_id"],
            "explanation": answer_key["explanation"],
        }
    return {
        **described,
        "key_points": [key_point["text"] for key_point in answer_key["key_points"]],
        "feedback": question.feedback,
    }


def describe_wording(question: QuizQuestion) -> str:
    options = [f"{option['id']}. {option['text']}" for option in question.answer_key.get("options", [])]
    return "\n".join([question.question, *options])
