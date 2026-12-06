import logging
from dataclasses import replace
from uuid import UUID

from sqlalchemy.orm import Session

from app.core.ai.chat.base import ChatFinished, TextDelta, get_chat_provider, stream_chat
from app.core.ai.chat.models import ChatModel
from app.core.config import settings
from app.core.tracing import record_fallback
from app.core.usage import record_usage, spent_today
from app.features.chat.prompt import HistoryTurn, build_rewrite_prompt
from app.features.chat.schemas import MAX_QUESTION_CHARACTERS, ReaderPassage

REWRITE_OUTPUT_TOKENS = 60

logger = logging.getLogger(__name__)


def rewrite_query(
    db: Session,
    user_id: UUID,
    chat_model: ChatModel,
    question: str,
    context: list[ReaderPassage],
    history: list[HistoryTurn],
) -> str:
    model = choose_rewrite_model(db, user_id, chat_model)
    if model is None:
        logger.warning("Query rewrite skipped: the chat budget is used up.")
        record_fallback("rewrite", "The chat budget is used up.")
        return question

    request = build_rewrite_prompt(model, question, context, history)
    parts: list[str] = []
    finished: ChatFinished | None = None
    try:
        for event in stream_chat(get_chat_provider(model), request):
            if isinstance(event, TextDelta):
                parts.append(event.text)
            else:
                finished = event
    except Exception as error:
        logger.warning("Query rewrite failed: %s", error)
        record_fallback("rewrite", str(error))
        return question

    if finished is not None:
        record_rewrite_usage(db, user_id, model, finished)

    rewritten = clean_rewrite("".join(parts))
    was_cut_off = finished is not None and finished.hit_output_limit
    if was_cut_off:
        logger.warning("Query rewrite was cut off: %s", rewritten)
        record_fallback("rewrite", "The rewrite was cut off.")
        return question
    if not rewritten:
        logger.warning("Query rewrite was empty.")
        record_fallback("rewrite", "The rewrite was empty.")
        return question
    is_multiline = len(rewritten.splitlines()) > 1
    if is_multiline:
        logger.warning("Query rewrite was more than one line: %s", rewritten)
        record_fallback("rewrite", "The rewrite was more than one line.")
        return question
    return rewritten


def choose_rewrite_model(db: Session, user_id: UUID, chat_model: ChatModel) -> ChatModel | None:
    if not chat_model.is_local:
        is_over_budget = spent_today(db, "chat", user_id=user_id) >= settings.chat_daily_limit_usd
        if is_over_budget:
            return None

    return replace(chat_model, max_output_tokens=REWRITE_OUTPUT_TOKENS, thinking=False)


def record_rewrite_usage(db: Session, user_id: UUID, model: ChatModel, finished: ChatFinished) -> None:
    record_usage(
        db,
        user_id=user_id,
        kind="chat",
        model=model.id,
        input_tokens=finished.input_tokens,
        output_tokens=finished.output_tokens,
        cost=model.cost(finished.input_tokens, finished.output_tokens),
    )
    db.commit()


def clean_rewrite(text: str) -> str:
    cleaned = text.strip().strip("\"'`").strip()
    return cleaned[:MAX_QUESTION_CHARACTERS]
