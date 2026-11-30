from uuid import UUID

from sqlalchemy.orm import Session

from app.core.ai.rerankers import RerankError, get_reranker, rerank_cost
from app.core.config import settings
from app.core.usage import record_usage, spent_today
from app.features.chat.query_log import QueryTrace, traced
from app.features.chat.schemas import LibraryPassage

RERANK_PAUSED_ERROR = "Reranking is paused for today."


@traced("rerank")
def rerank_passages(
    trace: QueryTrace,
    db: Session,
    user_id: UUID,
    query: str,
    passages: list[LibraryPassage],
    limit: int,
) -> list[LibraryPassage]:
    if not passages:
        return []

    details = trace.current_details()
    reranker = get_reranker()
    details["model"] = reranker.model_name

    is_paid = reranker.usd_per_million_tokens > 0
    if is_paid and spent_today(db, "rerank") >= settings.rerank_daily_limit_usd:
        details["error"] = RERANK_PAUSED_ERROR
        return passages[:limit]

    try:
        reranking = reranker.rerank(query, [passage.text for passage in passages])
    except RerankError as error:
        details["error"] = str(error)
        return passages[:limit]

    details["tokens"] = reranking.tokens
    record_usage(
        db,
        user_id=user_id,
        kind="rerank",
        model=reranker.model_name,
        input_tokens=reranking.tokens,
        output_tokens=0,
        cost=rerank_cost(reranker, reranking.tokens),
    )
    db.commit()

    rescored = [
        passage.model_copy(update={"score": score}) for passage, score in zip(passages, reranking.scores, strict=True)
    ]
    ranked = sorted(rescored, key=lambda passage: passage.score, reverse=True)
    kept = ranked[:limit]
    details["dropped_chunk_ids"] = [str(passage.chunk_id) for passage in ranked[limit:]]
    return kept
