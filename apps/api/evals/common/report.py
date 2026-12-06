from datetime import datetime
from pathlib import Path

FILE_TIMESTAMP_FORMAT = "%Y-%m-%dT%H%M"


def format_interval(interval: dict[str, float]) -> str:
    return f"{interval['mean']:.3f} [{interval['low']:.3f}, {interval['high']:.3f}]"


def format_table(header: list[str], rows: list[list[str]]) -> str:
    lines = [format_row(header), format_row(["---"] * len(header))]
    lines.extend(format_row(row) for row in rows)
    return "\n".join(lines)


def format_row(cells: list[str]) -> str:
    return "| " + " | ".join(cells) + " |"


def result_name(run_at: datetime, golden_file: str, split: str, kind: str = "retrieval") -> str:
    timestamp = run_at.strftime(FILE_TIMESTAMP_FORMAT)
    golden_name = Path(golden_file).stem
    return f"{kind}_{timestamp}_{golden_name}_{split}"
