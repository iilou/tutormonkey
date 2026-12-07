import json
import shutil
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


def write_results(
    directory: Path,
    summary: dict,
    lines: list[dict],
    kind: str,
    lines_suffix: str,
) -> list[Path]:
    directory.mkdir(parents=True, exist_ok=True)
    run_at = datetime.fromisoformat(summary["run_at"])
    base_name = result_name(run_at, summary["golden_file"], summary["split"], kind=kind)

    summary_path = directory / f"{base_name}.json"
    lines_path = directory / f"{base_name}_{lines_suffix}.jsonl"
    summary_path.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    encoded = [json.dumps(line, ensure_ascii=False) + "\n" for line in lines]
    lines_path.write_text("".join(encoded), encoding="utf-8")

    latest_path = directory / f"{kind}_latest.json"
    shutil.copyfile(summary_path, latest_path)
    return [summary_path, lines_path, latest_path]
