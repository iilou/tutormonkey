from uuid import UUID

from langfuse import get_client, observe
from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from app.core import storage
from app.core.ai.embeddings.base import Embedder, embed_documents, embedding_cost
from app.core.credits import has_credit, is_global_limit_reached
from app.core.models import Chunk, Document
from app.core.usage import record_usage
from app.features.indexing.chunking import IndexingError, TextChunk, chunk_file

EMBEDDING_BATCH_SIZE = 128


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
    document.index_status = "ready"
    document.index_error = None
    db.commit()
    get_client().update_current_span(output={"chunks": len(chunks), "tokens": tokens})


@observe(name="read-file", capture_input=False, capture_output=False)
def read_document_file(document: Document) -> bytes:
    try:
        data = storage.read_file(document.storage_key, max_bytes=document.file_size)
    except storage.StorageError:
        raise IndexingError("The stored file couldn't be read. Retry indexing.") from None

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
