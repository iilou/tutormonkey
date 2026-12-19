import pytest
from sqlalchemy.exc import OperationalError

from app.features.indexing import worker


class StopWorker(Exception):
    pass


def test_worker_keeps_running_after_losing_the_database(monkeypatch):
    attempts = []

    def index_next_document(embedder):
        attempts.append(embedder)
        if len(attempts) == 1:
            raise OperationalError("select 1", {}, Exception("server closed the connection"))
        raise StopWorker

    monkeypatch.setattr(worker, "listen_for_shutdown", lambda: None)
    monkeypatch.setattr(worker.tracing, "start_tracing", lambda: None)
    embedder = FakeEmbedder()
    monkeypatch.setattr(worker, "get_embedder", lambda: embedder)
    monkeypatch.setattr(worker, "requeue_interrupted_documents", lambda db: None)
    monkeypatch.setattr(worker, "open_session", FakeSession)
    monkeypatch.setattr(worker, "index_next_document", index_next_document)
    monkeypatch.setattr(worker.time, "sleep", lambda seconds: None)

    with pytest.raises(StopWorker):
        worker.run_worker()

    assert attempts == [embedder, embedder]


class FakeEmbedder:
    model_name = "fake-embedder"


class FakeSession:
    def __enter__(self):
        return self

    def __exit__(self, *exc_info):
        return False
