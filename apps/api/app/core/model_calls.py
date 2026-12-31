from dataclasses import dataclass
from uuid import UUID

from sqlalchemy.orm import Session

from app.core.ai.budget import TOKENS_PER_PICTURE, estimate_tokens
from app.core.ai.chat.base import ChatFinished, ChatProvider, ChatRequest, TextDelta, stream_chat
from app.core.credits import CreditKind
from app.core.usage import record_usage


@dataclass(frozen=True)
class ModelCall:
    content: str
    finished: ChatFinished | None
    error: Exception | None

    @property
    def was_cut_off(self) -> bool:
        return self.finished is None or self.finished.hit_output_limit


def call_model(db: Session, user_id: UUID, provider: ChatProvider, request: ChatRequest) -> ModelCall:
    call = collect_reply(provider, request)
    charge_model_call(db, user_id, request, call.content, call.finished)
    return call


def collect_reply(provider: ChatProvider, request: ChatRequest) -> ModelCall:
    parts: list[str] = []
    finished: ChatFinished | None = None
    failure: Exception | None = None
    try:
        for event in stream_chat(provider, request):
            if isinstance(event, TextDelta):
                parts.append(event.text)
            else:
                finished = event
    except Exception as error:
        failure = error

    return ModelCall(content="".join(parts), finished=finished, error=failure)


def charge_model_call(
    db: Session,
    user_id: UUID,
    request: ChatRequest,
    content: str,
    finished: ChatFinished | None,
    credit: CreditKind = "llm",
) -> None:
    if finished is None:
        prompt_text = request.instructions + "".join(message.content for message in request.messages)
        picture_tokens = TOKENS_PER_PICTURE * sum(message.picture is not None for message in request.messages)
        finished = ChatFinished(estimate_tokens(prompt_text) + picture_tokens, estimate_tokens(content))
    record_usage(
        db,
        user_id=user_id,
        kind="chat",
        model=request.model.id,
        input_tokens=finished.input_tokens,
        output_tokens=finished.output_tokens,
        cost=request.model.cost(finished.input_tokens, finished.output_tokens),
        credit=credit,
    )
    db.commit()
