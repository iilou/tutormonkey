import argparse
import sys
from datetime import UTC, datetime
from uuid import UUID

from langfuse import Langfuse
from langfuse.api import DatasetItem
from sqlalchemy.orm import Session

from app.core import tracing
from app.core.ai.embeddings.base import get_embedder
from app.core.ai.rerankers.base import get_reranker
from app.core.config import settings
from app.core.db import open_session
from app.features.chat.retrieval import STRATEGIES
from evals.loaders.golden import GOLDEN_FILE, DatasetError, copy_golden_set, question_items, read_golden
from evals.retrieval.experiment import EvalError, EvalRun, run_strategy
from evals.retrieval.gate import BASELINE_FILE, RESULTS_DIRECTORY, read_json
from evals.retrieval.labels import LabelError, resolve_grades
from evals.retrieval.library import check_library, choose_corpus
from evals.retrieval.metrics import K
from evals.retrieval.report import print_report, result_name, write_results
from evals.retrieval.summary import describe_questions, summarize

FREE_MODELS_ERROR = (
    "Retrieval evals run on the paid embedder and reranker, so results compare with the baseline. "
    "Set EMBEDDING_PROVIDER and RERANK_PROVIDER to voyage, or pass --allow-free-models for a local smoke run."
)


def main(arguments: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Score every retrieval strategy against the golden set.")
    parser.add_argument("--user", type=UUID, required=True)
    parser.add_argument("--split", choices=["dev", "test"], default="dev")
    parser.add_argument("--save-baseline", action="store_true")
    parser.add_argument("--allow-free-models", action="store_true")
    parser.add_argument("--no-upload", action="store_true", help="Skip Langfuse. Meant for CI.")
    options = parser.parse_args(arguments)

    should_upload = not options.no_upload
    settings.tracing_enabled = should_upload
    settings.personal_credits_enabled = False
    langfuse = tracing.start_tracing()

    rows = read_golden(GOLDEN_FILE)
    try:
        dataset_items = None
        if should_upload:
            dataset_items = copy_golden_set(langfuse, GOLDEN_FILE.name, rows)
        with open_session() as db:
            check_library(db, options.user, choose_corpus(GOLDEN_FILE))
            summary, questions = evaluate(
                db,
                langfuse,
                options.user,
                rows,
                options.split,
                GOLDEN_FILE.name,
                dataset_items,
                options.allow_free_models,
            )
    except (DatasetError, EvalError) as error:
        sys.exit(str(error))
    finally:
        langfuse.flush()

    baseline = read_json(RESULTS_DIRECTORY / BASELINE_FILE)
    paths = write_results(RESULTS_DIRECTORY, summary, questions, options.save_baseline)
    print_report(summary, baseline)
    for path in paths:
        print(f"Saved {path}")


def evaluate(
    db: Session,
    langfuse: Langfuse,
    user_id: UUID,
    rows: list[dict],
    split: str,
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
    for strategy in STRATEGIES:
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


if __name__ == "__main__":
    main()
