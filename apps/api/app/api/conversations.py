from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from app.api.dependencies import database_session, require_user_id
from app.api.errors import ErrorResponse
from app.repositories.conversation_repository import ConversationRepository
from app.schemas.conversation import ConversationResponse, ConversationTitle, MessageResponse
from app.services.conversation_service import ConversationService

router = APIRouter(
    tags=["conversations"],
    responses={status: {"model": ErrorResponse} for status in (401, 404, 422, 500, 503)},
)
PRIVATE_HEADERS = {"Cache-Control": "private, no-store"}


def conversation_service(
    session: Annotated[Session, Depends(database_session)],
) -> ConversationService:
    return ConversationService(ConversationRepository(session))


UserId = Annotated[UUID, Depends(require_user_id)]
Conversations = Annotated[ConversationService, Depends(conversation_service)]


@router.get("/documents/{document_id}/conversations")
def list_conversations(
    document_id: UUID, response: Response, user_id: UserId, service: Conversations,
) -> list[ConversationResponse]:
    response.headers.update(PRIVATE_HEADERS)
    return service.list_conversations(user_id, document_id)


@router.post("/documents/{document_id}/conversations", status_code=201)
def create_conversation(
    document_id: UUID, title: ConversationTitle, response: Response,
    user_id: UserId, service: Conversations,
) -> ConversationResponse:
    response.headers.update(PRIVATE_HEADERS)
    return service.create_conversation(user_id, document_id, title.title)


@router.get("/conversations/{conversation_id}/messages")
def list_messages(
    conversation_id: UUID, response: Response, user_id: UserId, service: Conversations,
) -> list[MessageResponse]:
    response.headers.update(PRIVATE_HEADERS)
    return service.list_messages(user_id, conversation_id)


@router.patch("/conversations/{conversation_id}")
def rename_conversation(
    conversation_id: UUID, title: ConversationTitle, response: Response,
    user_id: UserId, service: Conversations,
) -> ConversationResponse:
    response.headers.update(PRIVATE_HEADERS)
    return service.rename_conversation(user_id, conversation_id, title.title)


@router.delete("/conversations/{conversation_id}", status_code=204)
def delete_conversation(
    conversation_id: UUID, user_id: UserId, service: Conversations,
) -> Response:
    service.delete_conversation(user_id, conversation_id)
    return Response(status_code=204, headers=PRIVATE_HEADERS)
