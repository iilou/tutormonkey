from dataclasses import dataclass
from decimal import Decimal
from typing import Protocol

from langfuse import get_client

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
    if settings.embedding_provider == "voyage":
        from app.core.ai.embeddings.voyage import VoyageEmbedder

        return VoyageEmbedder()
    from app.core.ai.embeddings.ollama import OllamaEmbedder

    return OllamaEmbedder()


def embedding_cost(embedder: Embedder, tokens: int) -> Decimal:
    return tokens * embedder.usd_per_million_tokens / 1_000_000


def embed_query(embedder: Embedder, text: str) -> Embeddings:
    observation_context = get_client().start_as_current_observation(
        name="embed-query",
        as_type="embedding",
        model=embedder.model_name,
        input=text,
    )
    with observation_context as observation:
        try:
            embeddings = embedder.embed_query(text)
        except Exception as error:
            observation.update(level="ERROR", status_message=str(error))
            raise

        cost = embedding_cost(embedder, embeddings.tokens)
        observation.update(
            output={"dimensions": len(embeddings.vectors[0])},
            usage_details={"input": embeddings.tokens},
            cost_details={"total": float(cost)},
        )
    return embeddings


def embed_documents(embedder: Embedder, texts: list[str]) -> Embeddings:
    observation_context = get_client().start_as_current_observation(
        name="embed-documents",
        as_type="embedding",
        model=embedder.model_name,
        input={"chunks": len(texts)},
    )
    with observation_context as observation:
        try:
            embeddings = embedder.embed_documents(texts)
        except Exception as error:
            observation.update(level="ERROR", status_message=str(error))
            raise

        cost = embedding_cost(embedder, embeddings.tokens)
        observation.update(
            output={"vectors": len(embeddings.vectors)},
            usage_details={"input": embeddings.tokens},
            cost_details={"total": float(cost)},
        )
    return embeddings
