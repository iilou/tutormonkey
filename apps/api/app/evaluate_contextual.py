import argparse
import asyncio
import hashlib
import json
from pathlib import Path
from statistics import median
from time import perf_counter
from typing import Literal

from pydantic import BaseModel

from app.core.chat_models import CHAT_MODELS, OLLAMA_CHAT_MODEL, ChatModel
from app.core.config import Settings
from app.integrations.chat_clients import configured_chat_providers
from app.integrations.chat_provider import ChatProvider, ProviderFinished, TextDelta
from app.schemas.chat_prompt import ChatPromptInput
from app.schemas.reader_context import ReaderSource
from app.services.chat_prompt import PROMPT_VERSION, build_prompt
from app.services.chat_request_service import price_usage

DEFAULT_DATASET = Path(__file__).resolve().parents[3] / "evals" / "contextual-v1.jsonl"


class EvaluationCase(BaseModel):
    id: str
    category: Literal["local-comprehension", "insufficient-context"]
    file_type: Literal["pdf", "text"]
    file_size: int
    prompt: ChatPromptInput
    reference_answer: str
    sources: tuple[ReaderSource, ...]


async def evaluate(dataset: Path, model: ChatModel, provider: ChatProvider) -> dict:
    raw = dataset.read_bytes()
    cases = [EvaluationCase.model_validate_json(line) for line in raw.splitlines() if line.strip()]
    if not cases or len({case.id for case in cases}) != len(cases):
        raise ValueError("The dataset must have at least one case and unique case IDs.")
    results = []
    for case in cases:
        prepared = build_prompt(case.prompt, (), file_type=case.file_type, file_size=case.file_size, model=model)
        chunks = []
        first_token_ms = None
        terminal = ProviderFinished("interrupted")
        start = perf_counter()
        async for event in provider.stream(prepared.request):
            if isinstance(event, TextDelta):
                if event.text and first_token_ms is None:
                    first_token_ms = round((perf_counter() - start) * 1000, 2)
                chunks.append(event.text)
            else:
                terminal = event
        usage = terminal.usage
        cost = price_usage(usage, model.input_usd_per_million, model.output_usd_per_million) if usage else None
        results.append({
            "id": case.id,
            "category": case.category,
            "question": case.prompt.question,
            "reference_answer": case.reference_answer,
            "reference_sources": [source.model_dump() for source in case.sources],
            "answer": "".join(chunks),
            "finish_reason": terminal.reason,
            "reported_model": terminal.model_id,
            "latency_ms": round((perf_counter() - start) * 1000, 2),
            "first_token_ms": first_token_ms,
            "input_tokens": usage.input_tokens if usage else None,
            "output_tokens": usage.output_tokens if usage else None,
            "estimated_cost_usd": str(cost) if cost is not None else None,
        })
    return {
        "dataset": dataset.name,
        "dataset_sha256": hashlib.sha256(raw).hexdigest(),
        "model": model.id,
        "prompt_version": PROMPT_VERSION,
        "context_policy": "supplied reader passages only, empty history",
        "max_input_tokens": model.max_input_tokens,
        "max_output_tokens": model.max_output_tokens,
        "sample_count": len(results),
        "median_latency_ms": median(result["latency_ms"] for result in results),
        "results": results,
    }


async def run_local(dataset: Path, model: ChatModel) -> dict:
    settings = Settings(app_environment="development", chat_enable_ollama=True)
    async with configured_chat_providers(settings) as providers:
        provider = providers.get(model.provider_key)
        if provider is None:
            raise RuntimeError(f"Local Ollama model {model.id} is unavailable.")
        return await evaluate(dataset, model, provider)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--dataset", type=Path, default=DEFAULT_DATASET)
    parser.add_argument("--model", default=OLLAMA_CHAT_MODEL.id, choices=[
        model.id for model in CHAT_MODELS.values() if model.local
    ])
    args = parser.parse_args()
    try:
        report = asyncio.run(run_local(args.dataset, CHAT_MODELS[args.model]))
    except RuntimeError as error:
        parser.exit(1, f"{error}\n")
    print(json.dumps(report, indent=2, ensure_ascii=True))
    if any(result["finish_reason"] not in ("completed", "output_limit") for result in report["results"]):
        raise SystemExit(1)


if __name__ == "__main__":
    main()
