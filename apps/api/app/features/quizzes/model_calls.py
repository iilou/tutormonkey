import logging
from uuid import UUID

from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.core.ai.budget import estimate_tokens
from app.core.ai.chat.base import (
    FAILED_MESSAGE,
    ChatFinished,
    ChatProviderError,
    ChatRequest,
    TextDelta,
    stream_chat,
)
from app.core.credits import CreditMessages, find_credit_refusal
from app.core.usage import record_usage
from app.features.quizzes.ai import QuizAi
from app.features.quizzes.replies import ModelReply

QUIZ_CREDIT_MESSAGES = CreditMessages(
    global_limit="TutorMonkey reached today's AI limit. It resets at midnight UTC.",
    out_of_credit="You're out of chat credit. It refills by $0.20 at midnight UTC.",
)

logger = logging.getLogger(__name__)


def ask_model[Reply: ModelReply](
    db: Session,
    ai: QuizAi,
    user_id: UUID,
    request: ChatRequest,
    reply_type: type[Reply],
) -> Reply | None:
    is_paid = not request.model.is_local
    refusal = find_credit_refusal(db, user_id, "llm", is_paid, QUIZ_CREDIT_MESSAGES)
    db.commit()
    if refusal:
        raise HTTPException(status_code=429, detail=refusal)

    parts: list[str] = []
    finished: ChatFinished | None = None
    error_message = None
    try:
        for event in stream_chat(ai.provider_for(request.model), request):
            if isinstance(event, TextDelta):
                parts.append(event.text)
            else:
                finished = event
    except ChatProviderError as error:
        error_message = str(error)
    except Exception:
        logger.exception("Quiz model call failed.")
        error_message = FAILED_MESSAGE

    content = "".join(parts)
    charge_call(db, user_id, request, content, finished)
    if error_message:
        raise HTTPException(status_code=503, detail=error_message)
    if finished is None or finished.hit_output_limit:
        return None
    return parse_reply(content, reply_type)


def parse_reply[Reply: ModelReply](content: str, reply_type: type[Reply]) -> Reply | None:
    try:
        return reply_type.model_validate_json(content)
    except ValidationError:
        logger.warning("The model's quiz reply didn't match %s.", reply_type.__name__)
        return None


def charge_call(
    db: Session,
    user_id: UUID,
    request: ChatRequest,
    content: str,
    finished: ChatFinished | None,
) -> None:
    if finished is None:
        prompt_text = request.instructions + "".join(message.content for message in request.messages)
        finished = ChatFinished(estimate_tokens(prompt_text), estimate_tokens(content))
    record_usage(
        db,
        user_id=user_id,
        kind="chat",
        model=request.model.id,
        input_tokens=finished.input_tokens,
        output_tokens=finished.output_tokens,
        cost=request.model.cost(finished.input_tokens, finished.output_tokens),
    )
    db.commit()
