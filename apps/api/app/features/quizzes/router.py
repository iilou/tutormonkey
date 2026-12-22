from uuid import UUID

from fastapi import APIRouter

from app.core.auth import CurrentUserId
from app.core.db import Db
from app.core.rate_limit import rate_limit
from app.features.quizzes import service
from app.features.quizzes.ai import QuizAiDependency
from app.features.quizzes.schemas import NextQuestionInput, QuizInput, QuizOut

router = APIRouter(tags=["quizzes"])

limit_model_calls = rate_limit("chat", "chat_requests_per_minute", window_seconds=60)


@router.post("/documents/{document_id}/quizzes", status_code=201, dependencies=[limit_model_calls])
def start_quiz(
    document_id: UUID,
    body: QuizInput,
    user_id: CurrentUserId,
    db: Db,
    ai: QuizAiDependency,
) -> QuizOut:
    return service.start_quiz(db, ai, user_id, document_id, body)


@router.post("/quizzes/{quiz_id}/questions", dependencies=[limit_model_calls])
def next_question(
    quiz_id: UUID,
    body: NextQuestionInput,
    user_id: CurrentUserId,
    db: Db,
    ai: QuizAiDependency,
) -> QuizOut:
    return service.next_question(db, ai, user_id, quiz_id, body.model)


@router.post("/quizzes/{quiz_id}/end")
def end_quiz(quiz_id: UUID, user_id: CurrentUserId, db: Db) -> QuizOut:
    return service.end_quiz(db, user_id, quiz_id)


@router.get("/conversations/{conversation_id}/quizzes")
def list_quizzes(conversation_id: UUID, user_id: CurrentUserId, db: Db) -> list[QuizOut]:
    return service.list_quizzes(db, user_id, conversation_id)
