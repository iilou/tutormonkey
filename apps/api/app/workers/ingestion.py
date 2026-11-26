import logging
from functools import partial
from uuid import UUID

from sqlalchemy.orm import sessionmaker

from app.core.config import Settings
from app.core.database import create_database_engine
from app.integrations.ollama_embeddings import OllamaEmbeddings, local_embedding_client
from app.integrations.r2 import configured_r2_storage
from app.integrations.voyage import Voyage, voyage_client
from app.repositories.ingestion_repository import IngestionDelivery
from app.services.ingestion_worker import index_document
from app.services.retrieval_budget import charge_ingestion


def run(job_id: str, attempt: int) -> None:
    settings = Settings.from_env()
    storage = configured_r2_storage(settings)
    if not settings.database_url or storage is None:
        raise RuntimeError("Ingestion requires PostgreSQL and R2 configuration.")
    logging.getLogger("pypdf").setLevel(logging.CRITICAL + 1)
    engine = create_database_engine(settings.database_url.get_secret_value())
    try:
        sessions = sessionmaker(bind=engine)
        delivery = IngestionDelivery(UUID(job_id), attempt)
        if settings.app_environment == "development":
            with local_embedding_client() as client:
                index_document(sessions, delivery, storage, OllamaEmbeddings(client), max_file_bytes=settings.upload_max_bytes)
        elif settings.voyage_api_key and settings.ingestion_daily_limit_usd:
            with voyage_client(settings.voyage_api_key.get_secret_value(), timeout=20) as client:
                embeddings = Voyage(client, partial(charge_ingestion, sessions, settings.ingestion_daily_limit_usd))
                index_document(sessions, delivery, storage, embeddings, max_file_bytes=settings.upload_max_bytes)
        else:
            raise RuntimeError("Production ingestion requires Voyage and an ingestion budget.")
    finally:
        engine.dispose()
