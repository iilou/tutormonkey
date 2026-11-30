from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.ai.embeddings import EmbeddingError, embedding_cost, get_embedder
from app.core.config import settings
from app.core.models import Chunk, Document
from app.core.usage import record_usage, spent_today
from app.features.chat.query_log import QueryTrace, traced
from app.features.chat.schemas import LibraryPassage

SEARCH_LIMIT = 6

SEARCH_PAUSED_NOTICE = "Library search is paused for today. Answering from the reader context only."
SEARCH_UNAVAILABLE_NOTICE = "Library search is unavailable right now. Answering from the reader context only."


def search_library(
    trace: QueryTrace,
    db: Session,
    user_id: UUID,
    query: str,
) -> tuple[list[LibraryPassage], str | None]:
    if not settings.library_search_enabled:
        return [], None

    embedder = get_embedder()
    is_paid = embedder.usd_per_million_tokens > 0
    if is_paid and spent_today(db, "embedding") >= settings.embedding_daily_limit_usd:
        return [], SEARCH_PAUSED_NOTICE

    try:
        with trace.stage("embed") as details:
            details["embedding_model"] = embedder.model_name
            embeddings = embedder.embed_query(query)
            details["tokens"] = embeddings.tokens
    except EmbeddingError:
        return [], SEARCH_UNAVAILABLE_NOTICE

    record_usage(
        db,
        user_id=user_id,
        kind="embedding",
        model=embedder.model_name,
        input_tokens=embeddings.tokens,
        output_tokens=0,
        cost=embedding_cost(embedder, embeddings.tokens),
    )
    db.commit()

    query_vector = embeddings.vectors[0]
    passages = find_closest_chunks(trace, db, user_id, query_vector, embedder.model_name)
    return passages, None


@traced("dense")
def find_closest_chunks(
    trace: QueryTrace,
    db: Session,
    user_id: UUID,
    query_vector: list[float],
    embedding_model: str,
) -> list[LibraryPassage]:
    distance = Chunk.embedding.cosine_distance(query_vector).label("distance")
    query = (
        select(Chunk, Document.title, distance)
        .join(Document, Document.id == Chunk.document_id)
        .where(Document.user_id == user_id, Chunk.embedding_model == embedding_model)
        .order_by(distance)
        .limit(SEARCH_LIMIT)
    )

    passages = []
    for chunk, title, chunk_distance in db.execute(query):
        passage = LibraryPassage(
            chunk_id=chunk.id,
            score=1 - chunk_distance,
            document_id=chunk.document_id,
            title=title,
            location=chunk.location,
            text=chunk.text,
        )
        passages.append(passage)
    return passages
