from uuid import UUID

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.models.annotation import Annotation
from app.models.conversation import Conversation, Message
from app.models.document import Document
from app.repositories.document_repository import available_to


class AnnotationRepository:
    def __init__(self, session: Session) -> None:
        self.session = session

    def list_owned(self, user_id: UUID, document_id: UUID) -> list[Annotation] | None:
        rows = self.session.scalars(
            select(Annotation)
            .select_from(Document)
            .outerjoin(Annotation, Annotation.document_id == Document.id)
            .where(Document.id == document_id, available_to(user_id))
            .order_by(Annotation.created_at.desc(), Annotation.id.desc())
        ).all()
        return [row for row in rows if row is not None] if rows else None

    def find_owned_response(self, user_id: UUID, document_id: UUID, message_id: UUID) -> Message | None:
        return self.session.scalar(
            select(Message)
            .join(Conversation, Conversation.id == Message.conversation_id)
            .join(Document, Document.id == Conversation.document_id)
            .where(
                Document.id == document_id, available_to(user_id), Message.id == message_id,
                Message.role == "assistant", Message.status == "completed",
            )
        )

    def find_by_message(self, document_id: UUID, message_id: UUID) -> Annotation | None:
        return self.session.scalar(select(Annotation).where(
            Annotation.document_id == document_id, Annotation.message_id == message_id,
        ))

    def delete_owned(self, user_id: UUID, annotation_id: UUID) -> UUID | None:
        parent_id = select(Annotation.document_id).where(Annotation.id == annotation_id).scalar_subquery()
        document_id = self.session.scalar(
            select(Document.id).where(Document.id == parent_id, available_to(user_id)).with_for_update()
        )
        if document_id is None:
            return None
        return self.session.scalar(delete(Annotation).where(
            Annotation.document_id == document_id, Annotation.id == annotation_id,
        ).returning(Annotation.id))
