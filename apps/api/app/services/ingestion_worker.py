from sqlalchemy.orm import Session, sessionmaker

from app.integrations.ingestion_queue import JOB_TIMEOUT_SECONDS
from app.integrations.ollama_embeddings import (
    EMBEDDING_DIMENSIONS, EmbeddingUnavailable, OllamaEmbeddings,
)
from app.integrations.r2 import ObjectMissing, R2Storage, StorageUnavailable, UnexpectedObjectSize
from app.integrations.voyage import Voyage
from app.repositories.ingestion_repository import IngestionDelivery, IngestionRepository
from app.services.document_extraction import EXTRACTION_CONFIG, ExtractionFailed, extract_chunks
from app.services.ingestion_dispatch import MAX_ATTEMPTS
from app.services.retrieval_budget import RetrievalBudgetExceeded

EMBEDDING_BATCH_SIZE = 16


def index_document(
    sessions: sessionmaker[Session], delivery: IngestionDelivery, storage: R2Storage,
    embeddings: OllamaEmbeddings | Voyage, *, max_file_bytes: int,
) -> None:
    with sessions.begin() as session:
        work = IngestionRepository(session).claim(delivery, lease_seconds=JOB_TIMEOUT_SECONDS + 30)
    if work is None:
        return

    error_code = None
    retry = False
    try:
        if not 0 < work.file_size <= max_file_bytes:
            raise ExtractionFailed("file_size_limit")
        data = storage.read_upload(work.storage_key, work.file_size)
        chunks = extract_chunks(data, work.file_type)
        model = embeddings.identity()
        vectors = []
        for start in range(0, len(chunks), EMBEDDING_BATCH_SIZE):
            batch = chunks[start:start + EMBEDDING_BATCH_SIZE]
            vectors.extend(embeddings.embed([chunk.content for chunk in batch]))
        if embeddings.identity() != model:
            raise EmbeddingUnavailable()
    except ExtractionFailed as error:
        error_code = str(error)
    except (ObjectMissing, UnexpectedObjectSize):
        error_code = "stored_file_unavailable"
    except StorageUnavailable:
        error_code, retry = "storage_unavailable", True
    except RetrievalBudgetExceeded:
        error_code = "embedding_budget_exceeded"
    except EmbeddingUnavailable:
        error_code, retry = "embedding_unavailable", True

    with sessions.begin() as session:
        repository = IngestionRepository(session)
        if not repository.lock_current_work(delivery, work):
            return
        if not repository.is_latest_index(work):
            repository.finish(delivery, work, status="failed", error_code="superseded")
        elif error_code is not None:
            status = "pending" if retry and delivery.attempt < MAX_ATTEMPTS else "failed"
            repository.finish(delivery, work, status=status, error_code=error_code)
        else:
            repository.publish(
                delivery, work, chunks, vectors, model=model,
                config={**EXTRACTION_CONFIG, "embedding_dimensions": EMBEDDING_DIMENSIONS},
            )
