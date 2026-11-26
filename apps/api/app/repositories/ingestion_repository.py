import json
from dataclasses import dataclass
from typing import Literal
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.schemas.document import DocumentIndexStatus
from app.schemas.ingestion import ExtractedChunk

RETRYABLE_ERRORS = frozenset({
    "storage_unavailable", "embedding_unavailable", "embedding_budget_exceeded", "worker_lease_expired",
})


@dataclass(frozen=True, slots=True)
class IngestionDelivery:
    job_id: UUID
    attempt: int


@dataclass(frozen=True, slots=True)
class IngestionWork:
    document_id: UUID
    index_id: UUID
    file_type: Literal["pdf", "text"]
    file_size: int
    storage_key: str


class IngestionRepository:
    def __init__(self, session: Session) -> None:
        self.session = session

    def statuses(self, user_id: UUID, document_ids: list[UUID]) -> dict[UUID, DocumentIndexStatus]:
        if not document_ids:
            return {}
        rows = self.session.execute(text("""
            select doc.id, doc.active_index_id is not null as active, latest.version,
                   coalesce(latest.status, 'pending') as status, latest.error_code
            from public.documents as doc
            left join lateral (
                select idx.version, job.status, job.error_code
                from public.document_indexes as idx
                join public.ingestion_jobs as job on job.index_id = idx.id
                where idx.document_id = doc.id
                order by idx.version desc limit 1
            ) as latest on true
            where doc.user_id = :owner and doc.upload_status = 'available'
              and doc.id = any(:ids)
        """), {"owner": user_id, "ids": document_ids})
        return {
            row.id: DocumentIndexStatus(
                status=row.status, active=row.active, version=row.version,
                error_code=row.error_code if row.status == "failed" else None,
                can_retry=row.status == "failed" and row.error_code in RETRYABLE_ERRORS,
            )
            for row in rows
        }

    def create_retry_job(self, document_id: UUID, version: int) -> None:
        self.session.execute(text("""
            with created_index as (
                insert into public.document_indexes (document_id, version)
                values (:document_id, :version)
                returning document_id, id
            )
            insert into public.ingestion_jobs (document_id, index_id)
            select document_id, id from created_index
        """), {"document_id": document_id, "version": version + 1})

    def create_initial_job(self, document_id: UUID) -> None:
        self.session.execute(text("""
            with created_index as (
                insert into public.document_indexes (document_id, version)
                values (:document_id, 1)
                on conflict (document_id, version) do nothing
                returning document_id, id
            )
            insert into public.ingestion_jobs (document_id, index_id)
            select document_id, id from created_index
        """), {"document_id": document_id})

    def backfill(self, *, limit: int) -> None:
        self.session.execute(text("""
            with missing as (
                select doc.id from public.documents as doc
                where doc.upload_status = 'available'
                  and not exists (
                      select 1 from public.document_indexes as idx where idx.document_id = doc.id
                  )
                order by doc.id limit :limit for update of doc skip locked
            ), created_indexes as (
                insert into public.document_indexes (document_id, version)
                select id, 1 from missing
                on conflict (document_id, version) do nothing
                returning document_id, id
            )
            insert into public.ingestion_jobs (document_id, index_id)
            select document_id, id from created_indexes
        """), {"limit": limit})

    def queue_model_replacements(self, model: str, *, limit: int) -> None:
        self.session.execute(text("""
            with outdated as (
                select doc.id, active.version + 1 as version
                from public.documents as doc
                join public.document_indexes as active on active.id = doc.active_index_id
                where doc.upload_status = 'available' and active.status = 'ready'
                  and active.embedding_model is distinct from :model
                  and not exists (
                      select 1 from public.document_indexes as newer
                      where newer.document_id = doc.id and newer.version > active.version
                  )
                order by doc.id limit :limit for update of doc skip locked
            ), created as (
                insert into public.document_indexes (document_id, version)
                select id, version from outdated on conflict (document_id, version) do nothing
                returning document_id, id
            )
            insert into public.ingestion_jobs (document_id, index_id)
            select document_id, id from created
        """), {"model": model, "limit": limit})

    def recover_expired(self, *, max_attempts: int, limit: int) -> None:
        self.session.execute(text("""
            with expired as (
                select id from public.ingestion_jobs
                where status = 'processing' and lease_expires_at <= now()
                order by lease_expires_at, id limit :limit for update skip locked
            ), recovered as (
                update public.ingestion_jobs as job
                set status = case when attempts >= :max_attempts then 'failed' else 'pending' end,
                    next_dispatch_at = now(), lease_expires_at = null,
                    completed_at = case when attempts >= :max_attempts then now() end,
                    error_code = 'worker_lease_expired'
                from expired where job.id = expired.id
                returning job.index_id, job.status
            )
            update public.document_indexes as idx set status = 'failed'
            from recovered where idx.id = recovered.index_id and recovered.status = 'failed'
        """), {"limit": limit, "max_attempts": max_attempts})

    def reserve_deliveries(self, *, limit: int, delay_seconds: int) -> list[IngestionDelivery]:
        rows = self.session.execute(text("""
            with due as (
                select job.id from public.ingestion_jobs as job
                join public.documents as doc on doc.id = job.document_id
                where job.status = 'pending' and job.next_dispatch_at <= now()
                  and doc.upload_status = 'available'
                order by job.next_dispatch_at, job.id limit :limit for update of job skip locked
            )
            update public.ingestion_jobs as job
            set next_dispatch_at = now() + make_interval(secs => :delay)
            from due where job.id = due.id
            returning job.id, job.attempts + 1
        """), {"limit": limit, "delay": delay_seconds})
        return [IngestionDelivery(job_id, attempt) for job_id, attempt in rows]

    def claim(self, delivery: IngestionDelivery, *, lease_seconds: int) -> IngestionWork | None:
        claimed = self.session.execute(text("""
            update public.ingestion_jobs as job
            set status = 'processing', attempts = :attempt, started_at = now(),
                lease_expires_at = now() + make_interval(secs => :lease), error_code = null
            from public.documents as doc
            where job.id = :job_id and job.attempts = :attempt - 1
              and job.status = 'pending' and doc.id = job.document_id
              and doc.upload_status = 'available'
            returning doc.id, job.index_id, doc.file_type, doc.file_size, doc.storage_key
        """), {"job_id": delivery.job_id, "attempt": delivery.attempt, "lease": lease_seconds}).one_or_none()
        return IngestionWork(*claimed) if claimed else None

    def lock_current_work(self, delivery: IngestionDelivery, work: IngestionWork) -> bool:
        document = self.session.scalar(text("""
            select id from public.documents
            where id = :document_id and upload_status = 'available' for update
        """), {"document_id": work.document_id})
        if document is None:
            return False
        return self.session.scalar(text("""
            select id from public.ingestion_jobs
            where id = :job_id and status = 'processing' and attempts = :attempt
              and lease_expires_at > clock_timestamp() for update
        """), {"job_id": delivery.job_id, "attempt": delivery.attempt}) is not None

    def is_latest_index(self, work: IngestionWork) -> bool:
        return self.session.scalar(text("""
            select id from public.document_indexes
            where document_id = :document_id order by version desc limit 1
        """), {"document_id": work.document_id}) == work.index_id

    def publish(
        self, delivery: IngestionDelivery, work: IngestionWork,
        chunks: list[ExtractedChunk], vectors: list[list[float]],
        *, model: str, config: dict[str, int],
    ) -> None:
        self.session.execute(text("""
            insert into public.document_chunks (index_id, chunk_index, content, embedding, source_location)
            values (:index_id, :ordinal, :content, cast(:embedding as extensions.vector), cast(:location as jsonb))
        """), [
            {"index_id": work.index_id, "ordinal": i, "content": chunk.content,
             "embedding": json.dumps(vector), "location": chunk.location.model_dump_json()}
            for i, (chunk, vector) in enumerate(zip(chunks, vectors, strict=True))
        ])
        self.session.execute(text("""
            update public.document_indexes set status = 'ready', embedding_model = :model,
                chunking_config = cast(:config as jsonb)
            where id = :index_id
        """), {"index_id": work.index_id, "model": model, "config": json.dumps(config)})
        self.session.execute(text("""
            update public.documents set active_index_id = :index_id where id = :document_id
        """), {"index_id": work.index_id, "document_id": work.document_id})
        self.finish(delivery, work, status="ready", error_code=None)

    def finish(
        self, delivery: IngestionDelivery, work: IngestionWork,
        *, status: Literal["pending", "ready", "failed"], error_code: str | None,
    ) -> None:
        self.session.execute(text("""
            update public.ingestion_jobs set status = :status, error_code = :error_code,
                lease_expires_at = null, next_dispatch_at = now() + interval '30 seconds',
                completed_at = case when :status <> 'pending' then now() end
            where id = :job_id
        """), {"job_id": delivery.job_id, "status": status, "error_code": error_code})
        if status == "failed":
            self.session.execute(text("""
                update public.document_indexes set status = 'failed' where id = :index_id
            """), {"index_id": work.index_id})
