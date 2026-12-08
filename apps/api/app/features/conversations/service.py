from datetime import datetime
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.models import Citation, Conversation, Document, Message
from app.core.schemas import CitationOut
from app.features.conversations.schemas import ConversationOut, MessageOut


def list_conversations(db: Session, user_id: UUID) -> list[ConversationOut]:
    last_message_at = (
        select(func.max(Message.created_at))
        .where(Message.conversation_id == Conversation.id)
        .correlate(Conversation)
        .scalar_subquery()
    )
    last_activity_at = func.coalesce(last_message_at, Conversation.created_at)
    query = (
        select(Conversation, last_activity_at)
        .where(Conversation.user_id == user_id)
        .order_by(last_activity_at.desc(), Conversation.created_at.desc())
    )
    return [to_conversation_out(conversation, activity_at) for conversation, activity_at in db.execute(query)]


def create_conversation(db: Session, user_id: UUID, title: str) -> ConversationOut:
    conversation = Conversation(user_id=user_id, title=title)
    db.add(conversation)
    db.commit()
    return to_conversation_out(conversation, conversation.created_at)


def rename_conversation(db: Session, user_id: UUID, conversation_id: UUID, title: str) -> ConversationOut:
    conversation = get_owned_conversation(db, user_id, conversation_id)
    conversation.title = title
    db.commit()
    last_activity_at = find_last_activity(db, conversation)
    return to_conversation_out(conversation, last_activity_at)


def delete_conversation(db: Session, user_id: UUID, conversation_id: UUID) -> None:
    conversation = get_owned_conversation(db, user_id, conversation_id)
    db.delete(conversation)
    db.commit()


def list_messages(db: Session, user_id: UUID, conversation_id: UUID) -> list[MessageOut]:
    get_owned_conversation(db, user_id, conversation_id)
    query = select(Message).where(Message.conversation_id == conversation_id).order_by(Message.created_at)
    messages = list(db.scalars(query))
    message_ids = [message.id for message in messages]
    citations_by_message = load_citations(db, user_id, message_ids)

    results = []
    for message in messages:
        citations = citations_by_message.get(message.id, [])
        result = MessageOut(
            id=message.id,
            role=message.role,
            content=message.content,
            status=message.status,
            model=message.model,
            citations=citations,
            created_at=message.created_at,
        )
        results.append(result)
    return results


def get_owned_conversation(db: Session, user_id: UUID, conversation_id: UUID) -> Conversation:
    query = select(Conversation).where(Conversation.id == conversation_id, Conversation.user_id == user_id)
    conversation = db.scalar(query)
    if conversation is None:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    return conversation


def find_last_activity(db: Session, conversation: Conversation) -> datetime:
    query = select(func.max(Message.created_at)).where(Message.conversation_id == conversation.id)
    last_message_at = db.scalar(query)
    if last_message_at is None:
        return conversation.created_at
    return last_message_at


def to_conversation_out(conversation: Conversation, last_activity_at: datetime) -> ConversationOut:
    return ConversationOut(
        id=conversation.id,
        title=conversation.title,
        created_at=conversation.created_at,
        last_activity_at=last_activity_at,
    )


def load_citations(db: Session, user_id: UUID, message_ids: list[UUID]) -> dict[UUID, list[CitationOut]]:
    is_owned_document = (Document.id == Citation.document_id) & (Document.user_id == user_id)
    query = (
        select(Citation, Document.display_name)
        .outerjoin(Document, is_owned_document)
        .where(Citation.message_id.in_(message_ids))
        .order_by(Citation.position)
    )
    citations_by_message: dict[UUID, list[CitationOut]] = {}
    for citation, display_name in db.execute(query):
        citation_out = to_citation_out(citation, display_name)
        citations_by_message.setdefault(citation.message_id, []).append(citation_out)
    return citations_by_message


def to_citation_out(citation: Citation, display_name: str | None) -> CitationOut:
    is_available = display_name is not None
    document_id = None
    if is_available:
        document_id = citation.document_id
    return CitationOut(
        source_id=citation.source_id,
        document_id=document_id,
        display_name=display_name,
        location=citation.location,
        available=is_available,
    )
