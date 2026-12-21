from uuid import UUID

from sqlalchemy import and_, func, or_, select, update
from sqlalchemy.orm import Session

from app.core.index_status import (
    FAILED,
    PROCESSING,
    QUEUED,
    STALE_AFTER,
    UNFINISHED_STATUSES,
    is_older_than_stale,
)
from app.core.models import Document


def claim_document(db: Session, document_id: UUID) -> Document | None:
    is_queued = Document.index_status == QUEUED
    is_stale = and_(Document.index_status == PROCESSING, is_older_than_stale())
    query = (
        update(Document)
        .where(Document.id == document_id, or_(is_queued, is_stale))
        .values(index_status=PROCESSING, index_attempts=Document.index_attempts + 1)
        .returning(Document)
        .execution_options(synchronize_session=False)
    )
    document = db.scalar(query)
    db.commit()
    return document


def seconds_until_stale(db: Session, document_id: UUID) -> int | None:
    time_left = Document.index_updated_at + STALE_AFTER - func.now()
    query = select(time_left).where(Document.id == document_id, Document.index_status == PROCESSING)
    remaining = db.scalar(query)
    if remaining is None:
        return None
    return max(int(remaining.total_seconds()), 1)


def requeue_document(db: Session, document_id: UUID) -> None:
    db.rollback()
    query = (
        update(Document)
        .where(Document.id == document_id, Document.index_status == PROCESSING)
        .values(index_status=QUEUED)
    )
    db.execute(query)
    db.commit()


def mark_failed_if_stale(db: Session, document_id: UUID, message: str) -> None:
    query = (
        update(Document)
        .where(
            Document.id == document_id,
            Document.index_status.in_(UNFINISHED_STATUSES),
            is_older_than_stale(),
        )
        .values(index_status=FAILED, index_error=message)
    )
    db.execute(query)
    db.commit()


def claim_next_document(db: Session) -> Document | None:
    query = (
        select(Document)
        .where(Document.index_status == QUEUED)
        .order_by(Document.created_at)
        .limit(1)
        .with_for_update(skip_locked=True)
    )
    document = db.scalar(query)
    if document is None:
        return None

    document.index_status = PROCESSING
    db.commit()
    return document


def mark_failed(db: Session, document_id: UUID, message: str) -> None:
    db.rollback()
    document = db.get(Document, document_id)
    if document is None:
        return

    document.index_status = FAILED
    document.index_error = message
    db.commit()


def requeue_interrupted_documents(db: Session) -> None:
    query = update(Document).where(Document.index_status == PROCESSING).values(index_status=QUEUED)
    db.execute(query)
    db.commit()
