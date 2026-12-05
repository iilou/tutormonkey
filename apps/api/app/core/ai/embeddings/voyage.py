import time
from decimal import Decimal
from functools import cache
from typing import Literal

import httpx

from app.core.ai.embeddings.base import EmbeddingError, Embeddings
from app.core.config import settings
from app.core.models import EMBEDDING_DIMENSIONS

VOYAGE_URL = "https://api.voyageai.com/v1/embeddings"
TIMEOUT_SECONDS = 20
DOCUMENT_ATTEMPTS = 4
BASE_RETRY_SECONDS = 5
MAX_RETRY_SECONDS = 60
BUSY_MESSAGE = "The indexing service is busy. Retry indexing in a minute."
UNAVAILABLE_MESSAGE = "The indexing service is unavailable. Retry indexing later."


class VoyageEmbedder:
    model_name = "voyage-4-lite"
    usd_per_million_tokens = Decimal("0.02")

    def embed_documents(self, texts: list[str]) -> Embeddings:
        return self.embed(texts, input_type="document", max_attempts=DOCUMENT_ATTEMPTS)

    def embed_query(self, text: str) -> Embeddings:
        return self.embed([text], input_type="query", max_attempts=1)

    def embed(
        self,
        texts: list[str],
        input_type: Literal["document", "query"],
        max_attempts: int,
    ) -> Embeddings:
        if settings.voyage_api_key is None:
            raise EmbeddingError("VOYAGE_API_KEY is not set.")

        body = {
            "model": self.model_name,
            "input": texts,
            "input_type": input_type,
            "output_dimension": EMBEDDING_DIMENSIONS,
            "truncation": False,
        }
        headers = {"Authorization": f"Bearer {settings.voyage_api_key.get_secret_value()}"}
        response = post_with_retry(body, headers, max_attempts)

        try:
            response.raise_for_status()
            result = response.json()
        except (httpx.HTTPError, ValueError):
            raise EmbeddingError(UNAVAILABLE_MESSAGE) from None

        items = sorted(result["data"], key=lambda item: item["index"])
        vectors = [item["embedding"] for item in items]
        if len(vectors) != len(texts):
            raise EmbeddingError("Voyage returned the wrong number of embeddings.")

        return Embeddings(vectors=vectors, tokens=result["usage"]["total_tokens"])


def post_with_retry(body: dict, headers: dict, max_attempts: int) -> httpx.Response:
    for attempt in range(max_attempts):
        try:
            response = get_client().post(VOYAGE_URL, json=body, headers=headers)
        except httpx.HTTPError:
            raise EmbeddingError(UNAVAILABLE_MESSAGE) from None

        is_rate_limited = response.status_code == 429
        if not is_rate_limited:
            return response

        is_last_attempt = attempt == max_attempts - 1
        if is_last_attempt:
            break
        time.sleep(retry_delay(response, attempt))

    raise EmbeddingError(BUSY_MESSAGE)


@cache
def get_client() -> httpx.Client:
    return httpx.Client(timeout=TIMEOUT_SECONDS)


def retry_delay(response: httpx.Response, attempt: int) -> float:
    delay = BASE_RETRY_SECONDS * 2**attempt
    retry_after = response.headers.get("Retry-After", "")
    if retry_after.isdigit():
        delay = int(retry_after)
    return min(delay, MAX_RETRY_SECONDS)
