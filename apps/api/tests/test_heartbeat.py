from threading import Event

import pytest

from app.features.indexing import heartbeat
from app.features.indexing.attempts import attempt_document
from app.features.indexing.claims import claim_document
from tests.fakes import FakeEmbedder, fake_indexing_ai
from tests.stored_documents import store_document


class StopAfter:
    def __init__(self, beats: int) -> None:
        self.beats = beats
        self.waits: list[float] = []

    def wait(self, seconds: float) -> bool:
        self.waits.append(seconds)
        return len(self.waits) > self.beats


@pytest.fixture
def long_run(session, create_user, fake_storage):
    user_id, _ = create_user()
    return store_document(
        session, user_id, fake_storage, index_status="processing", attempts=1, updated_seconds_ago=360
    )


def test_the_timestamp_moves_every_minute_so_the_document_is_not_started_twice(session, long_run):
    stop = StopAfter(beats=1)

    heartbeat.refresh_until_stopped(long_run.id, stop)

    assert stop.waits == [60, 60]
    assert claim_document(session, long_run.id) is None


def test_a_finished_document_keeps_its_timestamp(session, create_user, fake_storage):
    user_id, _ = create_user()
    document = store_document(session, user_id, fake_storage, index_status="ready", updated_seconds_ago=360)
    before = document.index_updated_at

    heartbeat.refresh_until_stopped(document.id, StopAfter(beats=1))

    session.refresh(document)
    assert document.index_updated_at == before


def test_a_failed_refresh_does_not_end_the_heartbeat(session, long_run, monkeypatch):
    refresh_claim = heartbeat.refresh_claim
    calls = []

    def fail_once(db, document_id):
        calls.append(document_id)
        if len(calls) == 1:
            raise OSError("connection lost")
        refresh_claim(db, document_id)

    monkeypatch.setattr(heartbeat, "refresh_claim", fail_once)

    heartbeat.refresh_until_stopped(long_run.id, StopAfter(beats=2))

    assert claim_document(session, long_run.id) is None


def test_the_heartbeat_runs_while_a_document_is_indexed(session, create_user, fake_storage, monkeypatch):
    beat = Event()
    stops = []

    def record_beat(document_id, stop):
        stops.append(stop)
        beat.set()

    class WaitingEmbedder(FakeEmbedder):
        def embed_documents(self, texts):
            assert beat.wait(10)
            assert not stops[0].is_set()
            return super().embed_documents(texts)

    monkeypatch.setattr(heartbeat, "refresh_until_stopped", record_beat)
    user_id, _ = create_user()
    document = store_document(session, user_id, fake_storage)

    assert attempt_document(session, claim_document(session, document.id), fake_indexing_ai(WaitingEmbedder())) is True

    session.refresh(document)
    assert document.index_status == "ready"
    assert stops[0].is_set()
