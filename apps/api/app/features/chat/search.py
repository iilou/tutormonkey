from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.ai.embeddings import EmbeddingError, embedding_cost, get_embedder
from app.core.config import settings
from app.core.models import Chunk, Document
from app.core.usage import record_usage, spent_today
from app.features.chat.schemas import LibraryPassage

SEARCH_LIMIT = 6

SEARCH_PAUSED_NOTICE = "Library search is paused for today. Answering from the reader context only."
SEARCH_UNAVAILABLE_NOTICE = "Library search is unavailable right now. Answering from the reader context only."


def search_library(db: Session, user_id: UUID, question: str) -> tuple[list[LibraryPassage], str | None]:
    if not settings.library_search_enabled:
        return [], None

    embedder = get_embedder()
    is_paid = embedder.usd_per_million_tokens > 0
    if is_paid and spent_today(db, "embedding") >= settings.embedding_daily_limit_usd:
        return [], SEARCH_PAUSED_NOTICE

    try:
        embeddings = embedder.embed_query(question)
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

    question_vector = embeddings.vectors[0]
    passages = find_closest_chunks(db, user_id, question_vector, embedder.model_name)
    return passages, None


def find_closest_chunks(
    db: Session,
    user_id: UUID,
    question_vector: list[float],
    embedding_model: str,
) -> list[LibraryPassage]:
    distance = Chunk.embedding.cosine_distance(question_vector)
    query = (
        select(Chunk, Document.title)
        .join(Document, Document.id == Chunk.document_id)
        .where(Document.user_id == user_id, Chunk.embedding_model == embedding_model)
        .order_by(distance)
        .limit(SEARCH_LIMIT)
    )

    passages = []
    for chunk, title in db.execute(query):
        passage = LibraryPassage(
            document_id=chunk.document_id,
            title=title,
            location=chunk.location,
            text=chunk.text,
        )
        passages.append(passage)
    return passages
