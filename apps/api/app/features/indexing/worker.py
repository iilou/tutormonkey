import logging
import signal
import time

from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

from app.core import tracing
from app.core.ai.embeddings.base import Embedder, EmbeddingError, get_embedder
from app.core.config import settings
from app.core.db import open_session
from app.core.models import Document
from app.features.indexing.processing import process_document
from app.features.indexing.service import (
    claim_next_document,
    mark_failed,
    requeue_interrupted_documents,
)

SECONDS_BETWEEN_CHECKS = 2
UNEXPECTED_ERROR_MESSAGE = "Indexing failed unexpectedly. Retry indexing."

logger = logging.getLogger("indexing")


def run_worker() -> None:
    listen_for_shutdown()
    langfuse = tracing.start_tracing()
    embedder = get_embedder()
    with open_session() as db:
        requeue_interrupted_documents(db)
    logger.info("Indexing worker started in %s mode with %s.", settings.environment, embedder.model_name)

    while True:
        try:
            has_indexed = index_next_document(embedder)
        except DBAPIError:
            logger.warning("Lost the database connection. Retrying.", exc_info=True)
            time.sleep(SECONDS_BETWEEN_CHECKS)
            continue
        if has_indexed:
            langfuse.flush()
        else:
            time.sleep(SECONDS_BETWEEN_CHECKS)


def index_next_document(embedder: Embedder) -> bool:
    with open_session() as db:
        document = claim_next_document(db)
        if document is None:
            return False
        index_or_mark_failed(db, document, embedder)
        return True


def listen_for_shutdown() -> None:
    signal.signal(signal.SIGTERM, stop_worker)


def stop_worker(signal_number: int, frame: object) -> None:
    logger.info("Indexing worker stopping.")
    raise SystemExit(0)


def index_or_mark_failed(db: Session, document: Document, embedder: Embedder) -> None:
    document_id = document.id
    try:
        process_document(db, document, embedder)
    except EmbeddingError as error:
        mark_failed(db, document_id, str(error))
    except Exception:
        logger.exception("Indexing document %s failed.", document_id)
        mark_failed(db, document_id, UNEXPECTED_ERROR_MESSAGE)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    run_worker()
