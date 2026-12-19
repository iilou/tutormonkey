import json
import logging
from uuid import UUID

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError

from app.core.config import settings

logger = logging.getLogger(__name__)

client = boto3.client(
    "sqs",
    region_name=settings.aws_region,
    config=Config(
        connect_timeout=2,
        read_timeout=5,
        retries={"mode": "standard", "total_max_attempts": 2},
    ),
)


def send_index_job(document_id: UUID) -> None:
    if settings.indexing_queue_url is None:
        return

    body = json.dumps({"document_id": str(document_id)})
    try:
        client.send_message(QueueUrl=settings.indexing_queue_url, MessageBody=body)
    except (BotoCoreError, ClientError):
        logger.warning("Couldn't send the index job for document %s.", document_id, exc_info=True)


def delay_message(receipt_handle: str, seconds: int) -> None:
    client.change_message_visibility(
        QueueUrl=settings.indexing_queue_url,
        ReceiptHandle=receipt_handle,
        VisibilityTimeout=seconds,
    )
