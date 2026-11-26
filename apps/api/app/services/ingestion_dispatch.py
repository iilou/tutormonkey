import asyncio
import logging

from redis.exceptions import RedisError
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, sessionmaker

from app.integrations.ingestion_queue import IngestionQueue
from app.repositories.ingestion_repository import IngestionRepository

logger = logging.getLogger(__name__)

MAX_ATTEMPTS = 3
DISPATCH_INTERVAL_SECONDS = 5
DISPATCH_RETRY_SECONDS = 30
BATCH_SIZE = 20


def reconcile_ingestion(
    sessions: sessionmaker[Session], queue: IngestionQueue, *, backfill: bool = False,
    replacement_model: str | None = None,
) -> None:
    with sessions.begin() as session:
        repository = IngestionRepository(session)
        repository.recover_expired(max_attempts=MAX_ATTEMPTS, limit=BATCH_SIZE)
        if backfill:
            repository.backfill(limit=BATCH_SIZE)
        if replacement_model:
            repository.queue_model_replacements(replacement_model, limit=BATCH_SIZE)
        deliveries = repository.reserve_deliveries(limit=BATCH_SIZE, delay_seconds=DISPATCH_RETRY_SECONDS)
    for delivery in deliveries:
        queue.dispatch(delivery)


async def dispatch_ingestion(
    sessions: sessionmaker[Session], queue: IngestionQueue, stop: asyncio.Event,
    *, replacement_model: str | None = None,
) -> None:
    while not stop.is_set():
        try:
            await asyncio.to_thread(
                reconcile_ingestion, sessions, queue, backfill=True, replacement_model=replacement_model,
            )
        except (SQLAlchemyError, RedisError):
            logger.warning("Ingestion reconciliation could not reach PostgreSQL or Redis.")
        try:
            await asyncio.wait_for(stop.wait(), timeout=DISPATCH_INTERVAL_SECONDS)
        except TimeoutError:
            continue
