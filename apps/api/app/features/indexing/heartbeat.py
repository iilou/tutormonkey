import logging
from collections.abc import Iterator
from contextlib import contextmanager
from threading import Event, Thread
from uuid import UUID

from app.core.db import open_session
from app.features.indexing.claims import refresh_claim

HEARTBEAT_SECONDS = 60

logger = logging.getLogger("indexing")


@contextmanager
def keep_claim_fresh(document_id: UUID) -> Iterator[None]:
    stop = Event()
    Thread(target=refresh_until_stopped, args=(document_id, stop), daemon=True).start()
    try:
        yield
    finally:
        stop.set()


def refresh_until_stopped(document_id: UUID, stop: Event) -> None:
    while not stop.wait(HEARTBEAT_SECONDS):
        try:
            with open_session() as db:
                refresh_claim(db, document_id)
        except Exception:
            logger.warning("Couldn't refresh the timestamp of document %s.", document_id, exc_info=True)
