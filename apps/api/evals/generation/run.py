import argparse
import sys
from argparse import Namespace
from datetime import UTC, datetime
from decimal import Decimal
from pathlib import Path
from uuid import UUID

from langfuse import Langfuse
from langfuse.api import DatasetItem
from sqlalchemy.orm import Session

from app.core import tracing
from app.core.ai.chat.models import ChatModel, find_available_chat_model
from app.core.ai.judges.base import Judge
from app.core.config import settings
from app.core.db import open_session
from app.features.chat.retrieval import RetrievalModels, get_retrieval_models
from evals.generation.answer import GenerationRun, run_generator, spent_by_user
from evals.generation.evidence import EVIDENCE_STRATEGY, describe_sent, gather_evidence
from evals.generation.experiment import EvalError
from evals.generation.judging import JudgeSpend, choose_judge
from evals.generation.library import check_library, choose_corpus
from evals.generation.progress import Progress, resume_hint, resume_progress, start_progress
from evals.generation.report import (
    describe_answers,
    print_generation_report,
    result_name,
    summarize_generation,
    write_results,
)
from evals.loaders.golden import GOLDEN_FILE, DatasetError, copy_golden_set, question_items, read_golden, read_item

RESULTS_DIRECTORY = Path(__file__).resolve().parents[1] / "data" / "results" / "generation"
MAX_USD = Decimal("2.00")
UNAVAILABLE_ERROR = "{model} isn't available. Set its API key and GLOBAL_DAILY_LIMIT_USD, or choose another model."
FREE_MODELS_ERROR = (
    "Generation evals run on paid models, so results compare between runs. These models are free: {models}. "
    "Pass --allow-free-models for a local smoke run."
)


def main(arguments: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Answer the golden set with one model and judge every answer.")
    parser.add_argument("model")
    parser.add_argument("limit", type=int, nargs="?")
    parser.add_argument("--user", type=UUID, required=True)
    parser.add_argument("--split", choices=["dev", "test"], default="dev")
    parser.add_argument("--resume", type=Path)
    parser.add_argument("--allow-free-models", action="store_true")
    options = parser.parse_args(arguments)

    settings.tracing_enabled = True
    settings.personal_credits_enabled = False
    langfuse = tracing.start_tracing()

    rows = read_golden(GOLDEN_FILE)
    progress = None
    retrieval = get_retrieval_models()
    try:
        model = choose_model(options.model, retrieval, options.allow_free_models)
        judge = choose_judge()
        progress = open_progress(options)
        dataset_items = copy_golden_set(langfuse, GOLDEN_FILE.name, rows)
        with open_session() as db:
            check_library(db, options.user, choose_corpus(GOLDEN_FILE))
            summary, answers = evaluate(
                db,
                langfuse,
                options,
                model,
                retrieval,
                judge,
                progress,
                rows,
                dataset_items,
            )
    except (DatasetError, EvalError) as error:
        message = str(error)
        if progress is not None:
            message += resume_hint(progress)
        sys.exit(message)
    finally:
        langfuse.flush()

    paths = write_results(RESULTS_DIRECTORY, summary, answers)
    progress.path.unlink(missing_ok=True)
    print_generation_report(summary)
    for path in paths:
        print(f"Saved {path}")


def evaluate(
    db: Session,
    langfuse: Langfuse,
    options: Namespace,
    model: ChatModel,
    retrieval: RetrievalModels,
    judge: Judge,
    progress: Progress,
    rows: list[dict],
    dataset_items: dict[str, DatasetItem],
) -> tuple[dict, list[dict]]:
    in_split = [row for row in rows if row["split"] == options.split][: options.limit]
    if not in_split:
        raise EvalError(f"The {options.split} split has no questions.")

    spent_before = spent_by_user(db, options.user)
    evidence = gather_evidence(langfuse, db, options.user, retrieval, in_split)
    sent_passages = {question_id: describe_sent(passages) for question_id, passages in evidence.items()}

    run_at = progress.run_at
    run = GenerationRun(
        id=result_name(run_at, GOLDEN_FILE.name, options.split),
        split=options.split,
        golden_file=GOLDEN_FILE.name,
        user_id=options.user,
        max_usd=MAX_USD,
        spent_before=spent_before,
        judge=judge,
        judge_spend=JudgeSpend(),
        progress=progress,
    )
    items = question_items(GOLDEN_FILE.name, in_split, dataset_items)
    finished = dict(progress.done)
    remaining = [item for item in items if read_item(item)[0] not in finished]
    answered_now = {}
    if remaining:
        answered_now = run_generator(
            langfuse,
            db,
            model,
            run,
            remaining,
            {row["id"]: row for row in in_split},
            evidence,
            sent_passages,
        )
    results = {**finished, **answered_now}

    summary = {
        "run_at": run_at.isoformat(timespec="seconds"),
        "golden_file": GOLDEN_FILE.name,
        "split": options.split,
        "generator": model.id,
        "evidence_strategy": EVIDENCE_STRATEGY,
        "embedding_model": retrieval.embedder.model_name,
        "reranker_model": retrieval.reranker.model_name,
        "answered": len(in_split),
        "unanswerable": sum(1 for row in in_split if not row["answerable"]),
        "spent_usd": float(spent_by_user(db, options.user) - spent_before),
        "judge_model": judge.model_name,
        "judge_spent_usd": float(run.judge_spend.total),
        "resumed_from": resumed_from(options),
        **summarize_generation(in_split, results),
    }
    return summary, describe_answers(in_split, model.id, results, sent_passages)


def open_progress(options: Namespace) -> Progress:
    if options.resume is not None:
        return resume_progress(options.resume, GOLDEN_FILE.name, options.split, options.model)
    return start_progress(RESULTS_DIRECTORY, datetime.now(UTC), GOLDEN_FILE.name, options.split, options.model)


def resumed_from(options: Namespace) -> str | None:
    if options.resume is None:
        return None
    return options.resume.name


def choose_model(name: str, retrieval: RetrievalModels, allow_free_models: bool) -> ChatModel:
    model = find_available_chat_model(name)
    if model is None:
        raise EvalError(UNAVAILABLE_ERROR.format(model=name))

    free_models = []
    if model.is_local:
        free_models.append(model.id)
    for retrieval_model in (retrieval.embedder, retrieval.reranker):
        if retrieval_model.usd_per_million_tokens <= 0:
            free_models.append(retrieval_model.model_name)
    if free_models and not allow_free_models:
        raise EvalError(FREE_MODELS_ERROR.format(models=", ".join(free_models)))
    return model


if __name__ == "__main__":
    main()
