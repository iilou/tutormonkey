import json
from pathlib import Path

RERANK_NOTE = (
    "Each strategy returns 50 results per question. hybrid_rerank reranks all 50 hybrid candidates "
    "(production reranks 20), so its recall@50 equals hybrid's by construction."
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


def write_results(path: Path, results: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(results, indent=2) + "\n", encoding="utf-8")
