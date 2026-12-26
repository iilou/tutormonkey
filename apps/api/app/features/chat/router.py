from uuid import UUID

from fastapi import APIRouter
from fastapi.responses import StreamingResponse

from app.core.ai.chat.models import available_chat_models
from app.core.auth import CurrentUserId
from app.core.db import Db
from app.core.rate_limit import rate_limit
from app.features.chat import reply_events, retry, service
from app.features.chat.ai import ChatAiDependency
from app.features.chat.conversation import NewChat
from app.features.chat.schemas import ChatInput, ModelOut, RetryInput

router = APIRouter(tags=["chat"])


@router.get("/models")
def list_models(user_id: CurrentUserId) -> list[ModelOut]:
    models = []
    for model in available_chat_models():
        models.append(
            ModelOut(
                id=model.id,
                label=model.label,
                provider=model.provider,
                tier=model.tier,
                cost_level=model.cost_level,
                is_local=model.is_local,
            )
        )
    return models


@router.post(
    "/conversations/{conversation_id}/messages/stream",
    dependencies=[rate_limit("chat", "chat_requests_per_minute", window_seconds=60)],
)
def stream_chat(
    conversation_id: UUID,
    chat_input: ChatInput,
    user_id: CurrentUserId,
    db: Db,
    ai: ChatAiDependency,
) -> StreamingResponse:
    chat = service.start_chat(
        db,
        user_id,
        conversation_id,
        chat_input,
        ai,
    )
    return stream_response(chat)


@router.post(
    "/conversations/{conversation_id}/messages/{question_id}/retry",
    dependencies=[rate_limit("chat", "chat_requests_per_minute", window_seconds=60)],
)
def retry_reply(
    conversation_id: UUID,
    question_id: UUID,
    retry_input: RetryInput,
    user_id: CurrentUserId,
    db: Db,
    ai: ChatAiDependency,
) -> StreamingResponse:
    chat = retry.start_retry(db, user_id, conversation_id, question_id, retry_input, ai)
    return stream_response(chat)


def stream_response(chat: NewChat) -> StreamingResponse:
    return StreamingResponse(
        reply_events.stream_reply(chat),
        media_type="text/event-stream",
        headers={"X-Accel-Buffering": "no"},
    )
