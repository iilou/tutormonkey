import argparse
import sys
from datetime import UTC, datetime
from pathlib import Path
from uuid import UUID

from langfuse import Langfuse
from langfuse.api import DatasetItem
from sqlalchemy.orm import Session

from app.core import tracing
from app.core.ai.embeddings.base import get_embedder
from app.core.ai.rerankers.base import get_reranker
from app.core.config import settings
from app.core.db import open_session
from app.features.chat.retrieval import STRATEGIES, Strategy
from evals.common.corpus import check_library, choose_corpus
from evals.common.experiment import EvalError, EvalRun, run_strategy
from evals.common.report import result_name
from evals.golden.build import DEFAULT_OUTPUT, read_golden
from evals.golden.labels import LabelError, resolve_grades
from evals.golden.langfuse_sync import DatasetError, copy_golden_set, dataset_item, dataset_name
from evals.retrieval.gate import BASELINE_FILE, RESULTS_DIRECTORY, read_json
from evals.retrieval.metrics import K
from evals.retrieval.report import print_report, write_results
from evals.retrieval.summary import describe_questions, summarize

FREE_MODELS_ERROR = (
    "Retrieval evals run on the paid embedder and reranker, so results compare with the baseline. "
    "Set EMBEDDING_PROVIDER and RERANK_PROVIDER to voyage, or pass --allow-free-models for a local smoke run."
)


def main(arguments: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Score retrieval strategies against the golden set.")
    parser.add_argument("--user", type=UUID, required=True)
    parser.add_argument("--golden", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--corpus", type=Path)
    parser.add_argument("--split", choices=["dev", "test"], default="dev")
    parser.add_argument("--strategies", nargs="+", choices=STRATEGIES, default=list(STRATEGIES))
    parser.add_argument("--results", type=Path, default=RESULTS_DIRECTORY)
    parser.add_argument("--save-baseline", action="store_true")
    parser.add_argument("--trace", action="store_true")
    parser.add_argument("--allow-free-models", action="store_true")
    options = parser.parse_args(arguments)

    settings.tracing_enabled = options.trace
    langfuse = tracing.start_tracing()

    rows = read_golden(options.golden)
    try:
        dataset_items = None
        if options.trace:
            dataset_items = copy_golden_set(langfuse, options.golden.name, rows)
        with open_session() as db:
            check_library(db, options.user, choose_corpus(options.golden, options.corpus))
            summary, questions = evaluate(
                db,
                langfuse,
                options.user,
                rows,
                options.split,
                options.strategies,
                options.golden.name,
                dataset_items,
                options.allow_free_models,
            )
    except (DatasetError, EvalError) as error:
        sys.exit(str(error))
    finally:
        langfuse.flush()

    baseline = read_json(options.results / BASELINE_FILE)
    paths = write_results(options.results, summary, questions, options.save_baseline)
    print_report(summary, baseline)
    for path in paths:
        print(f"Saved {path}")


def evaluate(
    db: Session,
    langfuse: Langfuse,
    user_id: UUID,
    rows: list[dict],
    split: str,
    strategies: list[Strategy],
    golden_file: str,
    dataset_items: dict[str, DatasetItem] | None = None,
    allow_free_models: bool = False,
) -> tuple[dict, list[dict]]:
    embedder = get_embedder()
    reranker = get_reranker()
    uses_free_model = embedder.usd_per_million_tokens <= 0 or reranker.usd_per_million_tokens <= 0
    if uses_free_model and not allow_free_models:
        raise EvalError(FREE_MODELS_ERROR)

    in_split = [row for row in rows if row["split"] == split]
    answerable = [row for row in in_split if row["answerable"]]
    if not answerable:
        raise EvalError(f"The {split} split has no answerable questions.")

    try:
        grades = resolve_grades(db, user_id, answerable, embedder.model_name)
    except LabelError as error:
        raise EvalError(str(error)) from None

    run_at = datetime.now(UTC)
    run = EvalRun(
        id=result_name(run_at, golden_file, split),
        split=split,
        golden_file=golden_file,
        embedding_model=embedder.model_name,
        reranker_model=reranker.model_name,
    )
    items = question_items(golden_file, answerable, dataset_items)
    results_by_strategy = {}
    for strategy in strategies:
        results = run_strategy(
            langfuse,
            db,
            user_id,
            strategy,
            run,
            items,
            grades,
        )
        results_by_strategy[strategy] = [results[row["id"]] for row in answerable]

    summary = {
        "run_at": run_at.isoformat(timespec="seconds"),
        "golden_file": golden_file,
        "split": split,
        "embedding_model": embedder.model_name,
        "reranker_model": reranker.model_name,
        "k": K,
        "scored": len(answerable),
        "skipped_unanswerable": len(in_split) - len(answerable),
        **summarize(answerable, results_by_strategy),
    }
    return summary, describe_questions(answerable, results_by_strategy)


def question_items(
    golden_file: str,
    rows: list[dict],
    dataset_items: dict[str, DatasetItem] | None,
) -> list[dict] | list[DatasetItem]:
    name = dataset_name(golden_file)
    local_items = [dataset_item(name, row) for row in rows]
    if dataset_items is None:
        return local_items
    return [dataset_items[item["id"]] for item in local_items]


if __name__ == "__main__":
    main()
