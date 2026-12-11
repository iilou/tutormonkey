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
from app.core.ai.embeddings.base import get_embedder
from app.core.ai.judges.base import Judge
from app.core.ai.rerankers.base import get_reranker
from app.core.config import settings
from app.core.db import open_session
from evals.common.corpus import check_library, choose_corpus
from evals.common.experiment import EvalError, read_item
from evals.common.report import result_name, write_results
from evals.generation.answer import GenerationRun, run_generator, spent_by_user
from evals.generation.evidence import EVIDENCE_STRATEGY, describe_sent, gather_evidence
from evals.generation.judging import JudgeSpend, choose_judge
from evals.generation.progress import Progress, resume_hint, resume_progress, start_progress
from evals.generation.report import describe_answers, print_generation_report, summarize_generation
from evals.golden.build import DEFAULT_OUTPUT, read_golden
from evals.golden.langfuse_sync import DatasetError, copy_golden_set
from evals.retrieval.gate import RESULTS_DIRECTORY
from evals.retrieval.run import question_items

DEFAULT_GENERATORS = ["gpt-6-luna", "claude-haiku-5-5"]
UNAVAILABLE_ERROR = "{model} isn't available. Set its API key and CHAT_DAILY_LIMIT_USD, or choose another generator."
FREE_MODELS_ERROR = (
    "Generation evals run on paid models, so results compare between runs. These models are free: {models}. "
    "Pass --allow-free-models for a local smoke run."
)


def main(arguments: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Answer the golden set with each generator and compare them.")
    parser.add_argument("--user", type=UUID, required=True)
    parser.add_argument("--golden", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--corpus", type=Path)
    parser.add_argument("--split", choices=["dev", "test"], default="dev")
    parser.add_argument("--generators", nargs="+", default=DEFAULT_GENERATORS)
    parser.add_argument("--limit", type=int)
    parser.add_argument("--max-usd", type=Decimal, default=Decimal("2.00"))
    parser.add_argument("--results", type=Path, default=RESULTS_DIRECTORY)
    parser.add_argument("--trace", action="store_true")
    parser.add_argument("--allow-free-models", action="store_true")
    parser.add_argument("--no-judge", action="store_true")
    parser.add_argument("--resume", type=Path)
    options = parser.parse_args(arguments)

    settings.tracing_enabled = options.trace
    langfuse = tracing.start_tracing()

    rows = read_golden(options.golden)
    progress = None
    try:
        models = choose_models(options.generators, options.allow_free_models)
        judge = None
        if not options.no_judge:
            judge = choose_judge()
        progress = open_progress(options)
        dataset_items = None
        if options.trace:
            dataset_items = copy_golden_set(langfuse, options.golden.name, rows)
        with open_session() as db:
            check_library(db, options.user, choose_corpus(options.golden, options.corpus))
            summary, answers = evaluate(db, langfuse, options, models, judge, progress, rows, dataset_items)
    except (DatasetError, EvalError) as error:
        message = str(error)
        if progress is not None:
            message += resume_hint(progress)
        sys.exit(message)
    finally:
        langfuse.flush()

    paths = write_results(
        options.results,
        summary,
        answers,
        kind="generation",
        lines_suffix="answers",
    )
    progress.path.unlink(missing_ok=True)
    print_generation_report(summary)
    for path in paths:
        print(f"Saved {path}")


def evaluate(
    db: Session,
    langfuse: Langfuse,
    options: Namespace,
    models: list[ChatModel],
    judge: Judge | None,
    progress: Progress,
    rows: list[dict],
    dataset_items: dict[str, DatasetItem] | None,
) -> tuple[dict, list[dict]]:
    in_split = [row for row in rows if row["split"] == options.split][: options.limit]
    if not in_split:
        raise EvalError(f"The {options.split} split has no questions.")

    spent_before = spent_by_user(db, options.user)
    evidence = gather_evidence(langfuse, db, options.user, in_split)
    sent_passages = {question_id: describe_sent(passages) for question_id, passages in evidence.items()}

    run_at = progress.run_at
    run = GenerationRun(
        id=result_name(run_at, options.golden.name, options.split, kind="generation"),
        split=options.split,
        golden_file=options.golden.name,
        user_id=options.user,
        max_usd=options.max_usd,
        spent_before=spent_before,
        judge=judge,
        judge_spend=JudgeSpend(),
        progress=progress,
    )
    items = question_items(options.golden.name, in_split, dataset_items)
    rows_by_id = {row["id"]: row for row in in_split}
    results_by_generator = {}
    for model in models:
        finished = dict(progress.done.get(model.id, {}))
        remaining = [item for item in items if read_item(item)[0] not in finished]
        answered_now = {}
        if remaining:
            answered_now = run_generator(
                langfuse,
                db,
                model,
                run,
                remaining,
                rows_by_id,
                evidence,
                sent_passages,
            )
        results_by_generator[model.id] = {**finished, **answered_now}

    judge_model = None
    if judge is not None:
        judge_model = judge.model_name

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
        "judge_model": judge_model,
        "judge_spent_usd": float(run.judge_spend.total),
        "resumed_from": resumed_from(options),
        **summarize_generation(in_split, results_by_generator),
    }
    return summary, describe_answers(in_split, results_by_generator, sent_passages)


def open_progress(options: Namespace) -> Progress:
    if options.resume is not None:
        return resume_progress(options.resume, options.golden.name, options.split)
    return start_progress(options.results, datetime.now(UTC), options.golden.name, options.split)


def resumed_from(options: Namespace) -> str | None:
    if options.resume is None:
        return None
    return options.resume.name


def choose_models(names: list[str], allow_free_models: bool) -> list[ChatModel]:
    models = []
    for name in names:
        model = find_available_chat_model(name)
        if model is None:
            raise EvalError(UNAVAILABLE_ERROR.format(model=name))
        models.append(model)

    free_models = [model.id for model in models if model.is_local]
    for retrieval_model in (get_embedder(), get_reranker()):
        if retrieval_model.usd_per_million_tokens <= 0:
            free_models.append(retrieval_model.model_name)
    if free_models and not allow_free_models:
        raise EvalError(FREE_MODELS_ERROR.format(models=", ".join(free_models)))
    return models


if __name__ == "__main__":
    main()
