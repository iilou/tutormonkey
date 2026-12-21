import logging

from langfuse import get_client, propagate_attributes
from sqlalchemy.orm import Session

from app.core.ai.embeddings.base import Embedder
from app.core.models import Document
from app.features.indexing.chunking import IndexingError
from app.features.indexing.claims import mark_failed
from app.features.indexing.service import index_document

logger = logging.getLogger("indexing")


def process_document(db: Session, document: Document, embedder: Embedder) -> None:
    document_id = document.id
    observation_context = get_client().start_as_current_observation(
        name="index-document",
        as_type="span",
        input={"document_id": str(document_id), "title": document.title, "file_type": document.file_type},
    )
    with observation_context as observation:
        with propagate_attributes(user_id=str(document.user_id), trace_name="index-document"):
            logger.info("Indexing document %s.", document_id)
            try:
                index_document(db, document, embedder)
            except IndexingError as error:
                observation.update(level="ERROR", status_message=str(error))
                mark_failed(db, document_id, str(error))
            except Exception as error:
                observation.update(level="ERROR", status_message=str(error))
                raise
