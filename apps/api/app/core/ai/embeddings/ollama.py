from decimal import Decimal

import httpx
import ollama

from app.core.ai.embeddings.base import EmbeddingError, Embeddings
from app.core.models import EMBEDDING_DIMENSIONS

OLLAMA_URL = "http://127.0.0.1:11434"
TIMEOUT_SECONDS = 20
DOCUMENTS_PER_CALL = 4

QUERY_INSTRUCTION = "Instruct: Retrieve library passages that answer the reader's question.\nQuery: "


class OllamaEmbedder:
    model_name = "qwen3-embedding:0.6b"
    usd_per_million_tokens = Decimal(0)

    def __init__(self) -> None:
        self.client = ollama.Client(host=OLLAMA_URL, timeout=TIMEOUT_SECONDS)

    def embed_documents(self, texts: list[str]) -> Embeddings:
        vectors = []
        for start in range(0, len(texts), DOCUMENTS_PER_CALL):
            vectors.extend(self.embed(texts[start : start + DOCUMENTS_PER_CALL]).vectors)
        return Embeddings(vectors=vectors, tokens=0)

    def embed_query(self, text: str) -> Embeddings:
        return self.embed([QUERY_INSTRUCTION + text])

    def embed(self, texts: list[str]) -> Embeddings:
        try:
            response = self.client.embed(
                model=self.model_name,
                input=texts,
                truncate=False,
                dimensions=EMBEDDING_DIMENSIONS,
            )
        except (ollama.ResponseError, ConnectionError, httpx.HTTPError):
            raise EmbeddingError(f"Ollama isn't running, or {self.model_name} isn't installed.") from None

        vectors = [list(vector) for vector in response.embeddings]
        if len(vectors) != len(texts):
            raise EmbeddingError("Ollama returned the wrong number of embeddings.")

        return Embeddings(vectors=vectors, tokens=0)
