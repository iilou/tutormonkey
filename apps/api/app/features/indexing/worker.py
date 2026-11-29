import logging
import time

from app.core.ai.embeddings import EmbeddingError, get_embedder
from app.core.config import settings
from app.core.db import open_session
from app.features.indexing.chunking import IndexingError
from app.features.indexing.service import (
    claim_next_document,
    index_document,
    mark_failed,
    requeue_interrupted_documents,
)

SECONDS_BETWEEN_CHECKS = 2
UNEXPECTED_ERROR_MESSAGE = "Indexing failed unexpectedly. Retry indexing."

logger = logging.getLogger("indexing")


def run_worker() -> None:
    embedder = get_embedder()
    with open_session() as db:
        requeue_interrupted_documents(db)
    logger.info("Indexing worker started in %s mode with %s.", settings.environment, embedder.model_name)

    while True:
        with open_session() as db:
            document = claim_next_document(db)
            if document is None:
                time.sleep(SECONDS_BETWEEN_CHECKS)
                continue

            document_id = document.id
            logger.info("Indexing document %s.", document_id)
            try:
                index_document(db, document, embedder)
            except (IndexingError, EmbeddingError) as error:
                mark_failed(db, document_id, str(error))
            except Exception:
                logger.exception("Indexing document %s failed.", document_id)
                mark_failed(db, document_id, UNEXPECTED_ERROR_MESSAGE)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    logging.getLogger("pypdf").setLevel(logging.ERROR)
    run_worker()
