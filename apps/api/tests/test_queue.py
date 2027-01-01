import json
import logging
from base64 import b64decode
from uuid import uuid4

import httpx
import pytest

from app.core import queue
from app.core.config import Settings
from app.main import check_indexing_queue
from tests.stored_documents import store_document

QUEUE = "projects/test/locations/us-east4/queues/indexing"
INDEXER_URL = "https://indexer.test"
CALLER = "queue-caller@test.iam.gserviceaccount.com"
QUEUE_SETTINGS = {"indexing_queue": QUEUE, "indexer_url": INDEXER_URL, "queue_service_account": CALLER}


class FakeGoogle:
    def __init__(self) -> None:
        self.requests: list[httpx.Request] = []
        self.token_reply = httpx.Response(200, json={"access_token": "short-lived"})
        self.queue_reply: httpx.Response | Exception = httpx.Response(200, json={})

    def answer(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        if request.url.host == "metadata.google.internal":
            return self.token_reply
        if isinstance(self.queue_reply, Exception):
            raise self.queue_reply
        return self.queue_reply


@pytest.fixture
def google(monkeypatch, test_settings) -> FakeGoogle:
    fake = FakeGoogle()
    monkeypatch.setattr(queue, "client", httpx.Client(transport=httpx.MockTransport(fake.answer)))
    for name, value in QUEUE_SETTINGS.items():
        monkeypatch.setattr(test_settings, name, value)
    return fake


def test_nothing_is_sent_without_a_queue(google, monkeypatch, test_settings):
    monkeypatch.setattr(test_settings, "indexing_queue", None)

    queue.send_index_job(uuid4())

    assert google.requests == []


def test_the_queue_gets_a_call_to_the_indexer_with_the_document_id(google):
    document_id = uuid4()

    queue.send_index_job(document_id)

    token_request, task_request = google.requests
    assert token_request.headers["Metadata-Flavor"] == "Google"
    assert str(task_request.url) == f"https://cloudtasks.googleapis.com/v2/{QUEUE}/tasks"
    assert task_request.headers["Authorization"] == "Bearer short-lived"
    task = json.loads(task_request.content)["task"]
    call = task["httpRequest"]
    assert task["dispatchDeadline"] == "1800s"
    assert (call["httpMethod"], call["url"]) == ("POST", f"{INDEXER_URL}/index")
    assert json.loads(b64decode(call["body"])) == {"document_id": str(document_id)}
    assert call["oidcToken"] == {"serviceAccountEmail": CALLER, "audience": INDEXER_URL}


@pytest.mark.parametrize(
    ("token_reply", "queue_reply"),
    [
        (httpx.Response(200, json={"access_token": "t"}), httpx.Response(403, json={})),
        (httpx.Response(200, json={"access_token": "t"}), httpx.ConnectTimeout("too slow")),
        (httpx.Response(404), httpx.Response(200, json={})),
        (httpx.Response(200, json={}), httpx.Response(200, json={})),
        (httpx.Response(200, text="not json"), httpx.Response(200, json={})),
    ],
    ids=["refused", "unreachable", "no token service", "no token", "bad token reply"],
)
def test_an_upload_fails_straight_away_when_the_queue_does_not_take_it(
    google, client, create_user, upload_document, session, caplog, token_reply, queue_reply
):
    google.token_reply, google.queue_reply = token_reply, queue_reply
    _, headers = create_user()

    with caplog.at_level(logging.WARNING):
        document = upload_document(headers)

    assert document["index_status"] == "failed"
    assert document["index_error"] == "Indexing couldn't start. Retry indexing."
    assert document["id"] in caplog.text

    google.token_reply = httpx.Response(200, json={"access_token": "t"})
    google.queue_reply = httpx.Response(200, json={})
    retried = client.post(f"/documents/{document['id']}/index/retry", headers=headers).json()
    assert (retried["index_status"], retried["index_error"]) == ("queued", None)


def test_a_document_already_being_indexed_is_not_failed_by_a_lost_answer(google, session, create_user, fake_storage):
    google.queue_reply = httpx.ReadTimeout("no answer")
    user_id, _ = create_user()
    document = store_document(session, user_id, fake_storage, index_status="processing")

    queue.send_document(session, document.id)

    session.refresh(document)
    assert document.index_status == "processing"


def test_settings_load_in_production_without_a_queue():
    loaded = Settings(
        _env_file=None,
        environment="production",
        embedding_provider="voyage",
        rerank_provider="voyage",
        indexing_queue=None,
    )

    assert loaded.indexing_queue is None


@pytest.mark.parametrize("missing", QUEUE_SETTINGS)
def test_api_refuses_to_start_in_production_with_a_queue_setting_missing(google, monkeypatch, test_settings, missing):
    monkeypatch.setattr(test_settings, "environment", "production")
    monkeypatch.setattr(test_settings, missing, None)

    with pytest.raises(RuntimeError, match=missing.upper()):
        check_indexing_queue()


def test_api_starts_in_production_with_a_queue(google, monkeypatch, test_settings):
    monkeypatch.setattr(test_settings, "environment", "production")

    check_indexing_queue()


def test_api_starts_in_development_without_a_queue(test_settings):
    check_indexing_queue()
