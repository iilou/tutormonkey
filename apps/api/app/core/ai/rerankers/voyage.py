from decimal import Decimal
from functools import cache

import httpx

from app.core.ai.rerankers.base import RerankError, Reranking
from app.core.config import settings

VOYAGE_URL = "https://api.voyageai.com/v1/rerank"
TIMEOUT_SECONDS = 20


class VoyageReranker:
    model_name = "rerank-3-lite"
    usd_per_million_tokens = Decimal("0.02")

    def rerank(self, query: str, documents: list[str]) -> Reranking:
        if settings.voyage_api_key is None:
            raise RerankError("VOYAGE_API_KEY is not set.")

        body = {
            "model": self.model_name,
            "query": query,
            "documents": documents,
            "truncation": True,
        }
        headers = {"Authorization": f"Bearer {settings.voyage_api_key.get_secret_value()}"}

        try:
            response = get_client().post(VOYAGE_URL, json=body, headers=headers)
            response.raise_for_status()
            result = response.json()
        except (httpx.HTTPError, ValueError):
            raise RerankError("Voyage reranking is unavailable.") from None

        scores = [0.0] * len(documents)
        for item in result["data"]:
            scores[item["index"]] = item["relevance_score"]
        if len(result["data"]) != len(documents):
            raise RerankError("Voyage returned the wrong number of scores.")

        return Reranking(scores=scores, tokens=result["usage"]["total_tokens"])


@cache
def get_client() -> httpx.Client:
    return httpx.Client(timeout=TIMEOUT_SECONDS)
