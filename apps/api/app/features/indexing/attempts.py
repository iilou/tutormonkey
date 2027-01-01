import logging

from sqlalchemy.orm import Session

from app.core.index_status import MAX_ATTEMPTS, REPEATED_FAILURE_MESSAGE
from app.core.models import Document
from app.features.indexing.ai import IndexingAi
from app.features.indexing.claims import mark_failed, requeue_document
from app.features.indexing.heartbeat import keep_claim_fresh
from app.features.indexing.processing import process_document

logger = logging.getLogger("indexing")


def attempt_document(db: Session, document: Document, ai: IndexingAi) -> bool:
    document_id, attempt = document.id, document.index_attempts
    if attempt > MAX_ATTEMPTS:
        logger.warning("Document %s never finished in %s attempts. Giving up.", document_id, MAX_ATTEMPTS)
        mark_failed(db, document_id, REPEATED_FAILURE_MESSAGE)
        return True

    try:
        with keep_claim_fresh(document_id):
            process_document(db, document, ai)
    except Exception:
        logger.warning("Attempt %s to index document %s failed.", attempt, document_id, exc_info=True)
        if attempt == MAX_ATTEMPTS:
            mark_failed(db, document_id, REPEATED_FAILURE_MESSAGE)
            return True
        requeue_document(db, document_id)
        return False
    return True
