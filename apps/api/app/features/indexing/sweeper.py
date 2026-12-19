from datetime import timedelta
from uuid import UUID

from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session

from app.core.models import Document
from app.features.indexing.service import MAX_ATTEMPTS, REPEATED_FAILURE_MESSAGE, STALE_AFTER

QUEUED_RESEND_AFTER = timedelta(minutes=2)
SWEEP_LIMIT = 100


def sweep_stuck_documents(db: Session) -> list[UUID]:
    resend_ids = []
    for document in find_stuck_documents(db):
        should_resend = sweep_document(document)
        if should_resend:
            resend_ids.append(document.id)
    db.commit()
    return resend_ids


def find_stuck_documents(db: Session) -> list[Document]:
    is_lost = and_(
        Document.index_status == "queued",
        Document.index_updated_at < func.now() - QUEUED_RESEND_AFTER,
    )
    is_stale = and_(
        Document.index_status == "processing",
        Document.index_updated_at < func.now() - STALE_AFTER,
    )
    query = (
        select(Document)
        .where(or_(is_lost, is_stale))
        .order_by(Document.index_updated_at)
        .limit(SWEEP_LIMIT)
        .with_for_update(skip_locked=True)
    )
    return list(db.scalars(query))


def sweep_document(document: Document) -> bool:
    if document.index_status == "queued":
        document.index_updated_at = func.now()
        return True

    is_over_limit = document.index_attempts >= MAX_ATTEMPTS
    if is_over_limit:
        document.index_status = "failed"
        document.index_error = REPEATED_FAILURE_MESSAGE
        return False

    document.index_status = "queued"
    return True
