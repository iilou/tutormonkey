from decimal import Decimal
from typing import Literal

import httpx

from app.core.ai.embeddings import EmbeddingError, Embeddings
from app.core.config import settings
from app.core.models import EMBEDDING_DIMENSIONS

VOYAGE_URL = "https://api.voyageai.com/v1/embeddings"
TIMEOUT_SECONDS = 20


class VoyageEmbedder:
    model_name = "voyage-4-lite"
    usd_per_million_tokens = Decimal("0.02")

    def embed_documents(self, texts: list[str]) -> Embeddings:
        return self.embed(texts, input_type="document")

    def embed_query(self, text: str) -> Embeddings:
        return self.embed([text], input_type="query")

    def embed(self, texts: list[str], input_type: Literal["document", "query"]) -> Embeddings:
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

        try:
            response = httpx.post(VOYAGE_URL, json=body, headers=headers, timeout=TIMEOUT_SECONDS)
            response.raise_for_status()
            result = response.json()
        except (httpx.HTTPError, ValueError):
            raise EmbeddingError("Voyage embeddings are unavailable.") from None

        items = sorted(result["data"], key=lambda item: item["index"])
        vectors = [item["embedding"] for item in items]
        if len(vectors) != len(texts):
            raise EmbeddingError("Voyage returned the wrong number of embeddings.")

        return Embeddings(vectors=vectors, tokens=result["usage"]["total_tokens"])
