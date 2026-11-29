from uuid import UUID

from fastapi import APIRouter
from fastapi.responses import StreamingResponse

from app.core.ai.chat_models import available_chat_models
from app.core.auth import CurrentUserId
from app.core.db import Db
from app.features.chat import service
from app.features.chat.schemas import ChatInput, ModelOut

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
                is_local=model.is_local,
            )
        )
    return models


@router.post("/conversations/{conversation_id}/messages/stream")
def stream_chat(conversation_id: UUID, chat_input: ChatInput, user_id: CurrentUserId, db: Db) -> StreamingResponse:
    chat = service.start_chat(db, user_id, conversation_id, chat_input)
    return StreamingResponse(
        service.stream_reply(chat),
        media_type="text/event-stream",
        headers={"X-Accel-Buffering": "no"},
    )
