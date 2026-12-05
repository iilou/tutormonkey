from types import SimpleNamespace

import httpx
import pytest
from pydantic import SecretStr

from app.core.ai.embeddings import voyage as voyage_embeddings
from app.core.ai.embeddings.base import EmbeddingError
from app.core.models import EMBEDDING_DIMENSIONS


def voyage_response(status: int, headers: dict | None = None):
    request = httpx.Request("POST", voyage_embeddings.VOYAGE_URL)
    payload = {
        "data": [{"index": 0, "embedding": [0.0] * EMBEDDING_DIMENSIONS}],
        "usage": {"total_tokens": 7},
    }
    return httpx.Response(status, json=payload, headers=headers, request=request)


@pytest.fixture
def voyage(test_settings, monkeypatch):
    monkeypatch.setattr(test_settings, "voyage_api_key", SecretStr("key"))
    queued: list[httpx.Response] = []
    sleeps: list[float] = []
    client = SimpleNamespace(post=lambda *args, **kwargs: queued.pop(0))
    monkeypatch.setattr(voyage_embeddings, "get_client", lambda: client)
    monkeypatch.setattr(voyage_embeddings.time, "sleep", sleeps.append)
    return queued, sleeps


def test_rate_limit_is_retried_with_backoff(voyage):
    queued, sleeps = voyage
    queued.extend([voyage_response(429), voyage_response(200)])

    embeddings = voyage_embeddings.VoyageEmbedder().embed_documents(["text"])

    assert len(embeddings.vectors) == 1
    assert embeddings.tokens == 7
    assert sleeps == [5]


def test_retry_after_header_is_used_and_capped(voyage):
    queued, sleeps = voyage
    queued.extend(
        [
            voyage_response(429, headers={"Retry-After": "2"}),
            voyage_response(429, headers={"Retry-After": "999"}),
            voyage_response(200),
        ]
    )

    voyage_embeddings.VoyageEmbedder().embed_documents(["text"])

    assert sleeps == [2, 60]


def test_repeated_rate_limits_ask_the_user_to_retry_shortly(voyage):
    queued, sleeps = voyage
    queued.extend([voyage_response(429) for _ in range(4)])

    with pytest.raises(EmbeddingError) as error:
        voyage_embeddings.VoyageEmbedder().embed_documents(["text"])

    assert str(error.value) == "The indexing service is busy. Retry indexing in a minute."
    assert sleeps == [5, 10, 20]


def test_queries_are_not_retried(voyage):
    queued, sleeps = voyage
    queued.append(voyage_response(429))

    with pytest.raises(EmbeddingError):
        voyage_embeddings.VoyageEmbedder().embed_query("question")

    assert sleeps == []


def test_other_errors_are_not_retried_and_say_the_service_is_unavailable(voyage):
    queued, sleeps = voyage
    queued.append(voyage_response(500))

    with pytest.raises(EmbeddingError) as error:
        voyage_embeddings.VoyageEmbedder().embed_documents(["text"])

    assert str(error.value) == "The indexing service is unavailable. Retry indexing later."
    assert sleeps == []
