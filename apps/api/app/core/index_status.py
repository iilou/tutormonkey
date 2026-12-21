from datetime import timedelta
from typing import Literal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.models import Document

IndexStatus = Literal["queued", "processing", "ready", "failed"]

QUEUED = "queued"
PROCESSING = "processing"
READY = "ready"
FAILED = "failed"
UNFINISHED_STATUSES = (QUEUED, PROCESSING)
FINISHED_STATUSES = (READY, FAILED)

STALE_AFTER = timedelta(minutes=5)
MAX_ATTEMPTS = 3
REPEATED_FAILURE_MESSAGE = "Indexing failed repeatedly. Retry indexing."


def queue_for_indexing(document: Document) -> None:
    document.index_status = QUEUED
    document.index_error = None
    document.index_updated_at = func.now()
    document.index_attempts = 0


def can_reindex(db: Session, document: Document) -> bool:
    if document.index_status in FINISHED_STATUSES:
        return True
    query = select(is_older_than_stale()).where(Document.id == document.id)
    return db.scalar(query) is True


def is_older_than_stale():
    return Document.index_updated_at < func.now() - STALE_AFTER
