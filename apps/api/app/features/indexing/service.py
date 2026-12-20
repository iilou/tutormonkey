from datetime import timedelta
from uuid import UUID

from langfuse import get_client, observe
from sqlalchemy import and_, delete, func, or_, select, update
from sqlalchemy.orm import Session

from app.core import storage
from app.core.ai.embeddings.base import Embedder, embed_documents, embedding_cost
from app.core.credits import has_credit, is_global_limit_reached
from app.core.models import Chunk, Document
from app.core.usage import record_usage
from app.features.indexing.chunking import IndexingError, TextChunk, chunk_file
from app.features.indexing.cover import save_cover
from app.features.indexing.sections import replace_sections

EMBEDDING_BATCH_SIZE = 128
STALE_AFTER = timedelta(minutes=5)
MAX_ATTEMPTS = 3
REPEATED_FAILURE_MESSAGE = "Indexing failed repeatedly. Retry indexing."
UNFINISHED_STATUSES = ("queued", "processing")


def claim_document(db: Session, document_id: UUID) -> Document | None:
    is_queued = Document.index_status == "queued"
    is_stale = and_(Document.index_status == "processing", is_older_than_stale())
    query = (
        update(Document)
        .where(Document.id == document_id, or_(is_queued, is_stale))
        .values(index_status="processing", index_attempts=Document.index_attempts + 1)
        .returning(Document)
        .execution_options(synchronize_session=False)
    )
    document = db.scalar(query)
    db.commit()
    return document


def seconds_until_stale(db: Session, document_id: UUID) -> int | None:
    time_left = Document.index_updated_at + STALE_AFTER - func.now()
    query = select(time_left).where(Document.id == document_id, Document.index_status == "processing")
    remaining = db.scalar(query)
    if remaining is None:
        return None
    return max(int(remaining.total_seconds()), 1)


def requeue_document(db: Session, document_id: UUID) -> None:
    db.rollback()
    query = (
        update(Document)
        .where(Document.id == document_id, Document.index_status == "processing")
        .values(index_status="queued")
    )
    db.execute(query)
    db.commit()


def mark_failed_if_stale(db: Session, document_id: UUID, message: str) -> None:
    query = (
        update(Document)
        .where(
            Document.id == document_id,
            Document.index_status.in_(UNFINISHED_STATUSES),
            is_older_than_stale(),
        )
        .values(index_status="failed", index_error=message)
    )
    db.execute(query)
    db.commit()


def is_older_than_stale():
    return Document.index_updated_at < func.now() - STALE_AFTER


def claim_next_document(db: Session) -> Document | None:
    query = (
        select(Document)
        .where(Document.index_status == "queued")
        .order_by(Document.created_at)
        .limit(1)
        .with_for_update(skip_locked=True)
    )
    document = db.scalar(query)
    if document is None:
        return None

    document.index_status = "processing"
    db.commit()
    return document


def index_document(db: Session, document: Document, embedder: Embedder) -> None:
    data = read_document_file(document)
    chunks = chunk_document(data, document.file_type)

    is_paid = embedder.usd_per_million_tokens > 0
    if is_paid and is_global_limit_reached(db):
        raise IndexingError("TutorMonkey reached today's indexing limit. Retry after midnight UTC.")
    if is_paid and not has_credit(db, document.user_id, "embedding"):
        raise IndexingError("You're out of indexing credit. It refills by $0.20 at midnight UTC.")

    vectors = []
    tokens = 0
    for batch_start in range(0, len(chunks), EMBEDDING_BATCH_SIZE):
        batch = chunks[batch_start : batch_start + EMBEDDING_BATCH_SIZE]
        result = embed_documents(embedder, [chunk.text for chunk in batch])
        vectors.extend(result.vectors)
        tokens += result.tokens

    db.execute(delete(Chunk).where(Chunk.document_id == document.id))
    for chunk_index, (chunk, vector) in enumerate(zip(chunks, vectors, strict=True)):
        db.add(
            Chunk(
                document_id=document.id,
                chunk_index=chunk_index,
                text=chunk.text,
                embedding=vector,
                embedding_model=embedder.model_name,
                location=chunk.location,
            )
        )

    record_usage(
        db,
        user_id=document.user_id,
        kind="embedding",
        model=embedder.model_name,
        input_tokens=tokens,
        output_tokens=0,
        cost=embedding_cost(embedder, tokens),
    )
    span_output = {"chunks": len(chunks), "tokens": tokens}
    if document.file_type == "pdf":
        span_output["sections"] = replace_sections(db, document, data)
        span_output["toc_status"] = document.toc_status
    cover_key = save_cover(document, data)
    if cover_key is not None:
        document.cover_key = cover_key
    document.index_status = "ready"
    document.index_error = None
    db.commit()
    get_client().update_current_span(output=span_output)


@observe(name="read-file", capture_input=False, capture_output=False)
def read_document_file(document: Document) -> bytes:
    try:
        data = storage.read_file(document.storage_key, max_bytes=document.file_size)
    except storage.FileMissing:
        raise IndexingError("The stored file is missing. Upload the file again.") from None

    get_client().update_current_span(output={"bytes": len(data)})
    return data


@observe(name="chunk-file", capture_input=False, capture_output=False)
def chunk_document(data: bytes, file_type: str) -> list[TextChunk]:
    chunks = chunk_file(data, file_type)
    get_client().update_current_span(output={"chunks": len(chunks)})
    return chunks


def mark_failed(db: Session, document_id: UUID, message: str) -> None:
    db.rollback()
    document = db.get(Document, document_id)
    if document is None:
        return

    document.index_status = "failed"
    document.index_error = message
    db.commit()


def requeue_interrupted_documents(db: Session) -> None:
    db.execute(update(Document).where(Document.index_status == "processing").values(index_status="queued"))
    db.commit()
