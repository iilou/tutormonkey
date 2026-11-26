import logging
from uuid import UUID

from sqlalchemy.orm import sessionmaker

from app.core.config import Settings
from app.core.database import create_database_engine
from app.integrations.ollama_embeddings import OllamaEmbeddings, local_embedding_client
from app.integrations.r2 import configured_r2_storage
from app.repositories.ingestion_repository import IngestionDelivery
from app.services.ingestion_worker import index_document


def run(job_id: str, attempt: int) -> None:
    settings = Settings.from_env()
    storage = configured_r2_storage(settings)
    if settings.app_environment != "development" or not settings.database_url or storage is None:
        raise RuntimeError("Local ingestion requires development mode, PostgreSQL, and R2 configuration.")
    logging.getLogger("pypdf").setLevel(logging.CRITICAL + 1)
    engine = create_database_engine(settings.database_url.get_secret_value())
    try:
        with local_embedding_client() as client:
            index_document(
                sessionmaker(bind=engine), IngestionDelivery(UUID(job_id), attempt),
                storage, OllamaEmbeddings(client), max_file_bytes=settings.upload_max_bytes,
            )
    finally:
        engine.dispose()
