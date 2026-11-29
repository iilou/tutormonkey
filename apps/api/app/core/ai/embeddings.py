from dataclasses import dataclass
from decimal import Decimal
from typing import Protocol

from app.core.config import settings


@dataclass(frozen=True)
class Embeddings:
    vectors: list[list[float]]
    tokens: int


class EmbeddingError(Exception):
    pass


class Embedder(Protocol):
    model_name: str
    usd_per_million_tokens: Decimal

    def embed_documents(self, texts: list[str]) -> Embeddings: ...

    def embed_query(self, text: str) -> Embeddings: ...


def get_embedder() -> Embedder:
    if settings.is_production:
        from app.core.ai.voyage_embeddings import VoyageEmbedder

        return VoyageEmbedder()
    from app.core.ai.ollama_embeddings import OllamaEmbedder

    return OllamaEmbedder()


def embedding_cost(embedder: Embedder, tokens: int) -> Decimal:
    return tokens * embedder.usd_per_million_tokens / 1_000_000
