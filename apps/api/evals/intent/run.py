import argparse
import json
import sys
from collections.abc import Iterator
from datetime import UTC, datetime
from decimal import Decimal
from functools import partial
from pathlib import Path
from uuid import UUID

from langfuse import Evaluation
from sqlalchemy.orm import Session

from app.core import tracing
from app.core.ai.chat.base import ChatEvent, ChatFinished, ChatProvider, ChatRequest, get_chat_provider
from app.core.ai.chat.models import ChatModel, find_available_chat_model
from app.core.config import settings
from app.core.db import open_session
from app.features.chat.prompt import UNDERSTANDING_PROMPT_VERSION, HistoryTurn
from app.features.chat.understand import ReaderMessage, Understanding, understand_message
from evals.intent.cases import CASES_FILE, Case, read_cases
from evals.intent.report import print_report
from evals.intent.scoring import score_case, summarize
from evals.shared.errors import EvalError
from evals.shared.experiments import Experiment, Item, open_dataset, pass_or_fail, record
from evals.shared.limits import check_tracing

RESULTS_DIRECTORY = Path(__file__).resolve().parents[1] / "data" / "results" / "intent"
MAX_USD = Decimal("0.25")


class CountingProvider:
    def __init__(self, provider: ChatProvider) -> None:
        self.provider = provider
        self.spent = Decimal(0)

    def stream(self, request: ChatRequest) -> Iterator[ChatEvent]:
        for event in self.provider.stream(request):
            if isinstance(event, ChatFinished):
                self.spent += request.model.cost(event.input_tokens, event.output_tokens)
            yield event


def main(arguments: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Check how one model reads quiz requests. This makes paid calls.")
    parser.add_argument("model")
    parser.add_argument("limit", type=int, nargs="?")
    parser.add_argument("--user", type=UUID, required=True)
    options = parser.parse_args(arguments)

    settings.personal_credits_enabled = False
    langfuse = tracing.start_tracing()
    model = find_available_chat_model(options.model)
    if model is None:
        sys.exit(f"{options.model} isn't available. Set its API key, or choose another model.")

    cases = read_cases(CASES_FILE)[: options.limit]
    provider = CountingProvider(get_chat_provider(model))
    run_name = f"{datetime.now(UTC):%Y-%m-%dT%H%M%S}_{model.id}"
    experiment = Experiment("intent", run_name, {"model": model.id, "prompt": UNDERSTANDING_PROMPT_VERSION})
    try:
        check_tracing(langfuse)
        items = open_dataset(langfuse, CASES_FILE, [describe_case(case) for case in read_cases(CASES_FILE)])
        with open_session() as db:
            results = run_cases(db, options.user, provider, model, cases, experiment, items)
    except EvalError as error:
        sys.exit(str(error))
    finally:
        langfuse.flush()

    summary = {
        "model": model.id,
        "prompt_version": UNDERSTANDING_PROMPT_VERSION,
        "cases_file": CASES_FILE.name,
        "cases": len(cases),
        "ran": len(results),
        "spent_usd": float(provider.spent),
        "scores": summarize([result["scores"] for result in results]),
    }
    print_report(summary, results)
    RESULTS_DIRECTORY.mkdir(parents=True, exist_ok=True)
    path = RESULTS_DIRECTORY / f"intent_{model.id.replace('/', '_').replace(':', '_')}.json"
    path.write_text(json.dumps({**summary, "results": results}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Saved {path}")


def run_cases(
    db: Session,
    user_id: UUID,
    provider: CountingProvider,
    model: ChatModel,
    cases: list[Case],
    experiment: Experiment,
    items: dict[str, Item],
) -> list[dict]:
    results = []
    for case in cases:
        if provider.spent >= MAX_USD:
            break
        message = ReaderMessage(
            question=case.message,
            context=[],
            history=[HistoryTurn(question, answer) for question, answer in case.history],
            page=case.page,
            quiz_question=case.quiz_question,
        )
        understanding = record(
            experiment,
            items[case.id],
            partial(understand_message, db, user_id, provider, model, message),
            partial(send_scores, case),
        )
        results.append(
            {
                "id": case.id,
                "message": case.message,
                "expected": case.expected.model_dump(mode="json"),
                "understanding": understanding.model_dump(mode="json"),
                "scores": score_case(case, understanding),
            }
        )
    return results


def describe_case(case: Case) -> dict:
    fields = case.model_dump(mode="json")
    return {
        "id": case.id,
        "input": {name: fields[name] for name in ("message", "page", "quiz_question", "history")},
        "expected_output": fields["expected"],
        "metadata": {"case_id": case.id},
    }


def send_scores(case: Case, understanding: Understanding) -> list[Evaluation]:
    return [pass_or_fail(check, passed) for check, passed in score_case(case, understanding).items()]
