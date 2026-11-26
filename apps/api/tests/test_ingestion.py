from os import environ
from uuid import uuid4

import pytest
from redis import Redis
from redis.exceptions import ConnectionError
from rq import Queue
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import sessionmaker

from app.integrations.ingestion_queue import IngestionQueue
from app.integrations.ollama_embeddings import EMBEDDING_DIMENSIONS, EmbeddingUnavailable
from app.repositories.ingestion_repository import IngestionDelivery, IngestionRepository
from app.services.ingestion_dispatch import MAX_ATTEMPTS, reconcile_ingestion
from app.services.ingestion_worker import index_document
from app.workers import ingestion


@pytest.fixture
def indexed_upload(database):
    owner = uuid4()
    database.execute(text("insert into auth.users values (:owner)"), {"owner": owner})
    documents = database.scalars(text("""
        insert into public.documents (user_id, title, file_type, file_size, storage_key, upload_status)
        values (:owner, 'Notes', 'text', 5, 'notes', 'available'),
               (:owner, 'Other', 'text', 5, 'other', 'available')
        returning id
    """), {"owner": owner}).all()
    sessions = sessionmaker(bind=database, join_transaction_mode="create_savepoint")
    with sessions.begin() as session:
        IngestionRepository(session).create_initial_job(documents[0])
    return sessions, documents


def claim_ingestion(sessions, delivery):
    with sessions.begin() as session:
        return IngestionRepository(session).claim(delivery, lease_seconds=150)


def test_recovery_preserves_pending_work_and_bounds_worker_attempts(database, indexed_upload):
    sessions, _ = indexed_upload
    deliveries = []

    class Recorder:
        def dispatch(self, delivery):
            deliveries.append(delivery)
            if len(deliveries) == 1:
                raise ConnectionError("Redis unavailable")

    queue = Recorder()
    with pytest.raises(ConnectionError):
        reconcile_ingestion(sessions, queue)
    reconcile_ingestion(sessions, queue)
    assert len(deliveries) == 1
    database.execute(text("update public.ingestion_jobs set next_dispatch_at = now()"))
    reconcile_ingestion(sessions, queue)
    assert deliveries[0] == deliveries[1]
    for attempt in range(1, MAX_ATTEMPTS + 1):
        delivery = deliveries[-1]
        assert delivery.attempt == attempt
        assert claim_ingestion(sessions, delivery)
        assert not claim_ingestion(sessions, delivery)
        database.execute(text("update public.ingestion_jobs set lease_expires_at = now()"))
        reconcile_ingestion(sessions, queue)
        assert not claim_ingestion(sessions, delivery)
    assert [delivery.attempt for delivery in deliveries] == [1, *range(1, MAX_ATTEMPTS + 1)]
    assert database.execute(text("""
        select job.status, idx.status, job.attempts, job.error_code
        from public.ingestion_jobs as job join public.document_indexes as idx on idx.id = job.index_id
    """)).one() == ("failed", "failed", MAX_ATTEMPTS, "worker_lease_expired")


def test_indexes_and_jobs_require_matching_documents_and_cascade(database, indexed_upload):
    sessions, (document, other) = indexed_upload
    index_id = database.scalar(text("select id from public.document_indexes"))
    params = {
        "document": document, "other": other, "index": index_id,
        "location": '{"kind":"text","start":0,"end":5}',
    }
    with pytest.raises(IntegrityError), database.begin_nested():
        database.execute(text("""
            update public.documents set active_index_id = :index where id = :other
        """), params)
    with pytest.raises(IntegrityError), database.begin_nested():
        database.execute(text("delete from public.ingestion_jobs"))
        database.execute(text("""
            insert into public.ingestion_jobs (document_id, index_id) values (:other, :index)
        """), params)
    database.execute(text("""
        insert into public.document_chunks (index_id, chunk_index, content, embedding, source_location)
        values (:index, 0, 'Notes', '[0.1,0.2]', cast(:location as jsonb))
    """), params)
    database.execute(text("""
        update public.documents set active_index_id = :index, upload_status = 'deleting' where id = :document
    """), params)
    job_id = database.scalar(text("select id from public.ingestion_jobs"))
    assert not claim_ingestion(sessions, IngestionDelivery(job_id, 1))
    database.execute(text("delete from public.documents where id = :document"), params)
    assert database.execute(text("""
        select (select count(*) from public.document_indexes),
               (select count(*) from public.document_chunks),
               (select count(*) from public.ingestion_jobs)
    """)).one() == (0, 0, 0)


