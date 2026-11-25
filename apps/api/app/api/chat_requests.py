from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, Response

from app.api.dependencies import require_user_id
from app.api.errors import ErrorResponse
from app.schemas.chat_request import ChatRequestResponse
from app.services.chat_request_service import ChatRequestService

router = APIRouter(prefix="/ai/requests", tags=["chat requests"])


@router.get("/{request_id}", responses={status: {"model": ErrorResponse} for status in (401, 404, 422, 503)})
def get_chat_request(
    request_id: UUID, request: Request, response: Response, user_id: Annotated[UUID, Depends(require_user_id)],
) -> ChatRequestResponse:
    sessions = request.app.state.database_sessions
    if sessions is None:
        raise HTTPException(status_code=503, detail="Database unavailable")
    response.headers["Cache-Control"] = "private, no-store"
    return ChatRequestService(sessions, request.app.state.settings).get_status(user_id, request_id)
