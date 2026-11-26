from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel

from app.api.dependencies import require_user_id
from app.core.chat_models import CHAT_MODELS, PROVIDER_LABELS, ModelTier
from app.integrations.chat_clients import model_available

router = APIRouter()


class ChatModelResponse(BaseModel):
    id: str
    label: str
    provider: str
    local: bool
    tier: ModelTier
    library_evidence: bool | None = None


@router.get("/models", response_model_exclude_none=True)
def list_models(
    request: Request, response: Response, _user_id: Annotated[UUID, Depends(require_user_id)],
) -> list[ChatModelResponse]:
    response.headers["Cache-Control"] = "private, no-store"
    if request.app.state.database_sessions is None:
        return []
    return [
        ChatModelResponse(
            id=model.id, label=model.label, provider=PROVIDER_LABELS[model.provider], local=model.local, tier=model.tier,
            library_evidence=True if request.app.state.settings.hosted_library_evidence_enabled else None,
        )
        for model in CHAT_MODELS.values()
        if model_available(model, request.app.state.settings, request.app.state.chat_providers)
    ]