def test_rq_dispatch_deduplicates_and_uses_json():
    url = environ.get("TEST_INGESTION_REDIS_URL")
    if not url:
        pytest.skip("Set TEST_INGESTION_REDIS_URL to a disposable Redis instance")
    with Redis.from_url(url) as redis:
        queue = IngestionQueue(redis)
        queue.queue = Queue(f"test-ingestion-{uuid4()}", connection=redis, serializer="json")
        delivery = IngestionDelivery(uuid4(), 1)
        queue.dispatch(delivery)
        queue.dispatch(delivery)
        assert queue.queue.count == 1
        job, _ = Queue.dequeue_any([queue.queue], None, connection=redis, serializer="json")
        try:
            assert job.id == f"ingestion-{delivery.job_id}-1"
            assert job.func_name == "app.workers.ingestion.run"
            assert job.args == [str(delivery.job_id), 1]
        finally:
            queue.queue.empty()
            job.delete()


class FixtureStorage:
    def read_upload(self, key, size):
        assert (key, size) == ("notes", 5)
        return b"Notes"


class FixtureEmbeddings:
    def identity(self):
        return "test-model@fixture"

    def embed(self, inputs):
        return [[1.0, *([0.0] * (EMBEDDING_DIMENSIONS - 1))] for _ in inputs]


def test_worker_publishes_once_and_backfills(database, indexed_upload):
    sessions, (document, other) = indexed_upload
    job_id = database.scalar(text("select id from public.ingestion_jobs"))
    delivery = IngestionDelivery(job_id, 1)
    index_document(sessions, delivery, FixtureStorage(), FixtureEmbeddings(), max_file_bytes=5)
    index_document(sessions, delivery, FixtureStorage(), FixtureEmbeddings(), max_file_bytes=5)
    result = database.execute(text("""
        select doc.active_index_id, job.index_id, job.status, idx.status, idx.embedding_model,
               chunk.content, chunk.source_location, extensions.vector_dims(chunk.embedding)
        from public.documents as doc
        join public.ingestion_jobs as job on job.document_id = doc.id
        join public.document_indexes as idx on idx.id = job.index_id
        join public.document_chunks as chunk on chunk.index_id = idx.id
        where doc.id = :document
    """), {"document": document}).one()
    assert result[0] == result[1]
    assert result[2:4] == ("ready", "ready")
    assert result[4] == "test-model@fixture"
    assert result[5:] == ("Notes", {"kind": "text", "start": 0, "end": 5}, EMBEDDING_DIMENSIONS)

    class Recorder:
        def dispatch(self, delivery):
            deliveries.append(delivery)

    deliveries = []
    reconcile_ingestion(sessions, Recorder(), backfill=True)
    reconcile_ingestion(sessions, Recorder(), backfill=True)
    assert len(deliveries) == 1
    assert database.scalar(text("""
        select document_id from public.ingestion_jobs where id = :job
    """), {"job": deliveries[0].job_id}) == other


