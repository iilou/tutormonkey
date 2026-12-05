from dataclasses import dataclass
from decimal import Decimal
from typing import Protocol

from langfuse import get_client, observe

from app.core.config import settings


@dataclass(frozen=True)
class Reranking:
    scores: list[float]
    tokens: int


class RerankError(Exception):
    pass


class Reranker(Protocol):
    model_name: str
    usd_per_million_tokens: Decimal

    def rerank(self, query: str, documents: list[str]) -> Reranking: ...


def get_reranker() -> Reranker:
    if settings.rerank_provider == "voyage":
        from app.core.ai.rerankers.voyage import VoyageReranker

        return VoyageReranker()
    from app.core.ai.rerankers.ollama import OllamaReranker

    return OllamaReranker()


def rerank_cost(reranker: Reranker, tokens: int) -> Decimal:
    return tokens * reranker.usd_per_million_tokens / 1_000_000


@observe(name="rerank", as_type="generation", capture_input=False, capture_output=False)
def rerank_documents(reranker: Reranker, query: str, documents: list[str]) -> Reranking:
    langfuse = get_client()
    langfuse.update_current_generation(
        model=reranker.model_name,
        input={"query": query, "documents": documents},
    )

    reranking = reranker.rerank(query, documents)

    cost = rerank_cost(reranker, reranking.tokens)
    langfuse.update_current_generation(
        output={"scores": reranking.scores},
        usage_details={"input": reranking.tokens},
        cost_details={"total": float(cost)},
    )
    return reranking
