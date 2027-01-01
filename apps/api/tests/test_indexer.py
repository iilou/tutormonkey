from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app.core.index_status import MAX_ATTEMPTS
from app.features.indexing import deadline, processing, service
from app.features.indexing.ai import get_indexing_ai
from app.indexer import app
from tests.fakes import FailingEmbedder, FakeEmbedder, fake_indexing_ai
from tests.pdfs import text_pdf
from tests.stored_documents import store_document

REPEATED_FAILURE = "Indexing failed repeatedly. Retry indexing."
BAD_BODIES = [b"not json", b"{}", b'{"document_id": "nope"}', b'{"document_id": 1}', b"[]", b"\xff"]


@pytest.fixture
def use_embedder():
    def use(embedder: FakeEmbedder) -> None:
        app.dependency_overrides[get_indexing_ai] = lambda: fake_indexing_ai(embedder)

    use(FakeEmbedder())
    yield use
    app.dependency_overrides.clear()


@pytest.fixture
def call_indexer(session, use_embedder):
    client = TestClient(app)

    def call(document_id) -> int:
        return client.post("/index", json={"document_id": str(document_id)}).status_code

    return call


@pytest.fixture
def add_document(session, create_user, fake_storage):
    user_id, _ = create_user()

    def add(**changes):
        return store_document(session, user_id, fake_storage, **changes)

    return add


def test_a_queued_document_is_indexed(session, add_document, call_indexer):
    document = add_document()

    assert call_indexer(document.id) == 204

    session.refresh(document)
    assert document.index_status == "ready"
    assert document.index_attempts == 1


def test_a_repeated_call_does_nothing(session, add_document, call_indexer, use_embedder):
    document = add_document()
    call_indexer(document.id)
    use_embedder(FailingEmbedder())

    assert call_indexer(document.id) == 204

    session.refresh(document)
    assert document.index_status == "ready"
    assert document.index_attempts == 1


def test_a_busy_document_is_asked_for_again_later(session, add_document, call_indexer):
    document = add_document(index_status="processing", attempts=1, updated_seconds_ago=240)

    assert call_indexer(document.id) == 409

    session.refresh(document)
    assert document.index_status == "processing"
    assert document.index_attempts == 1


def test_an_abandoned_document_is_picked_up(session, add_document, call_indexer):
    document = add_document(index_status="processing", attempts=1, updated_seconds_ago=360)

    assert call_indexer(document.id) == 204

    session.refresh(document)
    assert document.index_status == "ready"


def test_an_unreadable_file_fails_without_another_call(session, add_document, call_indexer):
    document = add_document(content=text_pdf(""))

    assert call_indexer(document.id) == 204

    session.refresh(document)
    assert document.index_status == "failed"
    assert document.index_attempts == 1


def test_three_temporary_errors_fail_the_document(session, add_document, call_indexer, use_embedder):
    use_embedder(FailingEmbedder())
    document = add_document()

    assert call_indexer(document.id) == 503
    session.refresh(document)
    assert document.index_status == "queued"

    assert call_indexer(document.id) == 503
    assert call_indexer(document.id) == 204
    session.refresh(document)
    assert document.index_status == "failed"
    assert document.index_error == REPEATED_FAILURE


def test_a_document_that_crashed_every_attempt_is_not_started_again(session, add_document, call_indexer):
    document = add_document(index_status="processing", attempts=MAX_ATTEMPTS, updated_seconds_ago=360)

    assert call_indexer(document.id) == 204

    session.refresh(document)
    assert document.index_status == "failed"
    assert document.index_error == REPEATED_FAILURE


def test_a_deleted_document_is_dropped(call_indexer):
    assert call_indexer(uuid4()) == 204


@pytest.mark.parametrize("body", BAD_BODIES)
def test_a_bad_request_is_dropped(session, use_embedder, body):
    response = TestClient(app).post("/index", content=body, headers={"Content-Type": "application/json"})

    assert response.status_code == 204


def test_no_transaction_is_open_while_a_file_is_parsed(session, add_document, call_indexer, monkeypatch):
    held = []
    parse_file = service.parse_file

    def watch_parse(data, file_type):
        held.append(running[0].in_transaction())
        return parse_file(data, file_type)

    running = []
    index_document = service.index_document

    def watch_index(db, document, ai):
        running.append(db)
        index_document(db, document, ai)

    monkeypatch.setattr(service, "parse_file", watch_parse)
    monkeypatch.setattr(processing, "index_document", watch_index)

    call_indexer(add_document().id)

    assert held == [False]


def test_the_deadline_fails_the_document_and_stops_the_process(session, add_document, call_indexer, monkeypatch):
    exits = []
    monkeypatch.setattr(deadline.os, "_exit", exits.append)
    document = add_document(index_status="processing", attempts=1)

    deadline.stop_overdue_run(document.id)

    session.refresh(document)
    assert document.index_status == "failed"
    assert document.index_error == deadline.OVERDUE_MESSAGE
    assert exits == [1]
    assert call_indexer(document.id) == 204


def test_the_deadline_stops_the_process_when_the_database_is_down(monkeypatch):
    def broken_session():
        raise OSError("no route to the database")

    exits = []
    monkeypatch.setattr(deadline.os, "_exit", exits.append)
    monkeypatch.setattr(deadline, "open_session", broken_session)

    deadline.stop_overdue_run(uuid4())

    assert exits == [1]


def test_every_run_has_a_deadline_that_ends_with_it(session, add_document, call_indexer, monkeypatch):
    timers = []

    class RecordingTimer:
        def __init__(self, seconds, action, arguments) -> None:
            self.plan = (seconds, action, arguments)
            self.steps = []
            timers.append(self)

        def start(self) -> None:
            self.steps.append("start")

        def cancel(self) -> None:
            self.steps.append("cancel")

    monkeypatch.setattr(deadline, "Timer", RecordingTimer)
    document_id = add_document().id

    call_indexer(document_id)

    assert [timer.plan for timer in timers] == [(25 * 60, deadline.stop_overdue_run, [document_id])]
    assert timers[0].steps == ["start", "cancel"]
