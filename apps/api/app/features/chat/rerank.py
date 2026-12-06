import logging
from uuid import UUID

from sqlalchemy.orm import Session

from app.core.ai.rerankers.base import RerankError, get_reranker, rerank_cost, rerank_documents
from app.core.config import settings
from app.core.tracing import record_fallback
from app.core.usage import record_usage, spent_today
from app.features.chat.schemas import LibraryPassage

RERANK_PAUSED_ERROR = "Reranking is paused for today."

logger = logging.getLogger(__name__)


def rerank_passages(
    db: Session,
    user_id: UUID,
    query: str,
    passages: list[LibraryPassage],
    limit: int,
) -> list[LibraryPassage]:
    if not passages:
        return []

    reranker = get_reranker()

    is_paid = reranker.usd_per_million_tokens > 0
    if is_paid and spent_today(db, "rerank") >= settings.rerank_daily_limit_usd:
        logger.warning(RERANK_PAUSED_ERROR)
        record_fallback("rerank", RERANK_PAUSED_ERROR)
        return passages[:limit]

    try:
        documents = [passage.text for passage in passages]
        reranking = rerank_documents(reranker, query, documents)
    except RerankError as error:
        logger.warning("Reranking failed: %s", error)
        record_fallback("rerank", str(error))
        return passages[:limit]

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
    return ranked[:limit]
