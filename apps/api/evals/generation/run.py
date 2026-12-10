import argparse
import sys
from argparse import Namespace
from datetime import UTC, datetime
from pathlib import Path
from uuid import UUID

from langfuse import Langfuse
from langfuse.api import DatasetItem
from sqlalchemy.orm import Session

from app.core import tracing
from app.core.ai.chat.models import ChatModel, find_available_chat_model
from app.core.ai.embeddings.base import get_embedder
from app.core.ai.judges.base import Judge
from app.core.ai.rerankers.base import get_reranker
from app.core.config import settings
from app.core.db import open_session
from evals.common.experiment import EvalError
from evals.common.report import result_name, write_results
from evals.generation.answer import GenerationRun, run_generator, spent_by_user
from evals.generation.evidence import EVIDENCE_STRATEGY, describe_sent, gather_evidence
from evals.generation.judging import JudgeSpend, choose_judge
from evals.generation.report import describe_answers, print_generation_report, summarize_generation
from evals.golden.build import DEFAULT_OUTPUT, read_golden
from evals.golden.langfuse_sync import DatasetError, copy_golden_set
from evals.retrieval.gate import RESULTS_DIRECTORY
from evals.retrieval.run import question_items

DEFAULT_GENERATORS = ["gpt-6-luna", "claude-haiku-5-5"]
UNAVAILABLE_ERROR = "{model} isn't available. Set its API key and CHAT_DAILY_LIMIT_USD, or choose another generator."


def main(arguments: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Answer the golden set with each generator and compare them.")
    parser.add_argument("--user", type=UUID, required=True)
    parser.add_argument("--golden", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--split", choices=["dev", "test"], default="dev")
    parser.add_argument("--generators", nargs="+", default=DEFAULT_GENERATORS)
    parser.add_argument("--results", type=Path, default=RESULTS_DIRECTORY)
    parser.add_argument("--trace", action="store_true")
    options = parser.parse_args(arguments)

    settings.tracing_enabled = options.trace
    langfuse = tracing.start_tracing()

    rows = read_golden(options.golden)
    try:
        models = choose_models(options.generators)
        judge = choose_judge()
        dataset_items = None
        if options.trace:
            dataset_items = copy_golden_set(langfuse, options.golden.name, rows)
        with open_session() as db:
            summary, answers = evaluate(db, langfuse, options, models, judge, rows, dataset_items)
    except (DatasetError, EvalError) as error:
        sys.exit(str(error))
    finally:
        langfuse.flush()

    paths = write_results(
        options.results,
        summary,
        answers,
        kind="generation",
        lines_suffix="answers",
    )
    print_generation_report(summary)
    for path in paths:
        print(f"Saved {path}")


def evaluate(
    db: Session,
    langfuse: Langfuse,
    options: Namespace,
    models: list[ChatModel],
    judge: Judge,
    rows: list[dict],
    dataset_items: dict[str, DatasetItem] | None,
) -> tuple[dict, list[dict]]:
    in_split = [row for row in rows if row["split"] == options.split]
    if not in_split:
        raise EvalError(f"The {options.split} split has no questions.")

    spent_before = spent_by_user(db, options.user)
    evidence = gather_evidence(langfuse, db, options.user, in_split)
    sent_passages = {question_id: describe_sent(passages) for question_id, passages in evidence.items()}

    run_at = datetime.now(UTC)
    run = GenerationRun(
        id=result_name(run_at, options.golden.name, options.split, kind="generation"),
        split=options.split,
        golden_file=options.golden.name,
        user_id=options.user,
        judge=judge,
        judge_spend=JudgeSpend(),
    )
    items = question_items(options.golden.name, in_split, dataset_items)
    rows_by_id = {row["id"]: row for row in in_split}
    results_by_generator = {}
    for model in models:
        results_by_generator[model.id] = run_generator(
            langfuse,
            db,
            model,
            run,
            items,
            rows_by_id,
            evidence,
            sent_passages,
        )

    summary = {
        "run_at": run_at.isoformat(timespec="seconds"),
        "golden_file": options.golden.name,
        "split": options.split,
        "evidence_strategy": EVIDENCE_STRATEGY,
        "embedding_model": get_embedder().model_name,
        "reranker_model": get_reranker().model_name,
        "answered": len(in_split),
        "unanswerable": sum(1 for row in in_split if not row["answerable"]),
        "spent_usd": float(spent_by_user(db, options.user) - spent_before),
        "judge_model": judge.model_name,
        "judge_spent_usd": float(run.judge_spend.total),
        **summarize_generation(in_split, results_by_generator),
    }
    return summary, describe_answers(in_split, results_by_generator, sent_passages)


def choose_models(names: list[str]) -> list[ChatModel]:
    models = []
    for name in names:
        model = find_available_chat_model(name)
        if model is None:
            raise EvalError(UNAVAILABLE_ERROR.format(model=name))
        models.append(model)
    return models


if __name__ == "__main__":
    main()
