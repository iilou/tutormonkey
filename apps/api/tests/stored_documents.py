from datetime import timedelta
from uuid import UUID, uuid4

from sqlalchemy import func, update
from sqlalchemy.orm import Session

from app.core.models import Document
from tests.courses import add_course
from tests.pdfs import text_pdf


def store_document(
    session: Session,
    user_id: UUID,
    files: dict[str, bytes],
    content: bytes = text_pdf("Some text to index."),
    index_status: str = "queued",
    attempts: int = 0,
    updated_seconds_ago: int | None = None,
) -> Document:
    storage_key = f"key-{uuid4()}"
    files[storage_key] = content
    document = Document(
        user_id=user_id,
        course_id=add_course(session, user_id),
        title="notes.pdf",
        display_name="notes.pdf",
        file_type="pdf",
        file_size=len(content),
        storage_key=storage_key,
        upload_status="available",
        index_status=index_status,
        index_attempts=attempts,
    )
    session.add(document)
    session.commit()
    if updated_seconds_ago is not None:
        move_index_clock(session, document, updated_seconds_ago)
    return document


def move_index_clock(session: Session, document: Document, seconds_ago: int) -> None:
    moved_to = func.now() - timedelta(seconds=seconds_ago)
    session.execute(update(Document).where(Document.id == document.id).values(index_updated_at=moved_to))
    session.commit()
