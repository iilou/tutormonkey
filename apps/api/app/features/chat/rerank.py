import logging
from uuid import UUID

from sqlalchemy.orm import Session

from app.core.ai.rerankers.base import Reranker, RerankError, rerank_cost, rerank_documents
from app.core.credits import CreditMessages, find_credit_refusal
from app.core.tracing import record_fallback
from app.core.usage import record_usage
from app.features.chat.schemas import LibraryPassage

RERANK_CREDIT_MESSAGES = CreditMessages(
    global_limit="Reranking is paused: TutorMonkey reached today's AI limit.",
    out_of_credit="Reranking is skipped: the user's chat credit is used up.",
)

logger = logging.getLogger(__name__)


def rerank_passages(
    db: Session,
    user_id: UUID,
    reranker: Reranker,
    query: str,
    passages: list[LibraryPassage],
    limit: int,
) -> list[LibraryPassage]:
    if not passages:
        return []

    is_paid = reranker.usd_per_million_tokens > 0
    refusal = find_credit_refusal(db, user_id, "llm", is_paid, RERANK_CREDIT_MESSAGES)
    if refusal:
        logger.warning(refusal)
        record_fallback("rerank", refusal)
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
