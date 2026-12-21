import logging
from uuid import UUID

from langfuse import get_client, observe
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.ai.embeddings.base import Embedder, EmbeddingError, embed_query, embedding_cost
from app.core.credits import CreditMessages, find_credit_refusal
from app.core.models import Chunk, Document
from app.core.tracing import record_fallback
from app.core.usage import record_usage
from app.features.chat.schemas import LibraryPassage

SEARCH_CREDIT_MESSAGES = CreditMessages(
    global_limit="Library search is paused for today. Answering from the reader context only.",
    out_of_credit="You're out of search credit, so only keyword search is used. It refills by $0.20 at midnight UTC.",
)
SEARCH_UNAVAILABLE_NOTICE = "Library search is unavailable right now. Answering from the reader context only."

logger = logging.getLogger(__name__)


def dense_search(
    db: Session,
    user_id: UUID,
    embedder: Embedder,
    query: str,
    limit: int,
    document_ids: list[UUID] | None = None,
) -> tuple[list[LibraryPassage], str | None]:
    is_paid = embedder.usd_per_million_tokens > 0
    refusal = find_credit_refusal(db, user_id, "embedding", is_paid, SEARCH_CREDIT_MESSAGES)
    if refusal:
        record_fallback("dense-search", refusal)
        return [], refusal

    try:
        embeddings = embed_query(embedder, query)
    except EmbeddingError as error:
        logger.warning("Query embedding failed: %s", error)
        record_fallback("dense-search", f"Query embedding failed: {error}")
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
    passages = find_closest_chunks(
        db,
        user_id,
        query_vector,
        embedder.model_name,
        limit,
        document_ids,
    )
    return passages, None


@observe(name="vector-search", as_type="retriever", capture_input=False, capture_output=False)
def find_closest_chunks(
    db: Session,
    user_id: UUID,
    query_vector: list[float],
    embedding_model: str,
    limit: int,
    document_ids: list[UUID] | None = None,
) -> list[LibraryPassage]:
    langfuse = get_client()
    langfuse.update_current_span(input={"embedding_model": embedding_model, "limit": limit})

    distance = Chunk.embedding.cosine_distance(query_vector).label("distance")
    query = (
        select(Chunk, Document.display_name, distance)
        .join(Document, Document.id == Chunk.document_id)
        .where(Document.user_id == user_id, Chunk.embedding_model == embedding_model)
        .order_by(distance, Chunk.id)
        .limit(limit)
    )
    if document_ids is not None:
        query = query.where(Chunk.document_id.in_(document_ids))

    passages = []
    for chunk, display_name, chunk_distance in db.execute(query):
        passage = LibraryPassage(
            chunk_id=chunk.id,
            score=1 - chunk_distance,
            document_id=chunk.document_id,
            display_name=display_name,
            location=chunk.location,
            text=chunk.text,
        )
        passages.append(passage)

    langfuse.update_current_span(output={"results": describe_results(passages)})
    return passages


def describe_results(passages: list[LibraryPassage]) -> list[dict]:
    fields = {"chunk_id", "display_name", "location", "score"}
    return [
        {"rank": rank, **passage.model_dump(mode="json", include=fields)}
        for rank, passage in enumerate(passages, start=1)
    ]
