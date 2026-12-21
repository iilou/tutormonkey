import json
import logging
from uuid import UUID

from sqlalchemy.orm import Session

from app.core import queue, tracing
from app.core.ai.embeddings.base import Embedder, get_embedder
from app.core.db import open_session
from app.core.index_status import MAX_ATTEMPTS, REPEATED_FAILURE_MESSAGE
from app.features.indexing.claims import (
    claim_document,
    mark_failed,
    mark_failed_if_stale,
    requeue_document,
    seconds_until_stale,
)
from app.features.indexing.processing import process_document
from app.features.indexing.sweeper import sweep_stuck_documents

RETRY_DELAY_SECONDS = 60

logger = logging.getLogger("indexing")
logging.getLogger().setLevel(logging.INFO)


class DocumentBusy(Exception):
    pass


def handle_index_jobs(event: dict, context: object) -> None:
    langfuse = tracing.start_tracing()
    embedder = get_embedder()
    try:
        for record in event["Records"]:
            index_job(record, embedder)
    finally:
        langfuse.flush()


def handle_dead_letters(event: dict, context: object) -> None:
    for record in event["Records"]:
        document_id = read_document_id(record)
        if document_id is None:
            continue
        logger.warning("Document %s reached the dead-letter queue.", document_id)
        with open_session() as db:
            mark_failed_if_stale(db, document_id, REPEATED_FAILURE_MESSAGE)


def handle_sweep(event: dict, context: object) -> None:
    with open_session() as db:
        document_ids = sweep_stuck_documents(db)
    for document_id in document_ids:
        queue.send_index_job(document_id)
    logger.info("Sweep sent %s documents to the queue again.", len(document_ids))


def index_job(record: dict, embedder: Embedder) -> None:
    document_id = read_document_id(record)
    if document_id is None:
        return

    receipt_handle = record["receiptHandle"]
    with open_session() as db:
        document = claim_document(db, document_id)
        if document is None:
            delay_if_busy(db, document_id, receipt_handle)
            return

        is_over_limit = document.index_attempts > MAX_ATTEMPTS
        if is_over_limit:
            logger.warning("Document %s failed %s times. Giving up.", document_id, MAX_ATTEMPTS)
            mark_failed(db, document_id, REPEATED_FAILURE_MESSAGE)
            return

        try:
            process_document(db, document, embedder)
        except Exception:
            retry_later(db, document_id, receipt_handle)
            raise


def read_document_id(record: dict) -> UUID | None:
    try:
        body = json.loads(record["body"])
        return UUID(body["document_id"])
    except (ValueError, KeyError, TypeError, AttributeError):
        logger.warning("Skipping a message without a valid document id: %r", record.get("body"))
        return None


def delay_if_busy(db: Session, document_id: UUID, receipt_handle: str) -> None:
    seconds = seconds_until_stale(db, document_id)
    if seconds is None:
        logger.info("Document %s needs no indexing. Skipping.", document_id)
        return

    queue.delay_message(receipt_handle, seconds)
    raise DocumentBusy(f"Document {document_id} is being indexed by another run.")


def retry_later(db: Session, document_id: UUID, receipt_handle: str) -> None:
    logger.warning("Indexing document %s failed. Retrying soon.", document_id, exc_info=True)
    try:
        requeue_document(db, document_id)
    except Exception:
        logger.warning("Couldn't put document %s back in the queue.", document_id, exc_info=True)
    try:
        queue.delay_message(receipt_handle, RETRY_DELAY_SECONDS)
    except Exception:
        logger.warning("Couldn't shorten the retry delay for document %s.", document_id, exc_info=True)
