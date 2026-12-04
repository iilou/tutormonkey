import json
from pathlib import Path

PRODUCTION_STRATEGY = "hybrid_rerank"
RERANK_NOTE = (
    "Each strategy returns 50 results per question. dense_rerank and hybrid_rerank rerank all 50 candidates "
    "(production reranks 20), so their recall@50 equals dense's and hybrid's by construction."
)


def format_strategy_table(strategies: dict[str, dict[str, float]]) -> str:
    metric_names = list(next(iter(strategies.values())))
    rows = []
    for strategy, scores in strategies.items():
        cells = [f"{scores[name]:.3f}" for name in metric_names]
        rows.append([strategy, *cells])
    return format_table(["strategy", *metric_names], rows)


def format_tag_table(by_tag: dict[str, dict], metric: str) -> str:
    strategies = list(next(iter(by_tag.values()))[metric])
    rows = []
    for tag, summary in by_tag.items():
        cells = [f"{summary[metric][strategy]:.3f}" for strategy in strategies]
        rows.append([tag, str(summary["count"]), *cells])
    return format_table([f"tag ({metric})", "n", *strategies], rows)


def format_table(header: list[str], rows: list[list[str]]) -> str:
    lines = [format_row(header), format_row(["---"] * len(header))]
    lines.extend(format_row(row) for row in rows)
    return "\n".join(lines)


def format_row(cells: list[str]) -> str:
    return "| " + " | ".join(cells) + " |"


def format_misses(questions: list[dict]) -> str:
    never_found = [question["id"] for question in questions if is_missed_by_all(question)]
    lines = [f"Missed by every strategy in the top 50: {join_ids(never_found)}"]

    ran_production = all(PRODUCTION_STRATEGY in question["strategies"] for question in questions)
    if ran_production:
        production_misses = [question["id"] for question in questions if is_missed_in_production(question)]
        lines.append(f"Missed by {PRODUCTION_STRATEGY} in the top 5: {join_ids(production_misses)}")
    return "\n".join(lines)


def is_missed_by_all(question: dict) -> bool:
    results = question["strategies"].values()
    return all(result["scores"]["recall@50"] < 1 for result in results)


def is_missed_in_production(question: dict) -> bool:
    result = question["strategies"][PRODUCTION_STRATEGY]
    return result["scores"]["recall@5"] < 1


def join_ids(ids: list[str]) -> str:
    if not ids:
        return "none"
    return ", ".join(ids)


def write_results(path: Path, results: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(results, indent=2) + "\n", encoding="utf-8")


def write_questions(path: Path, questions: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    lines = [json.dumps(question, ensure_ascii=False) + "\n" for question in questions]
    path.write_text("".join(lines), encoding="utf-8")
