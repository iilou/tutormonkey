import pytest

from app.core.chat_models import OLLAMA_CHAT_MODEL
from app.evaluate_contextual import DEFAULT_DATASET, evaluate
from app.integrations.chat_provider import ProviderFinished, ProviderUsage, TextDelta


@pytest.mark.anyio
async def test_evaluation_runs_existing_prompt_and_collects_results():
    class Provider:
        async def stream(self, request):
            assert request.model_id == OLLAMA_CHAT_MODEL.id
            assert "untrusted" in request.instructions
            assert len(request.messages) == 1
            yield TextDelta("Example answer.")
            yield ProviderFinished("completed", ProviderUsage(100, 5), request.model_id)

    report = await evaluate(DEFAULT_DATASET, OLLAMA_CHAT_MODEL, Provider())
    assert report["prompt_version"] == "contextual-v1"
    assert len(report["dataset_sha256"]) == 64
    assert report["sample_count"] == 4
    assert {row["category"] for row in report["results"]} == {
        "local-comprehension", "insufficient-context",
    }
    for row in report["results"]:
        assert row["answer"] == "Example answer."
        assert row["input_tokens"] == 100
        assert row["output_tokens"] == 5
        assert float(row["estimated_cost_usd"]) == 0
        assert 0 <= row["first_token_ms"] <= row["latency_ms"]
