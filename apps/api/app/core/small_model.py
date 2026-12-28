import json
import logging
from collections.abc import Callable
from dataclasses import dataclass, replace
from typing import Annotated
from uuid import UUID

from fastapi import Depends
from langfuse import propagate_attributes
from sqlalchemy.orm import Session

from app.core.ai.budget import estimate_tokens
from app.core.ai.chat.base import (
    ChatFinished,
    ChatProvider,
    ChatRequest,
    PromptMessage,
    TextDelta,
    get_chat_provider,
    stream_chat,
)
from app.core.ai.chat.models import ChatModel, find_cheapest_chat_model
from app.core.credits import CreditMessages, find_credit_refusal
from app.core.tracing import record_fallback
from app.core.usage import record_usage

TIMEOUT_SECONDS = 5
CREDIT_MESSAGES = CreditMessages(global_limit="The daily AI limit is reached.", out_of_credit="Out of chat credit.")

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class SmallModelAi:
    provider_for: Callable[[ChatModel], ChatProvider]


def get_small_model_ai() -> SmallModelAi:
    return SmallModelAi(provider_for=get_chat_provider)


SmallModelDependency = Annotated[SmallModelAi, Depends(get_small_model_ai)]


class UnusableReply(Exception):
    pass


@dataclass(frozen=True)
class SmallPrompt[Answer]:
    name: str
    version: str
    instructions: str
    data: dict
    max_output_tokens: int
    read: Callable[[str], Answer]
    output_schema: dict | None = None


def ask_small_model[Answer](db: Session, user_id: UUID, ai: SmallModelAi, prompt: SmallPrompt[Answer]) -> Answer | None:
    cheapest = find_cheapest_chat_model()
    if cheapest is None:
        return None
    refusal = find_credit_refusal(db, user_id, "llm", not cheapest.is_local, CREDIT_MESSAGES)
    db.commit()
    if refusal:
        return None

    request = build_request(replace(cheapest, max_output_tokens=prompt.max_output_tokens), prompt)
    parts: list[str] = []
    finished: ChatFinished | None = None
    failure = None
    with propagate_attributes(user_id=str(user_id), trace_name=prompt.name):
        try:
            for event in stream_chat(ai.provider_for(cheapest), request):
                if isinstance(event, TextDelta):
                    parts.append(event.text)
                else:
                    finished = event
        except Exception as error:
            failure = str(error)

        reply = "".join(parts)
        charge(db, user_id, request, reply, finished)
        if failure is None and (finished is None or finished.hit_output_limit):
            failure = "The reply was cut off."
        if failure is None:
            try:
                return prompt.read(reply)
            except UnusableReply as error:
                failure = str(error)

        logger.warning("%s failed: %s", prompt.name, failure)
        record_fallback(prompt.name, failure)
        return None


def build_request(model: ChatModel, prompt: SmallPrompt) -> ChatRequest:
    data = json.dumps(prompt.data, ensure_ascii=False)
    return ChatRequest(
        model=model,
        instructions=prompt.instructions,
        messages=[PromptMessage(role="user", content=data)],
        prompt_version=prompt.version,
        output_schema=prompt.output_schema,
        timeout_seconds=TIMEOUT_SECONDS,
    )


def charge(db: Session, user_id: UUID, request: ChatRequest, reply: str, finished: ChatFinished | None) -> None:
    if finished is None:
        prompt_text = request.instructions + request.messages[0].content
        finished = ChatFinished(estimate_tokens(prompt_text), estimate_tokens(reply))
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
