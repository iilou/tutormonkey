import logging
import os
from collections.abc import Iterator
from contextlib import contextmanager
from threading import Timer
from uuid import UUID

from app.core.db import open_session
from app.features.indexing.claims import mark_overdue

MAX_RUN_SECONDS = 25 * 60
OVERDUE_MESSAGE = "This file takes too long to index. Split it into smaller files and upload those."

logger = logging.getLogger("indexing")


@contextmanager
def stop_after_deadline(document_id: UUID) -> Iterator[None]:
    timer = Timer(MAX_RUN_SECONDS, stop_overdue_run, [document_id])
    timer.daemon = True
    timer.start()
    try:
        yield
    finally:
        timer.cancel()


def stop_overdue_run(document_id: UUID) -> None:
    logger.error("Document %s took longer than %s seconds. Stopping.", document_id, MAX_RUN_SECONDS)
    try:
        with open_session() as db:
            mark_overdue(db, document_id, OVERDUE_MESSAGE)
    except Exception:
        logger.exception("Couldn't mark document %s as failed.", document_id)
    finally:
        os._exit(1)
