from uuid import UUID

from sqlalchemy import ColumnElement, and_, delete, select, update
from sqlalchemy.orm import Session

from app.models.document import Document


def available_to(user_id: UUID) -> ColumnElement[bool]:
    return and_(Document.user_id == user_id, Document.upload_status == "available")


class DocumentRepository:
    def __init__(self, session: Session) -> None:
        self.session = session

    def lock_available(self, user_id: UUID, document_id: UUID) -> Document | None:
        return self.session.scalar(
            select(Document).where(Document.id == document_id, available_to(user_id)).with_for_update()
        )

    def list_owned(self, user_id: UUID) -> list[Document]:
        statement = (
            select(Document)
            .where(Document.user_id == user_id, Document.upload_status != "deleting")
            .order_by(Document.created_at.desc(), Document.id.desc())
        )
        return list(self.session.scalars(statement))

    def add(self, document: Document) -> None:
        self.session.add(document)

    def finish_pending(
        self, user_id: UUID, document_id: UUID, *, status: str, file_type: str,
    ) -> Document | None:
        statement = (
            update(Document)
            .where(
                Document.user_id == user_id,
                Document.id == document_id,
                Document.upload_status == "pending",
            )
            .values(upload_status=status, file_type=file_type)
            .returning(Document)
        )
        return self.session.scalar(statement)

    def find_owned(self, user_id: UUID, document_id: UUID) -> Document | None:
        statement = select(Document).where(
            Document.user_id == user_id,
            Document.id == document_id,
            Document.upload_status != "deleting",
        )
        return self.session.scalar(statement)

    def list_deletions(self, user_id: UUID) -> list[Document]:
        return list(self.session.scalars(
            select(Document).where(
                Document.user_id == user_id, Document.upload_status == "deleting",
            ).order_by(Document.updated_at.desc(), Document.id.desc())
        ))

    def update_position(
        self, user_id: UUID, document_id: UUID, position: dict[str, int],
    ) -> UUID | None:
        return self.session.scalar(
            update(Document).where(
                Document.user_id == user_id, Document.id == document_id,
                Document.upload_status == "available",
            ).values(reading_position=position).returning(Document.id)
        )

    def mark_deleting(self, user_id: UUID, document_id: UUID) -> str | None:
        return self.session.scalar(
            update(Document).where(
                Document.user_id == user_id, Document.id == document_id,
            ).values(upload_status="deleting").returning(Document.storage_key)
        )

    def remove_deleting(self, user_id: UUID, document_id: UUID) -> None:
        self.session.execute(delete(Document).where(
            Document.user_id == user_id, Document.id == document_id,
            Document.upload_status == "deleting",
        ))
