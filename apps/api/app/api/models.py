from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel

from app.api.dependencies import require_user_id
from app.core.chat_models import FIRST_CHAT_MODEL

router = APIRouter()


class ChatModelResponse(BaseModel):
    id: str
    label: str
    provider: str


@router.get("/models")
def list_models(
    request: Request, response: Response, _user_id: Annotated[UUID, Depends(require_user_id)],
) -> list[ChatModelResponse]:
    response.headers["Cache-Control"] = "private, no-store"
    if request.app.state.chat_provider is None or not request.app.state.settings.chat_budget_configured:
        return []
    return [ChatModelResponse(id=FIRST_CHAT_MODEL.id, label=FIRST_CHAT_MODEL.label, provider="OpenAI")]
