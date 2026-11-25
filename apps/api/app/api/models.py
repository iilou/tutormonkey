from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel

from app.api.dependencies import require_user_id

router = APIRouter()


class ChatModelResponse(BaseModel):
    id: str
    label: str


@router.get("/models")
def list_models(
    response: Response, _user_id: Annotated[UUID, Depends(require_user_id)],
) -> list[ChatModelResponse]:
    response.headers["Cache-Control"] = "private, no-store"
    # The provider stays unavailable until usage limits and live requests are wired.
    return []
