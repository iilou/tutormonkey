from datetime import timedelta
from uuid import UUID

from sqlalchemy import and_, func, or_, select, text, update
from sqlalchemy.orm import Session

from app.core.index_status import FAILED, PROCESSING, QUEUED, is_older_than_stale
from app.core.models import Document

RETRY_DELAY = timedelta(seconds=60)


def claim_document(db: Session, document_id: UUID) -> Document | None:
    is_queued = Document.index_status == QUEUED
    query = (
        update(Document)
        .where(Document.id == document_id, or_(is_queued, is_abandoned()))
        .values(index_status=PROCESSING, index_attempts=Document.index_attempts + 1)
        .returning(Document)
        .execution_options(synchronize_session=False)
    )
    document = db.scalar(query)
    db.commit()
    return document


def claim_next_document(db: Session) -> Document | None:
    has_waited = or_(Document.index_attempts == 0, Document.index_updated_at < func.now() - RETRY_DELAY)
    is_due = and_(Document.index_status == QUEUED, has_waited)
    query = (
        select(Document)
        .where(or_(is_due, is_abandoned()))
        .order_by(Document.created_at)
        .limit(1)
        .with_for_update(skip_locked=True)
    )
    document = db.scalar(query)
    if document is None:
        return None

    document.index_status = PROCESSING
    document.index_attempts += 1
    document.index_updated_at = func.now()
    db.commit()
    return document


def is_abandoned():
    return and_(Document.index_status == PROCESSING, is_older_than_stale())


def is_being_indexed(db: Session, document_id: UUID) -> bool:
    query = select(Document.id).where(Document.id == document_id, Document.index_status == PROCESSING)
    return db.scalar(query) is not None


def refresh_claim(db: Session, document_id: UUID) -> None:
    query = (
        update(Document)
        .where(Document.id == document_id, Document.index_status == PROCESSING)
        .values(index_updated_at=func.now())
    )
    db.execute(query)
    db.commit()


def requeue_document(db: Session, document_id: UUID) -> None:
    db.rollback()
    query = (
        update(Document)
        .where(Document.id == document_id, Document.index_status == PROCESSING)
        .values(index_status=QUEUED)
    )
    db.execute(query)
    db.commit()


def mark_failed(db: Session, document_id: UUID, message: str) -> None:
    db.rollback()
    document = db.get(Document, document_id)
    if document is None:
        return

    document.index_status = FAILED
    document.index_error = message
    db.commit()


def mark_overdue(db: Session, document_id: UUID, message: str) -> None:
    db.execute(text("set local lock_timeout = '10s'"))
    query = (
        update(Document)
        .where(Document.id == document_id, Document.index_status == PROCESSING)
        .values(index_status=FAILED, index_error=message)
    )
    db.execute(query)
    db.commit()


def requeue_interrupted_documents(db: Session) -> None:
    query = update(Document).where(Document.index_status == PROCESSING).values(index_status=QUEUED)
    db.execute(query)
    db.commit()
