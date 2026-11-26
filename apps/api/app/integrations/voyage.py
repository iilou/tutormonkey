from collections.abc import Callable, Sequence
from decimal import Decimal
from math import isfinite
from typing import Literal

import httpx
from pydantic import BaseModel, StrictInt, ValidationError

from app.integrations.ollama_embeddings import EMBEDDING_DIMENSIONS, EmbeddingUnavailable

VOYAGE_EMBEDDING_MODEL = "voyage-4-lite"
VOYAGE_RERANK_MODEL = "rerank-3"
EMBEDDING_PRICE_PER_TOKEN = Decimal("0.00000002")
RERANK_PRICE_PER_TOKEN = Decimal("0.00000005")
Charge = Callable[[Decimal], Callable[[Decimal], None]]


class Usage(BaseModel):
    total_tokens: StrictInt


class EmbeddingItem(BaseModel):
    index: StrictInt
    embedding: list[float]


class EmbeddingResponse(BaseModel):
    model: str
    data: list[EmbeddingItem]
    usage: Usage


class RankItem(BaseModel):
    index: StrictInt
    relevance_score: float


class RankResponse(BaseModel):
    model: str
    data: list[RankItem]
    usage: Usage


def voyage_client(key: str, *, timeout: float) -> httpx.Client:
    return httpx.Client(
        base_url="https://api.voyageai.com/v1/", headers={"Authorization": f"Bearer {key}"},
        timeout=timeout, follow_redirects=False, trust_env=False,
    )


def token_bound(value: str) -> int:
    return len(value.encode("utf-8")) + 128


class Voyage:
    def __init__(self, client: httpx.Client, charge: Charge) -> None:
        self.client = client
        self.charge = charge

    def identity(self) -> str:
        return VOYAGE_EMBEDDING_MODEL

    def embed(
        self, inputs: Sequence[str], *, input_type: Literal["document", "query"] = "document",
    ) -> list[list[float]]:
        result = self._request(
            "embeddings", EmbeddingResponse, {
                "model": self.identity(), "input": list(inputs), "input_type": input_type,
                "output_dimension": EMBEDDING_DIMENSIONS, "truncation": False,
            }, sum(map(token_bound, inputs)), EMBEDDING_PRICE_PER_TOKEN,
        )
        items = sorted(result.data, key=lambda item: item.index)
        if [item.index for item in items] != list(range(len(inputs))) or any(
            len(item.embedding) != EMBEDDING_DIMENSIONS
            or not any(item.embedding) or not all(map(isfinite, item.embedding))
            for item in items
        ):
            raise EmbeddingUnavailable()
        return [item.embedding for item in items]

    def rerank(self, question: str, passages: list[str], limit: int) -> list[int]:
        result = self._request(
            "rerank", RankResponse, {
                "model": VOYAGE_RERANK_MODEL, "query": question, "documents": passages,
                "top_k": limit, "truncation": False,
            }, len(passages) * token_bound(question) + sum(map(token_bound, passages)), RERANK_PRICE_PER_TOKEN,
        )
        order = [item.index for item in result.data]
        if (
            len(order) != min(limit, len(passages)) or len(set(order)) != len(order)
            or any(i < 0 or i >= len(passages) for i in order)
            or not all(isfinite(item.relevance_score) for item in result.data)
        ):
            raise EmbeddingUnavailable()
        return order

    def _request[T: (EmbeddingResponse, RankResponse)](
        self, path: str, schema: type[T], body: dict, bound: int, price: Decimal,
    ) -> T:
        reconcile = self.charge(bound * price)
        try:
            response = self.client.post(path, json=body)
            response.raise_for_status()
            result = schema.model_validate_json(response.content)
        except (httpx.HTTPError, ValidationError):
            raise EmbeddingUnavailable() from None
        if result.usage.total_tokens < 0:
            raise EmbeddingUnavailable()
        reconcile(result.usage.total_tokens * price)
        if result.model != body["model"] or result.usage.total_tokens > bound:
            raise EmbeddingUnavailable()
        return result
