import argparse
import sys
from datetime import UTC, datetime
from pathlib import Path
from uuid import UUID

from sqlalchemy.orm import Session

from app.core.ai.embeddings import Embedder, get_embedder
from app.core.ai.rerankers import Reranker, get_reranker
from app.core.db import open_session
from app.features.chat.query_log import QueryTrace
from app.features.chat.retrieval import STRATEGIES, Strategy, retrieve
from app.features.chat.schemas import LibraryPassage
from evals.labels import covered_evidence, find_unresolved_evidence, read_golden
from evals.metrics import first_hit_ranks, mean, mean_scores, score_question
from evals.report import (
    RERANK_NOTE,
    format_misses,
    format_strategy_table,
    format_tag_table,
    write_questions,
    write_results,
)

EVALS_DIRECTORY = Path(__file__).resolve().parent
DEFAULT_GOLDEN = EVALS_DIRECTORY / "golden" / "golden_v1.jsonl"
RESULTS_DIRECTORY = EVALS_DIRECTORY / "results"
RETRIEVAL_LIMIT = 50
TAG_METRIC = "recall@5"
TOP_PASSAGES = 5
FILE_TIMESTAMP_FORMAT = "%Y-%m-%dT%H%M"
FREE_MODELS_ERROR = (
    "Retrieval evals only run on the paid embedder and reranker. "
    "Run with ENVIRONMENT=production and set EMBEDDING_DAILY_LIMIT_USD and RERANK_DAILY_LIMIT_USD above 0."
)


class EvalError(Exception):
    pass


def main(arguments: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Score every retrieval strategy against the golden set.")
    parser.add_argument("--user", type=UUID, required=True)
    parser.add_argument("--golden", type=Path, default=DEFAULT_GOLDEN)
    parser.add_argument("--strategies", nargs="+", choices=STRATEGIES, default=list(STRATEGIES))
    options = parser.parse_args(arguments)

    rows = read_golden(options.golden)
    try:
        with open_session() as db:
            summary, questions = evaluate(db, options.user, rows, options.strategies)
    except EvalError as error:
        sys.exit(str(error))

    summary["golden_file"] = options.golden.name
    timestamp = datetime.fromisoformat(summary["run_at"]).strftime(FILE_TIMESTAMP_FORMAT)
    base_name = f"retrieval_{timestamp}_{options.golden.stem}"
    summary_path = RESULTS_DIRECTORY / f"{base_name}.json"
    questions_path = RESULTS_DIRECTORY / f"{base_name}_questions.jsonl"
    write_results(summary_path, summary)
    write_questions(questions_path, questions)

    print(format_strategy_table(summary["strategies"]))
    print()
    print(format_tag_table(summary["by_tag"], TAG_METRIC))
    print()
    print(format_misses(questions))
    print()
    print(RERANK_NOTE)
    print(f"Saved {summary_path}")
    print(f"Saved {questions_path}")


def evaluate(
    db: Session,
    user_id: UUID,
    rows: list[dict],
    strategies: list[Strategy],
) -> tuple[dict, list[dict]]:
    embedder = get_embedder()
    reranker = get_reranker()
    check_models_are_paid(embedder, reranker)

    answerable = [row for row in rows if row["answerable"]]
    if not answerable:
        raise EvalError("The golden set has no answerable rows.")

    unresolved = find_unresolved_evidence(db, user_id, answerable, embedder.model_name)
    if unresolved:
        listing = "\n".join(unresolved)
        raise EvalError(f"These evidence quotes match no chunk in the user's library:\n{listing}")

    results_by_strategy = {}
    for strategy in strategies:
        results_by_strategy[strategy] = [evaluate_question(db, user_id, row, strategy) for row in answerable]

    scores_by_strategy = {}
    for strategy, results in results_by_strategy.items():
        scores_by_strategy[strategy] = [result["scores"] for result in results]

    summary = {
        "run_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "embedding_model": embedder.model_name,
        "reranker_model": reranker.model_name,
        "limit": RETRIEVAL_LIMIT,
        "scored": len(answerable),
        "skipped_unanswerable": len(rows) - len(answerable),
        "strategies": {strategy: mean_scores(scores) for strategy, scores in scores_by_strategy.items()},
        "by_tag": summarize_by_tag(answerable, scores_by_strategy),
    }
    questions = describe_questions(answerable, results_by_strategy)
    return summary, questions


def check_models_are_paid(embedder: Embedder, reranker: Reranker) -> None:
    is_embedder_free = embedder.usd_per_million_tokens <= 0
    is_reranker_free = reranker.usd_per_million_tokens <= 0
    if is_embedder_free or is_reranker_free:
        raise EvalError(FREE_MODELS_ERROR)


def evaluate_question(db: Session, user_id: UUID, row: dict, strategy: Strategy) -> dict:
    passages = retrieve_or_fail(db, user_id, row, strategy)
    coverage = [covered_evidence(passage, row["evidence"]) for passage in passages]
    evidence_count = len(row["evidence"])
    top_passages = zip(passages[:TOP_PASSAGES], coverage, strict=False)
    return {
        "evidence_ranks": first_hit_ranks(coverage, evidence_count),
        "top_5": [describe_passage(passage, covered) for passage, covered in top_passages],
        "scores": score_question(coverage, evidence_count),
    }


def describe_passage(passage: LibraryPassage, covered: set[int]) -> dict:
    return {
        "document": passage.title,
        "page": passage.location.get("page"),
        "relevant": bool(covered),
    }


def retrieve_or_fail(db: Session, user_id: UUID, row: dict, strategy: Strategy) -> list[LibraryPassage]:
    question = row["question"]
    trace = QueryTrace(user_id=user_id, conversation_id=None, question=question)
    passages, notice = retrieve(trace, db, user_id, question, strategy, RETRIEVAL_LIMIT)

    stage_errors = [stage["error"] for stage in trace.stages if stage.get("error")]
    problems = [*trace.errors, *stage_errors]
    if notice:
        problems.append(notice)
    if problems:
        raise EvalError(f"{row['id']} with {strategy} failed: {'; '.join(problems)}")
    return passages


def summarize_by_tag(rows: list[dict], scores_by_strategy: dict[str, list[dict]]) -> dict[str, dict]:
    tags = sorted({tag for row in rows for tag in row["tags"]})
    summary = {}
    for tag in tags:
        positions = [position for position, row in enumerate(rows) if tag in row["tags"]]
        values = {}
        for strategy, scores in scores_by_strategy.items():
            values[strategy] = mean([scores[position][TAG_METRIC] for position in positions])
        summary[tag] = {"count": len(positions), TAG_METRIC: values}
    return summary


def describe_questions(rows: list[dict], results_by_strategy: dict[str, list[dict]]) -> list[dict]:
    questions = []
    for position, row in enumerate(rows):
        results = {strategy: results[position] for strategy, results in results_by_strategy.items()}
        questions.append({"id": row["id"], "question": row["question"], "tags": row["tags"], "strategies": results})
    return questions


if __name__ == "__main__":
    main()
