from decimal import Decimal

from app.core.ai.chat import ChatFinished, ChatProviderError, ChatRequest, TextDelta
from app.core.ai.embeddings import Embeddings
from app.core.models import EMBEDDING_DIMENSIONS


def vector_pointing_at(position: int) -> list[float]:
    vector = [0.0] * EMBEDDING_DIMENSIONS
    vector[position] = 1.0
    return vector


class FakeEmbedder:
    model_name = "fake-embedder"
    usd_per_million_tokens = Decimal(0)

    def __init__(self, query_position: int = 0) -> None:
        self.query_position = query_position
        self.queries: list[str] = []

    def embed_documents(self, texts: list[str]) -> Embeddings:
        vectors = [vector_pointing_at(index % EMBEDDING_DIMENSIONS) for index, _ in enumerate(texts)]
        return Embeddings(vectors=vectors, tokens=10 * len(texts))

    def embed_query(self, text: str) -> Embeddings:
        self.queries.append(text)
        return Embeddings(vectors=[vector_pointing_at(self.query_position)], tokens=5)


class FakeChatProvider:
    def __init__(self, reply_parts: list[str], fail_with: str | None = None) -> None:
        self.reply_parts = reply_parts
        self.fail_with = fail_with
        self.requests: list[ChatRequest] = []

    def stream(self, request: ChatRequest):
        self.requests.append(request)
        for part in self.reply_parts:
            yield TextDelta(part)
        if self.fail_with:
            raise ChatProviderError(self.fail_with)
        yield ChatFinished(input_tokens=100, output_tokens=20)
