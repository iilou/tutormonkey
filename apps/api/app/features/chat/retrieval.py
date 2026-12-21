import logging
from dataclasses import dataclass
from typing import Literal
from uuid import UUID

from langfuse import get_client, observe
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.ai.embeddings.base import Embedder, get_embedder
from app.core.ai.rerankers.base import Reranker, get_reranker
from app.core.tracing import record_fallback
from app.features.chat.keyword_search import keyword_search
from app.features.chat.rerank import rerank_passages
from app.features.chat.schemas import LibraryPassage
from app.features.chat.search import SEARCH_UNAVAILABLE_NOTICE, dense_search

Strategy = Literal["bm25", "dense", "hybrid", "dense_rerank", "hybrid_rerank"]
STRATEGIES: tuple[Strategy, ...] = ("bm25", "dense", "hybrid", "dense_rerank", "hybrid_rerank")

KEYWORD_CANDIDATES = 25
DENSE_CANDIDATES = 25
RRF_K = 60
FINAL_LIMIT = 5

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class RetrievalModels:
    embedder: Embedder
    reranker: Reranker


def get_retrieval_models() -> RetrievalModels:
    return RetrievalModels(embedder=get_embedder(), reranker=get_reranker())


@observe(name="retrieve", as_type="retriever", capture_input=False, capture_output=False)
def retrieve(
    db: Session,
    user_id: UUID,
    models: RetrievalModels,
    query: str,
    strategy: Strategy,
    limit: int = FINAL_LIMIT,
    document_ids: list[UUID] | None = None,
) -> tuple[list[LibraryPassage], str | None]:
    langfuse = get_client()
    step_input = {
        "query": query,
        "strategy": strategy,
        "limit": limit,
        "document_ids": describe_document_ids(document_ids),
    }
    langfuse.update_current_span(input=step_input)

    passages, notice = run_strategy(
        db,
        user_id,
        models,
        query,
        strategy,
        limit,
        document_ids,
    )

    step_output = {"passages": [passage.model_dump(mode="json") for passage in passages], "notice": notice}
    langfuse.update_current_span(output=step_output)
    return passages, notice


def run_strategy(
    db: Session,
    user_id: UUID,
    models: RetrievalModels,
    query: str,
    strategy: Strategy,
    limit: int,
    document_ids: list[UUID] | None,
) -> tuple[list[LibraryPassage], str | None]:
    if strategy == "bm25":
        return keyword_search(db, user_id, query, limit, document_ids), None
    if strategy == "dense":
        return dense_search(db, user_id, models.embedder, query, limit, document_ids)
    if strategy == "hybrid":
        candidates, notice = hybrid_candidates(db, user_id, models.embedder, query, limit, document_ids)
        return candidates[:limit], notice

    if strategy == "dense_rerank":
        dense_limit = max(DENSE_CANDIDATES, limit)
        candidates, notice = dense_search(db, user_id, models.embedder, query, dense_limit, document_ids)
    else:
        candidates, notice = hybrid_candidates(db, user_id, models.embedder, query, limit, document_ids)
    reranked = rerank_passages(db, user_id, models.reranker, query, candidates, limit)
    return reranked, notice


def describe_document_ids(document_ids: list[UUID] | None) -> list[str] | None:
    if document_ids is None:
        return None
    return [str(document_id) for document_id in document_ids]


def hybrid_candidates(
    db: Session,
    user_id: UUID,
    embedder: Embedder,
    query: str,
    limit: int,
    document_ids: list[UUID] | None,
) -> tuple[list[LibraryPassage], str | None]:
    keyword_limit = max(KEYWORD_CANDIDATES, limit)
    dense_limit = max(DENSE_CANDIDATES, limit)
    keyword_passages: list[LibraryPassage] = []
    dense_passages: list[LibraryPassage] = []
    notice = None

    try:
        keyword_passages = keyword_search(db, user_id, query, keyword_limit, document_ids)
    except SQLAlchemyError as error:
        notice = record_retriever_failure(db, "keyword", error)

    try:
        dense_passages, dense_notice = dense_search(db, user_id, embedder, query, dense_limit, document_ids)
        notice = dense_notice or notice
    except SQLAlchemyError as error:
        notice = record_retriever_failure(db, "dense", error)

    fused = fuse([keyword_passages, dense_passages], keyword_limit + dense_limit)
    if not fused:
        return fused, notice

    if notice:
        logger.warning("Hybrid search continued without one retriever: %s", notice)
    return fused, None


def record_retriever_failure(db: Session, retriever: str, error: SQLAlchemyError) -> str:
    db.rollback()
    logger.warning("%s search failed: %s", retriever, error.orig or error)
    record_fallback(f"{retriever}-search", str(error.orig or error))
    return SEARCH_UNAVAILABLE_NOTICE


def fuse(ranked_lists: list[list[LibraryPassage]], limit: int) -> list[LibraryPassage]:
    scores: dict[UUID, float] = {}
    passages: dict[UUID, LibraryPassage] = {}
    for ranked in ranked_lists:
        for rank, passage in enumerate(ranked, start=1):
            scores[passage.chunk_id] = scores.get(passage.chunk_id, 0.0) + 1 / (RRF_K + rank)
            passages.setdefault(passage.chunk_id, passage)

    ordered_ids = sorted(scores, key=lambda chunk_id: scores[chunk_id], reverse=True)
    return [passages[chunk_id].model_copy(update={"score": scores[chunk_id]}) for chunk_id in ordered_ids[:limit]]
