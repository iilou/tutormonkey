import json
import logging
from base64 import b64encode
from uuid import UUID

import httpx
from sqlalchemy import update
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.index_status import FAILED, QUEUED
from app.core.models import Document

TASKS_URL = "https://cloudtasks.googleapis.com/v2"
TOKEN_URL = "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token"
LONGEST_RUN = "1800s"
UNSENT_MESSAGE = "Indexing couldn't start. Retry indexing."

logger = logging.getLogger(__name__)

client = httpx.Client(timeout=httpx.Timeout(5, connect=2), transport=httpx.HTTPTransport(retries=1))


class QueueError(Exception):
    pass


def send_document(db: Session, document_id: UUID) -> None:
    try:
        send_index_job(document_id)
    except QueueError:
        logger.warning("Couldn't send the index job for document %s.", document_id, exc_info=True)
        mark_unsent(db, document_id)


def send_index_job(document_id: UUID) -> None:
    if settings.indexing_queue is None:
        return

    try:
        token = read_access_token()
        response = client.post(
            f"{TASKS_URL}/{settings.indexing_queue}/tasks",
            headers={"Authorization": f"Bearer {token}"},
            json={"task": build_task(document_id)},
        )
        response.raise_for_status()
    except (httpx.HTTPError, KeyError, ValueError) as error:
        raise QueueError("The indexing queue didn't take the job.") from error


def read_access_token() -> str:
    response = client.get(TOKEN_URL, headers={"Metadata-Flavor": "Google"})
    response.raise_for_status()
    return response.json()["access_token"]


def build_task(document_id: UUID) -> dict:
    body = json.dumps({"document_id": str(document_id)})
    return {
        "httpRequest": {
            "httpMethod": "POST",
            "url": f"{settings.indexer_url}/index",
            "headers": {"Content-Type": "application/json"},
            "body": b64encode(body.encode()).decode(),
            "oidcToken": {
                "serviceAccountEmail": settings.queue_service_account,
                "audience": settings.indexer_url,
            },
        },
        "dispatchDeadline": LONGEST_RUN,
    }


def mark_unsent(db: Session, document_id: UUID) -> None:
    query = (
        update(Document)
        .where(Document.id == document_id, Document.index_status == QUEUED)
        .values(index_status=FAILED, index_error=UNSENT_MESSAGE)
        .execution_options(synchronize_session=False)
    )
    db.execute(query)
    db.commit()
