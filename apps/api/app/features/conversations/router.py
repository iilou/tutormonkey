from uuid import UUID

from fastapi import APIRouter

from app.core.auth import CurrentUserId
from app.core.db import Db
from app.features.conversations import service
from app.features.conversations.schemas import ConversationOut, ConversationTitle, MessageOut

router = APIRouter(tags=["conversations"])


@router.get("/documents/{document_id}/conversations")
def list_conversations(document_id: UUID, user_id: CurrentUserId, db: Db) -> list[ConversationOut]:
    return service.list_conversations(db, user_id, document_id)


@router.post("/documents/{document_id}/conversations", status_code=201)
def create_conversation(document_id: UUID, body: ConversationTitle, user_id: CurrentUserId, db: Db) -> ConversationOut:
    return service.create_conversation(db, user_id, document_id, body.title)


@router.patch("/conversations/{conversation_id}")
def rename_conversation(
    conversation_id: UUID,
    body: ConversationTitle,
    user_id: CurrentUserId,
    db: Db,
) -> ConversationOut:
    return service.rename_conversation(db, user_id, conversation_id, body.title)


@router.delete("/conversations/{conversation_id}", status_code=204)
def delete_conversation(conversation_id: UUID, user_id: CurrentUserId, db: Db) -> None:
    service.delete_conversation(db, user_id, conversation_id)


@router.get("/conversations/{conversation_id}/messages")
def list_messages(conversation_id: UUID, user_id: CurrentUserId, db: Db) -> list[MessageOut]:
    return service.list_messages(db, user_id, conversation_id)
