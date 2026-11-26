from collections.abc import Sequence
from math import isfinite

from httpx import HTTPError, Request
from ollama import Client, ResponseError

EMBEDDING_MODEL = "qwen3-embedding:0.6b"
EMBEDDING_DIMENSIONS = 1024


class EmbeddingUnavailable(Exception):
    pass


def strip_authorization(request: Request) -> None:
    request.headers.pop("authorization", None)


def local_embedding_client(*, timeout: float = 20) -> Client:
    return Client(
        host="http://127.0.0.1:11434", timeout=timeout, trust_env=False, follow_redirects=False,
        event_hooks={"request": [strip_authorization]},
    )


class OllamaEmbeddings:
    def __init__(self, client: Client) -> None:
        self.client = client

    def identity(self) -> str:
        try:
            models = self.client.list().models
        except (HTTPError, ConnectionError, ResponseError, ValueError):
            raise EmbeddingUnavailable() from None
        for model in models:
            if model.model == EMBEDDING_MODEL and model.digest:
                return f"{EMBEDDING_MODEL}@{model.digest}"
        raise EmbeddingUnavailable()

    def embed(self, inputs: Sequence[str]) -> list[list[float]]:
        try:
            response = self.client.embed(
                EMBEDDING_MODEL, inputs, truncate=False, dimensions=EMBEDDING_DIMENSIONS,
            )
        except (HTTPError, ConnectionError, ResponseError, ValueError):
            raise EmbeddingUnavailable() from None
        vectors = response.embeddings
        if len(vectors) != len(inputs) or any(
            len(vector) != EMBEDDING_DIMENSIONS
            or not all(isfinite(value) and abs(value) <= 1.000001 for value in vector)
            or not any(vector)
            for vector in vectors
        ):
            raise EmbeddingUnavailable()
        return vectors
