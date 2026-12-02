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
from evals.metrics import mean, mean_scores, score_question
from evals.report import RERANK_NOTE, format_strategy_table, format_tag_table, write_results

EVALS_DIRECTORY = Path(__file__).resolve().parent
DEFAULT_GOLDEN = EVALS_DIRECTORY / "golden" / "golden_v1.jsonl"
RESULTS_DIRECTORY = EVALS_DIRECTORY / "results"
RETRIEVAL_LIMIT = 50
TAG_METRIC = "recall@5"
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
            results = evaluate(db, options.user, rows, options.strategies)
    except EvalError as error:
        sys.exit(str(error))

    results["golden_file"] = options.golden.name
    run_date = results["run_at"][:10]
    path = RESULTS_DIRECTORY / f"retrieval_{run_date}_{options.golden.stem}.json"
    write_results(path, results)

    print(format_strategy_table(results["strategies"]))
    print()
    print(format_tag_table(results["by_tag"], TAG_METRIC))
    print()
    print(RERANK_NOTE)
    print(f"Saved {path}")


def evaluate(
    db: Session,
    user_id: UUID,
    rows: list[dict],
    strategies: list[Strategy],
) -> dict:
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

    scores_by_strategy = {}
    for strategy in strategies:
        scores_by_strategy[strategy] = [score_row(db, user_id, row, strategy) for row in answerable]

    return {
        "run_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "embedding_model": embedder.model_name,
        "reranker_model": reranker.model_name,
        "limit": RETRIEVAL_LIMIT,
        "scored": len(answerable),
        "skipped_unanswerable": len(rows) - len(answerable),
        "strategies": {strategy: mean_scores(scores) for strategy, scores in scores_by_strategy.items()},
        "by_tag": summarize_by_tag(answerable, scores_by_strategy),
    }


def check_models_are_paid(embedder: Embedder, reranker: Reranker) -> None:
    is_embedder_free = embedder.usd_per_million_tokens <= 0
    is_reranker_free = reranker.usd_per_million_tokens <= 0
    if is_embedder_free or is_reranker_free:
        raise EvalError(FREE_MODELS_ERROR)


def score_row(db: Session, user_id: UUID, row: dict, strategy: Strategy) -> dict[str, float]:
    passages = retrieve_or_fail(db, user_id, row, strategy)
    coverage = [covered_evidence(passage, row["evidence"]) for passage in passages]
    return score_question(coverage, len(row["evidence"]))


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


if __name__ == "__main__":
    main()
