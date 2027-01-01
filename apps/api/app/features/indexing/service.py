from uuid import UUID

from langfuse import get_client, observe
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core import storage
from app.core.ai.embeddings.base import Embedder, embed_documents, embedding_cost
from app.core.credits import CreditMessages, find_credit_refusal
from app.core.file_types import FileType
from app.core.index_status import READY
from app.core.models import Chunk, Document
from app.core.usage import record_usage
from app.features.indexing.ai import IndexingAi
from app.features.indexing.chunking import TextChunk, chunk_pages, parse_file
from app.features.indexing.cover import save_cover
from app.features.indexing.descriptions import describe_figures
from app.features.indexing.errors import IndexingError
from app.features.indexing.parsers.pages import Page
from app.features.indexing.sections import SECTION_BUILDERS

EMBEDDING_BATCH_SIZE = 128
INDEXING_CREDIT_MESSAGES = CreditMessages(
    global_limit="TutorMonkey reached today's indexing limit. Retry after midnight UTC.",
    out_of_credit="You're out of indexing credit. It refills by $0.20 at midnight UTC.",
)


def index_document(db: Session, document: Document, ai: IndexingAi) -> None:
    document_id, user_id, file_type = document.id, document.user_id, document.file_type
    embedder = ai.embedder
    data = read_document_file(document)
    db.commit()
    pages = parse_document(data, file_type)

    is_paid = embedder.usd_per_million_tokens > 0
    refusal = find_credit_refusal(db, user_id, "embedding", is_paid, INDEXING_CREDIT_MESSAGES)
    if refusal:
        raise IndexingError(refusal)

    chunks = chunk_pages(describe_figures(db, user_id, pages, ai), file_type)
    vectors, tokens = embed_chunks(db, user_id, chunks, embedder)
    keep_document(db, document_id)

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
                figure_number=chunk.figure_number,
            )
        )

    span_output = {"chunks": len(chunks), "tokens": tokens}
    build_sections = SECTION_BUILDERS[document.file_type]
    if build_sections is not None:
        span_output["sections"] = build_sections(db, document, data)
        span_output["toc_status"] = document.toc_status
    cover_key = save_cover(document, data)
    if cover_key is not None:
        document.cover_key = cover_key
    document.index_status = READY
    document.index_error = None
    db.commit()
    get_client().update_current_span(output=span_output)


def embed_chunks(
    db: Session, user_id: UUID, chunks: list[TextChunk], embedder: Embedder
) -> tuple[list[list[float]], int]:
    vectors = []
    tokens = 0
    for batch_start in range(0, len(chunks), EMBEDDING_BATCH_SIZE):
        batch = chunks[batch_start : batch_start + EMBEDDING_BATCH_SIZE]
        result = embed_documents(embedder, [chunk.text for chunk in batch])
        record_usage(
            db,
            user_id=user_id,
            kind="embedding",
            model=embedder.model_name,
            input_tokens=result.tokens,
            output_tokens=0,
            cost=embedding_cost(embedder, result.tokens),
        )
        db.commit()
        vectors.extend(result.vectors)
        tokens += result.tokens
    return vectors, tokens


def keep_document(db: Session, document_id: UUID) -> None:
    query = select(Document.id).where(Document.id == document_id)
    if db.scalar(query.with_for_update(read=True, key_share=True)) is None:
        raise IndexingError("The document was deleted while it was being indexed.")


@observe(name="read-file", capture_input=False, capture_output=False)
def read_document_file(document: Document) -> bytes:
    try:
        data = storage.read_file(document.storage_key, max_bytes=document.file_size)
    except storage.FileMissing:
        raise IndexingError("The stored file is missing. Upload the file again.") from None

    get_client().update_current_span(output={"bytes": len(data)})
    return data


@observe(name="parse-file", capture_input=False, capture_output=False)
def parse_document(data: bytes, file_type: FileType) -> list[Page]:
    pages = parse_file(data, file_type)
    get_client().update_current_span(output={"pages": len(pages)})
    return pages
