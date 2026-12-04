from typing import Literal
from uuid import UUID

from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.features.chat.keyword_search import keyword_search
from app.features.chat.query_log import QueryTrace, traced
from app.features.chat.rerank import rerank_passages
from app.features.chat.schemas import LibraryPassage
from app.features.chat.search import SEARCH_UNAVAILABLE_NOTICE, dense_search

Strategy = Literal["bm25", "dense", "hybrid", "dense_rerank", "hybrid_rerank"]
STRATEGIES: tuple[Strategy, ...] = ("bm25", "dense", "hybrid", "dense_rerank", "hybrid_rerank")

KEYWORD_CANDIDATES = 30
DENSE_CANDIDATES = 30
RRF_K = 60
RERANK_CANDIDATES = 20
FINAL_LIMIT = 6


def retrieve(
    trace: QueryTrace,
    db: Session,
    user_id: UUID,
    query: str,
    strategy: Strategy,
    limit: int = FINAL_LIMIT,
) -> tuple[list[LibraryPassage], str | None]:
    if strategy == "bm25":
        return keyword_search(trace, db, user_id, query, limit), None
    if strategy == "dense":
        return dense_search(trace, db, user_id, query, limit)
    if strategy == "hybrid":
        return hybrid_search(trace, db, user_id, query, limit)

    candidate_limit = max(RERANK_CANDIDATES, limit)
    if strategy == "dense_rerank":
        candidates, notice = dense_search(trace, db, user_id, query, candidate_limit)
    else:
        candidates, notice = hybrid_search(trace, db, user_id, query, candidate_limit)
    return rerank_passages(trace, db, user_id, query, candidates, limit), notice


def hybrid_search(
    trace: QueryTrace,
    db: Session,
    user_id: UUID,
    query: str,
    limit: int,
) -> tuple[list[LibraryPassage], str | None]:
    keyword_limit = max(KEYWORD_CANDIDATES, limit)
    dense_limit = max(DENSE_CANDIDATES, limit)
    keyword_passages: list[LibraryPassage] = []
    dense_passages: list[LibraryPassage] = []
    notice = None

    try:
        keyword_passages = keyword_search(trace, db, user_id, query, keyword_limit)
    except SQLAlchemyError as error:
        notice = record_retriever_failure(trace, db, "keyword", error)

    try:
        dense_passages, dense_notice = dense_search(trace, db, user_id, query, dense_limit)
        notice = dense_notice or notice
    except SQLAlchemyError as error:
        notice = record_retriever_failure(trace, db, "dense", error)

    fused = fuse(trace, [keyword_passages, dense_passages], limit)
    if not fused:
        return fused, notice

    if notice:
        trace.errors.append(notice)
    return fused, None


def record_retriever_failure(trace: QueryTrace, db: Session, retriever: str, error: SQLAlchemyError) -> str:
    db.rollback()
    trace.errors.append(f"{retriever} search failed: {error.orig or error}")
    return SEARCH_UNAVAILABLE_NOTICE


@traced("fusion")
def fuse(trace: QueryTrace, ranked_lists: list[list[LibraryPassage]], limit: int) -> list[LibraryPassage]:
    scores: dict[UUID, float] = {}
    passages: dict[UUID, LibraryPassage] = {}
    for ranked in ranked_lists:
        for rank, passage in enumerate(ranked, start=1):
            scores[passage.chunk_id] = scores.get(passage.chunk_id, 0.0) + 1 / (RRF_K + rank)
            passages.setdefault(passage.chunk_id, passage)

    ordered_ids = sorted(scores, key=lambda chunk_id: scores[chunk_id], reverse=True)
    return [passages[chunk_id].model_copy(update={"score": scores[chunk_id]}) for chunk_id in ordered_ids[:limit]]
