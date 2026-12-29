import logging
from uuid import UUID

from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.core.ai.chat.base import ChatRequest
from app.core.ai.chat.failures import describe_failure
from app.core.credits import CHAT_CREDIT_MESSAGES, find_credit_refusal
from app.core.model_calls import call_model
from app.features.quizzes.ai import QuizAi
from app.features.quizzes.replies import ModelReply

logger = logging.getLogger(__name__)


def ask_model[Reply: ModelReply](
    db: Session,
    ai: QuizAi,
    user_id: UUID,
    request: ChatRequest,
    reply_type: type[Reply],
) -> Reply | None:
    is_paid = not request.model.is_local
    refusal = find_credit_refusal(db, user_id, "llm", is_paid, CHAT_CREDIT_MESSAGES)
    db.commit()
    if refusal:
        raise HTTPException(status_code=429, detail=refusal)

    call = call_model(db, user_id, ai.provider_for(request.model), request)
    if call.error is not None:
        raise HTTPException(status_code=503, detail=describe_failure(call.error))
    if call.was_cut_off:
        return None
    return parse_reply(call.content, reply_type)


def parse_reply[Reply: ModelReply](content: str, reply_type: type[Reply]) -> Reply | None:
    try:
        return reply_type.model_validate_json(content)
    except ValidationError:
        logger.warning("The model's quiz reply didn't match %s.", reply_type.__name__)
        return None
