import json
from datetime import timedelta
from uuid import UUID, uuid4

import pytest
from botocore.exceptions import ClientError
from sqlalchemy import func, update
from sqlalchemy.exc import OperationalError

from app.core import queue
from app.core.ai.embeddings.base import EmbeddingError
from app.core.index_status import MAX_ATTEMPTS
from app.core.models import Document
from app.features.indexing import lambda_handler
from app.features.indexing.lambda_handler import DocumentBusy, handle_dead_letters, handle_index_jobs
from tests.courses import add_course
from tests.fakes import FakeEmbedder, fake_indexing_ai
from tests.pdfs import text_pdf

REPEATED_FAILURE = "Indexing failed repeatedly. Retry indexing."


class FailingEmbedder(FakeEmbedder):
    def embed_documents(self, texts: list[str]):
        raise EmbeddingError("Voyage is down.")


@pytest.fixture
def use_embedder(monkeypatch):
    def use(embedder: FakeEmbedder) -> None:
        monkeypatch.setattr(lambda_handler, "get_indexing_ai", lambda: fake_indexing_ai(embedder))

    use(FakeEmbedder())
    return use


@pytest.fixture
def stored_document(session, create_user, fake_storage):
    def add(
        content: bytes = text_pdf("Some text to index."),
        index_status: str = "queued",
        attempts: int = 0,
        updated_minutes_ago: int | None = None,
    ) -> Document:
        user_id, _ = create_user()
        storage_key = f"key-{uuid4()}"
        fake_storage[storage_key] = content
        document = Document(
            user_id=user_id,
            course_id=add_course(session, user_id),
            title="notes.pdf",
            display_name="notes.pdf",
            file_type="pdf",
            file_size=len(content),
            storage_key=storage_key,
            upload_status="available",
            index_status=index_status,
            index_attempts=attempts,
        )
        session.add(document)
        session.commit()
        if updated_minutes_ago is not None:
            moved_to = func.now() - timedelta(minutes=updated_minutes_ago)
            session.execute(update(Document).where(Document.id == document.id).values(index_updated_at=moved_to))
            session.commit()
        return document

    return add


def sqs_event(body: str, receipt: str = "handle-1") -> dict:
    return {"Records": [{"body": body, "receiptHandle": receipt}]}


def job_for(document_id: UUID) -> dict:
    return sqs_event(json.dumps({"document_id": str(document_id)}))


def reloaded(session, document: Document) -> Document:
    session.expire_all()
    return session.get(Document, document.id)


def test_queued_document_is_indexed(session, stored_document, use_embedder, fake_queue):
    document = stored_document()

    handle_index_jobs(job_for(document.id), None)

    assert reloaded(session, document).index_status == "ready"
    assert fake_queue.delays == []


def test_bad_file_is_failed_and_acked(session, stored_document, use_embedder, fake_queue):
    document = stored_document(content=b"   \n  ")

    handle_index_jobs(job_for(document.id), None)

    assert reloaded(session, document).index_status == "failed"
    assert fake_queue.delays == []


def test_transient_error_requeues_and_retries_soon(session, stored_document, use_embedder, fake_queue):
    use_embedder(FailingEmbedder())
    document = stored_document()

    with pytest.raises(EmbeddingError):
        handle_index_jobs(job_for(document.id), None)

    assert reloaded(session, document).index_status == "queued"
    assert fake_queue.delays == [("handle-1", 60)]


def test_transient_error_still_delays_when_the_database_is_down(stored_document, use_embedder, fake_queue, monkeypatch):
    def broken_requeue(db, document_id):
        raise OperationalError("update", {}, Exception("server closed the connection"))

    monkeypatch.setattr(lambda_handler, "requeue_document", broken_requeue)
    use_embedder(FailingEmbedder())
    document = stored_document()

    with pytest.raises(EmbeddingError):
        handle_index_jobs(job_for(document.id), None)

    assert fake_queue.delays == [("handle-1", 60)]


def test_transient_error_is_reraised_when_the_delay_fails(stored_document, use_embedder, fake_queue, monkeypatch):
    def broken_delay(receipt_handle, seconds):
        raise ClientError({"Error": {"Code": "AccessDenied"}}, "ChangeMessageVisibility")

    monkeypatch.setattr(queue, "delay_message", broken_delay)
    use_embedder(FailingEmbedder())
    document = stored_document()

    with pytest.raises(EmbeddingError):
        handle_index_jobs(job_for(document.id), None)


def test_busy_document_is_delayed_until_stale(stored_document, use_embedder, fake_queue):
    document = stored_document(index_status="processing", attempts=1, updated_minutes_ago=1)

    with pytest.raises(DocumentBusy):
        handle_index_jobs(job_for(document.id), None)

    receipt, seconds = fake_queue.delays[0]
    assert receipt == "handle-1"
    assert 230 <= seconds <= 240


def test_last_attempt_fails_the_document(session, stored_document, use_embedder, fake_queue):
    document = stored_document(attempts=MAX_ATTEMPTS)

    handle_index_jobs(job_for(document.id), None)

    refreshed = reloaded(session, document)
    assert refreshed.index_status == "failed"
    assert refreshed.index_error == REPEATED_FAILURE


def test_deleted_document_is_acked(session, use_embedder, fake_queue):
    handle_index_jobs(job_for(uuid4()), None)

    assert fake_queue.delays == []


@pytest.mark.parametrize("body", ["not json", "{}", '{"document_id": "nope"}', "[]"])
def test_bad_message_body_is_skipped(session, use_embedder, fake_queue, body):
    handle_index_jobs(sqs_event(body), None)
    handle_dead_letters(sqs_event(body), None)

    assert fake_queue.delays == []


def test_dead_letter_fails_a_stale_document(session, stored_document):
    document = stored_document(index_status="processing", updated_minutes_ago=6)

    handle_dead_letters(job_for(document.id), None)

    refreshed = reloaded(session, document)
    assert refreshed.index_status == "failed"
    assert refreshed.index_error == REPEATED_FAILURE


def test_dead_letter_leaves_a_fresh_processing_document_alone(session, stored_document):
    document = stored_document(index_status="processing", updated_minutes_ago=1)

    handle_dead_letters(job_for(document.id), None)

    assert reloaded(session, document).index_status == "processing"


def test_dead_letter_leaves_a_ready_document_alone(session, stored_document):
    document = stored_document(index_status="ready", updated_minutes_ago=60)

    handle_dead_letters(job_for(document.id), None)

    assert reloaded(session, document).index_status == "ready"
