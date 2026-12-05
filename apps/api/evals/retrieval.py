import argparse
import logging
import sys
from datetime import UTC, datetime
from pathlib import Path
from uuid import UUID

from sqlalchemy.orm import Session

from app.core import tracing
from app.core.ai.embeddings.base import get_embedder
from app.core.ai.rerankers.base import get_reranker
from app.core.config import settings
from app.core.db import open_session
from app.features.chat.retrieval import STRATEGIES, Strategy, retrieve
from evals.gate import BASELINE_FILE, RESULTS_DIRECTORY, read_json
from evals.import_golden import DEFAULT_OUTPUT, read_golden
from evals.labels import LabelError, resolve_grades
from evals.metrics import K, score_question
from evals.report import print_report, write_results
from evals.summary import describe_questions, summarize

FREE_MODELS_ERROR = (
    "Retrieval evals run on the paid embedder and reranker, so results compare with the baseline. "
    "Set EMBEDDING_PROVIDER and RERANK_PROVIDER to voyage, or pass --allow-free-models for a local smoke run."
)


class EvalError(Exception):
    pass


class WarningCollector(logging.Handler):
    def __init__(self) -> None:
        super().__init__(level=logging.WARNING)
        self.messages: list[str] = []

    def emit(self, record: logging.LogRecord) -> None:
        self.messages.append(record.getMessage())


def main(arguments: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Score retrieval strategies against the golden set.")
    parser.add_argument("--user", type=UUID, required=True)
    parser.add_argument("--golden", type=Path, default=DEFAULT_OUTPUT)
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
        with open_session() as db:
            summary, questions = evaluate(
                db,
                options.user,
                rows,
                options.split,
                options.strategies,
                options.allow_free_models,
            )
    except EvalError as error:
        sys.exit(str(error))
    finally:
        langfuse.flush()

    summary["golden_file"] = options.golden.name
    baseline = read_json(options.results / BASELINE_FILE)
    paths = write_results(options.results, summary, questions, options.save_baseline)
    print_report(summary, baseline)
    for path in paths:
        print(f"Saved {path}")


def evaluate(
    db: Session,
    user_id: UUID,
    rows: list[dict],
    split: str,
    strategies: list[Strategy],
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

    results_by_strategy = {}
    for strategy in strategies:
        results_by_strategy[strategy] = [
            evaluate_question(db, user_id, row, strategy, grades[row["id"]]) for row in answerable
        ]

    summary = {
        "run_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "split": split,
        "embedding_model": embedder.model_name,
        "reranker_model": reranker.model_name,
        "k": K,
        "scored": len(answerable),
        "skipped_unanswerable": len(in_split) - len(answerable),
        **summarize(answerable, results_by_strategy),
    }
    return summary, describe_questions(answerable, results_by_strategy)


def evaluate_question(db: Session, user_id: UUID, row: dict, strategy: Strategy, grades: dict) -> dict:
    collector = WarningCollector()
    app_logger = logging.getLogger("app")
    app_logger.addHandler(collector)
    try:
        passages, notice = retrieve(db, user_id, row["question"], strategy, K)
    finally:
        app_logger.removeHandler(collector)

    problems = list(collector.messages)
    if notice:
        problems.append(notice)
    if problems:
        raise EvalError(f"{row['id']} with {strategy} failed: {'; '.join(problems)}")

    ranked_ids = [passage.chunk_id for passage in passages]
    top_passages = []
    for passage in passages:
        grade = grades.get(passage.chunk_id, 0)
        top_passages.append({"document": passage.title, "page": passage.location.get("page"), "grade": grade})
    return {"scores": score_question(ranked_ids, grades), "top_5": top_passages}


if __name__ == "__main__":
    main()
