import json
import logging
from uuid import uuid4

import pytest
from botocore.exceptions import ClientError
from pydantic import ValidationError

from app.core import queue
from app.core.config import Settings

QUEUE_URL = "https://sqs.test/q"


class RecordingClient:
    def __init__(self, fail: bool = False) -> None:
        self.fail = fail
        self.calls: list[tuple[str, dict]] = []

    def send_message(self, **arguments) -> dict:
        self.calls.append(("send_message", arguments))
        if self.fail:
            raise ClientError({"Error": {"Code": "InternalError"}}, "SendMessage")
        return {}

    def change_message_visibility(self, **arguments) -> dict:
        self.calls.append(("change_message_visibility", arguments))
        return {}


@pytest.fixture
def recording(monkeypatch, test_settings) -> RecordingClient:
    client = RecordingClient()
    monkeypatch.setattr(queue, "client", client)
    monkeypatch.setattr(test_settings, "indexing_queue_url", QUEUE_URL)
    return client


def test_send_does_nothing_without_a_queue_url(recording, monkeypatch, test_settings):
    monkeypatch.setattr(test_settings, "indexing_queue_url", None)

    queue.send_index_job(uuid4())

    assert recording.calls == []


def test_send_puts_the_document_id_on_the_queue(recording):
    document_id = uuid4()

    queue.send_index_job(document_id)

    message = {"QueueUrl": QUEUE_URL, "MessageBody": json.dumps({"document_id": str(document_id)})}
    assert recording.calls == [("send_message", message)]


def test_send_failure_is_logged_not_raised(recording, caplog):
    recording.fail = True
    document_id = uuid4()

    with caplog.at_level(logging.WARNING):
        queue.send_index_job(document_id)

    assert str(document_id) in caplog.text


def test_delay_changes_the_message_visibility(recording):
    queue.delay_message("handle-1", 60)

    change = {"QueueUrl": QUEUE_URL, "ReceiptHandle": "handle-1", "VisibilityTimeout": 60}
    assert recording.calls == [("change_message_visibility", change)]


def test_client_gives_up_quickly_when_sqs_is_unreachable():
    config = queue.client.meta.config

    assert config.connect_timeout <= 3
    assert config.read_timeout <= 5
    assert config.retries["total_max_attempts"] <= 2


def test_production_needs_a_queue_url():
    with pytest.raises(ValidationError, match="INDEXING_QUEUE_URL"):
        Settings(
            _env_file=None,
            environment="production",
            embedding_provider="voyage",
            rerank_provider="voyage",
            indexing_queue_url=None,
        )