def test_queued_worker_publishes_real_local_embeddings(concurrency_database, monkeypatch):
    redis_url = environ.get("TEST_INGESTION_REDIS_URL")
    if not redis_url or not environ.get("TEST_LOCAL_EMBEDDINGS"):
        pytest.skip("Set TEST_INGESTION_REDIS_URL and TEST_LOCAL_EMBEDDINGS for the local worker test")
    engine = concurrency_database
    sessions = sessionmaker(bind=engine)
    owner = uuid4()
    with sessions.begin() as session:
        session.execute(text("insert into auth.users values (:owner)"), {"owner": owner})
        document = session.scalar(text("""
            insert into public.documents (user_id, title, file_type, file_size, storage_key, upload_status)
            values (:owner, 'Notes', 'text', 5, 'notes', 'available') returning id
        """), {"owner": owner})
        IngestionRepository(session).create_initial_job(document)

    monkeypatch.setenv("TUTORMONKEY_ENV", "development")
    monkeypatch.setenv("DATABASE_URL", engine.url.render_as_string(hide_password=False))
    monkeypatch.setattr(ingestion, "configured_r2_storage", lambda settings: FixtureStorage())
    with Redis.from_url(redis_url) as redis:
        queue = IngestionQueue(redis)
        queue.queue = Queue(f"test-ingestion-{uuid4()}", connection=redis, serializer="json")
        reconcile_ingestion(sessions, queue)
        result = Queue.dequeue_any([queue.queue], None, connection=redis, serializer="json")
        assert result is not None
        job, _ = result
        try:
            job.perform()
        finally:
            job.delete()

    with sessions() as session:
        model, content, dimensions = session.execute(text("""
            select idx.embedding_model, chunk.content, extensions.vector_dims(chunk.embedding)
            from public.documents as doc
            join public.document_indexes as idx on idx.id = doc.active_index_id
            join public.document_chunks as chunk on chunk.index_id = idx.id
            where doc.id = :document
        """), {"document": document}).one()
        assert model.startswith("qwen3-embedding:0.6b@")
        assert (content, dimensions) == ("Notes", EMBEDDING_DIMENSIONS)


@pytest.mark.parametrize("change", ["success", "delete", "supersede", "lease"])
def test_replacement_keeps_active_index_until_guarded_publication(database, indexed_upload, change):
    sessions, (document, _) = indexed_upload
    params = {"document": document}
    initial_job = database.scalar(text("select id from public.ingestion_jobs"))
    index_document(
        sessions, IngestionDelivery(initial_job, 1), FixtureStorage(), FixtureEmbeddings(), max_file_bytes=5,
    )
    active = database.scalar(text("select active_index_id from public.documents where id = :document"), params)
    job_id, replacement = database.execute(text("""
        with replacement as (
            insert into public.document_indexes (document_id, version) values (:document, 2) returning id
        )
        insert into public.ingestion_jobs (document_id, index_id)
        select :document, id from replacement returning id, index_id
    """), params).one()

    class ReplacingEmbeddings(FixtureEmbeddings):
        def embed(self, inputs):
            assert database.scalar(text("""
                select active_index_id from public.documents where id = :document
            """), params) == active
            if change == "delete":
                database.execute(text("delete from public.documents where id = :document"), params)
            elif change == "supersede":
                database.execute(text("""
                    insert into public.document_indexes (document_id, version) values (:document, 3)
                """), params)
            elif change == "lease":
                database.execute(text("""
                    update public.ingestion_jobs set lease_expires_at = now() where id = :job
                """), {"job": job_id})
            return super().embed(inputs)

    index_document(sessions, IngestionDelivery(job_id, 1), FixtureStorage(), ReplacingEmbeddings(), max_file_bytes=5)
    assert database.scalar(text("""
        select active_index_id from public.documents where id = :document
    """), params) == {"delete": None, "success": replacement}.get(change, active)
    assert database.scalar(text("select count(*) from public.document_chunks")) == {
        "delete": 0, "success": 2,
    }.get(change, 1)


def test_embedding_failure_retries_without_publishing(database, indexed_upload):
    sessions, _ = indexed_upload
    job_id = database.scalar(text("select id from public.ingestion_jobs"))

    class UnavailableEmbeddings(FixtureEmbeddings):
        def embed(self, inputs):
            raise EmbeddingUnavailable()

    for attempt in range(1, MAX_ATTEMPTS + 1):
        index_document(
            sessions, IngestionDelivery(job_id, attempt), FixtureStorage(),
            UnavailableEmbeddings(), max_file_bytes=5,
        )
        assert database.execute(text("""
            select status, error_code from public.ingestion_jobs
        """)).one() == ("pending" if attempt < MAX_ATTEMPTS else "failed", "embedding_unavailable")
    assert database.scalar(text("select count(*) from public.document_chunks")) == 0
