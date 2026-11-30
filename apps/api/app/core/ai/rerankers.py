from dataclasses import dataclass
from decimal import Decimal
from typing import Protocol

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
    if settings.is_production:
        from app.core.ai.voyage_reranker import VoyageReranker

        return VoyageReranker()
    from app.core.ai.ollama_reranker import OllamaReranker

    return OllamaReranker()


def rerank_cost(reranker: Reranker, tokens: int) -> Decimal:
    return tokens * reranker.usd_per_million_tokens / 1_000_000
