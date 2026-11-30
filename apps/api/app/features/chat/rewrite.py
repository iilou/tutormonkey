from dataclasses import replace
from uuid import UUID

from sqlalchemy.orm import Session

from app.core.ai.chat import ChatFinished, TextDelta, get_chat_provider
from app.core.ai.chat_models import ChatModel, find_available_chat_model
from app.core.config import settings
from app.core.usage import record_usage, spent_today
from app.features.chat.prompt import HistoryTurn, build_rewrite_prompt
from app.features.chat.query_log import QueryTrace, traced
from app.features.chat.schemas import MAX_QUESTION_CHARACTERS, ReaderPassage

REWRITE_OUTPUT_TOKENS = 60


@traced("rewrite")
def rewrite_query(
    trace: QueryTrace,
    db: Session,
    user_id: UUID,
    question: str,
    context: list[ReaderPassage],
    history: list[HistoryTurn],
) -> str:
    details = trace.current_details()
    model = choose_rewrite_model(db, user_id)
    if model is None:
        details["error"] = "Rewrite model is unavailable."
        return question
    details["model"] = model.id

    request = build_rewrite_prompt(model, question, context, history)
    parts: list[str] = []
    finished: ChatFinished | None = None
    try:
        for event in get_chat_provider(model).stream(request):
            if isinstance(event, TextDelta):
                parts.append(event.text)
            else:
                finished = event
    except Exception as error:
        details["error"] = str(error)
        return question

    if finished is not None:
        details["input_tokens"] = finished.input_tokens
        details["output_tokens"] = finished.output_tokens
        record_rewrite_usage(db, user_id, model, finished)

    rewritten = clean_rewrite("".join(parts))
    details["raw_rewrite"] = rewritten
    was_cut_off = finished is not None and finished.hit_output_limit
    if was_cut_off:
        details["error"] = "Rewrite was cut off."
        return question
    if not rewritten:
        details["error"] = "Rewrite was empty."
        return question
    is_multiline = len(rewritten.splitlines()) > 1
    if is_multiline:
        details["error"] = "Rewrite was more than one line."
        return question
    return rewritten


def choose_rewrite_model(db: Session, user_id: UUID) -> ChatModel | None:
    model = find_available_chat_model(settings.rewrite_model)
    if model is None:
        return None

    if not model.is_local:
        is_over_budget = spent_today(db, "chat", user_id=user_id) >= settings.chat_daily_limit_usd
        if is_over_budget:
            return None

    return replace(model, max_output_tokens=REWRITE_OUTPUT_TOKENS, thinking=False)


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
