from uuid import UUID

from fastapi import APIRouter

from app.core.auth import CurrentUserId
from app.core.db import Db
from app.core.rate_limit import rate_limit
from app.features.quizzes import answering, service
from app.features.quizzes.ai import QuizAiDependency
from app.features.quizzes.schemas import AnswerInput, QuizModelInput, QuizOut, QuizQuestionOut

router = APIRouter(tags=["quizzes"])

limit_model_calls = rate_limit("chat", "chat_requests_per_minute", window_seconds=60)


@router.put("/messages/{message_id}/quiz", dependencies=[limit_model_calls])
def create_quiz(
    message_id: UUID,
    body: QuizModelInput,
    user_id: CurrentUserId,
    db: Db,
    ai: QuizAiDependency,
) -> QuizOut:
    return service.create_quiz(db, ai, user_id, message_id, body.model)


@router.post("/quizzes/{quiz_id}/questions", dependencies=[limit_model_calls])
def next_question(
    quiz_id: UUID,
    body: QuizModelInput,
    user_id: CurrentUserId,
    db: Db,
    ai: QuizAiDependency,
) -> QuizOut:
    return service.next_question(db, ai, user_id, quiz_id, body.model)


@router.post("/quizzes/{quiz_id}/questions/{question_id}/answer", dependencies=[limit_model_calls])
def answer_question(
    quiz_id: UUID,
    question_id: UUID,
    body: AnswerInput,
    user_id: CurrentUserId,
    db: Db,
    ai: QuizAiDependency,
) -> QuizQuestionOut:
    return answering.answer_question(db, ai, user_id, quiz_id, question_id, body)


@router.post("/quizzes/{quiz_id}/questions/{question_id}/skip", status_code=204)
def skip_question(quiz_id: UUID, question_id: UUID, user_id: CurrentUserId, db: Db) -> None:
    answering.skip_question(db, user_id, quiz_id, question_id)


@router.get("/conversations/{conversation_id}/quizzes")
def list_quizzes(conversation_id: UUID, user_id: CurrentUserId, db: Db) -> list[QuizOut]:
    return service.list_quizzes(db, user_id, conversation_id)
