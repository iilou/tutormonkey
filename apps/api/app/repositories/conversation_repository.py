from uuid import UUID

from sqlalchemy import ColumnElement, and_, select
from sqlalchemy.orm import Session

from app.models.conversation import Conversation, Message
from app.models.document import Document


def _available_to(user_id: UUID) -> ColumnElement[bool]:
    return and_(Document.user_id == user_id, Document.upload_status == "available")


class ConversationRepository:
    def __init__(self, session: Session) -> None:
        self.session = session

    def list_owned(self, user_id: UUID, document_id: UUID) -> list[Conversation] | None:
        statement = (
            select(Conversation)
            .select_from(Document)
            .outerjoin(Conversation, Conversation.document_id == Document.id)
            .where(Document.id == document_id, _available_to(user_id))
            .order_by(Conversation.updated_at.desc(), Conversation.id.desc())
        )
        rows = self.session.scalars(statement).all()
        return [row for row in rows if row is not None] if rows else None

    def list_owned_messages(self, user_id: UUID, conversation_id: UUID) -> list[Message] | None:
        statement = (
            select(Message)
            .select_from(Conversation)
            .join(Document, Document.id == Conversation.document_id)
            .outerjoin(Message, Message.conversation_id == Conversation.id)
            .where(Conversation.id == conversation_id, _available_to(user_id))
            .order_by(Message.sequence_number)
        )
        rows = self.session.scalars(statement).all()
        return [row for row in rows if row is not None] if rows else None

    def lock_owned_document(self, user_id: UUID, document_id: UUID) -> bool:
        statement = (
            select(Document.id)
            .where(Document.id == document_id, _available_to(user_id))
            .with_for_update()
        )
        return self.session.scalar(statement) is not None

    def find_owned_for_write(self, user_id: UUID, conversation_id: UUID) -> Conversation | None:
        # Lock the parent first, in the same order as document deletion and its cascades.
        parent_id = select(Conversation.document_id).where(
            Conversation.id == conversation_id,
        ).scalar_subquery()
        document_id = self.session.scalar(
            select(Document.id)
            .where(Document.id == parent_id, _available_to(user_id))
            .with_for_update()
        )
        if document_id is None:
            return None
        return self.session.scalar(select(Conversation).where(
            Conversation.id == conversation_id, Conversation.document_id == document_id,
        ))

    def add(self, conversation: Conversation) -> None:
        self.session.add(conversation)

    def delete(self, conversation: Conversation) -> None:
        self.session.delete(conversation)
