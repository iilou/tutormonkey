from uuid import UUID

from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from app.models.document import Document


class DocumentRepository:
    def __init__(self, session: Session) -> None:
        self.session = session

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
    ) -> Document | None:
        return self.session.scalar(
            update(Document).where(
                Document.user_id == user_id, Document.id == document_id,
                Document.upload_status == "available",
            ).values(reading_position=position).returning(Document)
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
