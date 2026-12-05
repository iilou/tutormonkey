import math
from types import SimpleNamespace

import httpx
import pytest
from pydantic import SecretStr

from app.core.ai.rerankers import voyage as voyage_reranker
from app.core.ai.rerankers.base import RerankError
from app.core.ai.rerankers.ollama import yes_probability


def candidate(token: str, probability: float) -> SimpleNamespace:
    return SimpleNamespace(token=token, logprob=math.log(probability))


def test_yes_probability_normalises_yes_against_no():
    top = [candidate("yes", 0.6), candidate("no", 0.2), candidate("maybe", 0.2)]

    assert yes_probability(top) == pytest.approx(0.75)


def test_yes_probability_ignores_case_and_spaces_and_missing_tokens():
    assert yes_probability([candidate(" Yes", 0.9)]) == pytest.approx(1.0)
    assert yes_probability([candidate("no", 0.9)]) == 0.0
    assert yes_probability([candidate("other", 0.9)]) == 0.0


def voyage_response(payload: dict, status: int = 200):
    request = httpx.Request("POST", voyage_reranker.VOYAGE_URL)
    return httpx.Response(status, json=payload, request=request)


def test_voyage_scores_are_returned_in_input_order(test_settings, monkeypatch):
    monkeypatch.setattr(test_settings, "voyage_api_key", SecretStr("key"))
    sent = {}

    def post(url, json, headers):
        sent.update(json)
        payload = {
            "data": [{"index": 1, "relevance_score": 0.9}, {"index": 0, "relevance_score": 0.2}],
            "usage": {"total_tokens": 42},
        }
        return voyage_response(payload)

    monkeypatch.setattr(voyage_reranker, "get_client", lambda: SimpleNamespace(post=post))

    reranking = voyage_reranker.VoyageReranker().rerank("query", ["first", "second"])

    assert reranking.scores == [0.2, 0.9]
    assert reranking.tokens == 42
    assert sent["model"] == "rerank-3-lite"


def test_voyage_errors_become_rerank_errors(test_settings, monkeypatch):
    monkeypatch.setattr(test_settings, "voyage_api_key", SecretStr("key"))
    failing_client = SimpleNamespace(post=lambda *args, **kwargs: voyage_response({}, status=500))
    monkeypatch.setattr(voyage_reranker, "get_client", lambda: failing_client)

    with pytest.raises(RerankError):
        voyage_reranker.VoyageReranker().rerank("query", ["first"])


def test_voyage_needs_an_api_key():
    with pytest.raises(RerankError):
        voyage_reranker.VoyageReranker().rerank("query", ["first"])
