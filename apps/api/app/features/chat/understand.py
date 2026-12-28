import logging
from dataclasses import dataclass, replace
from uuid import UUID

from pydantic import BaseModel, ConfigDict, ValidationError
from sqlalchemy.orm import Session

from app.core.ai.chat.base import ChatProvider
from app.core.ai.chat.models import ChatModel
from app.core.model_calls import call_model
from app.core.tracing import record_fallback
from app.features.chat.prompt import HistoryTurn, build_understanding_prompt
from app.features.chat.schemas import MAX_QUESTION_CHARACTERS

UNDERSTANDING_OUTPUT_TOKENS = 700

logger = logging.getLogger(__name__)


class Understanding(BaseModel):
    model_config = ConfigDict(extra="forbid")

    search_query: str
    wants_quiz: bool
    other_request: str | None
    start_page: int | None
    end_page: int | None
    topic: str | None

    @property
    def rest(self) -> str:
        return (self.other_request or "").strip()


@dataclass(frozen=True)
class ReaderMessage:
    question: str
    context: list[dict]
    history: list[HistoryTurn]
    page: int | None
    quiz_question: str | None


def understand_message(
    db: Session,
    user_id: UUID,
    provider: ChatProvider,
    chat_model: ChatModel,
    message: ReaderMessage,
) -> Understanding:
    model = replace(chat_model, max_output_tokens=UNDERSTANDING_OUTPUT_TOKENS, thinking=False)
    request = build_understanding_prompt(
        model,
        message.question,
        message.context,
        message.history,
        message.page,
        message.quiz_question,
        Understanding.model_json_schema(),
    )
    call = call_model(db, user_id, provider, request)
    if call.error is not None:
        return fall_back(message.question, f"The model call failed: {call.error}")
    if call.was_cut_off:
        return fall_back(message.question, "The reply was cut off.")
    try:
        understanding = Understanding.model_validate_json(call.content)
    except ValidationError:
        return fall_back(message.question, "The reply didn't match the schema.")
    return understanding.model_copy(
        update={"search_query": clean_query(understanding.search_query, message.question)},
    )


def fall_back(question: str, reason: str) -> Understanding:
    logger.warning("Understanding the message failed. %s", reason)
    record_fallback("understand", reason)
    return Understanding(
        search_query=question,
        wants_quiz=False,
        other_request=None,
        start_page=None,
        end_page=None,
        topic=None,
    )


def clean_query(text: str, question: str) -> str:
    cleaned = text.strip().strip("\"'`").strip()
    if not cleaned or len(cleaned.splitlines()) > 1:
        record_fallback("understand", "The search query was blank or more than one line.")
        return question
    return cleaned[:MAX_QUESTION_CHARACTERS]
