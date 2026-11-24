from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel

from app.api.dependencies import require_user_id

router = APIRouter(prefix="/auth")


class SessionResponse(BaseModel):
    user_id: UUID


@router.get("/session")
async def session(
    response: Response,
    user_id: Annotated[UUID, Depends(require_user_id)],
) -> SessionResponse:
    response.headers["Cache-Control"] = "private, no-store"
    return SessionResponse(user_id=user_id)
