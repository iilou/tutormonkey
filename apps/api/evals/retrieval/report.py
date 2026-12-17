import json
import shutil
from datetime import datetime
from pathlib import Path

from evals.retrieval.gate import BASELINE_FILE, GATE_METRIC, GATE_STRATEGY, LATEST_FILE
from evals.retrieval.metrics import METRICS
from evals.retrieval.stats import paired_difference

FILE_TIMESTAMP_FORMAT = "%Y-%m-%dT%H%M"


def print_report(summary: dict, baseline: dict | None) -> None:
    print(format_strategy_table(summary["strategies"]))
    print()
    print(format_group_table("tag", summary["by_tag"]))
    print()
    print(format_group_table("source", summary["by_source"]))
    comparison = compare_with_baseline(summary, baseline)
    if comparison:
        print()
        print(comparison)


def format_strategy_table(strategies: dict[str, dict]) -> str:
    rows = []
    for strategy, intervals in strategies.items():
        rows.append([strategy, *[format_interval(intervals[metric]) for metric in METRICS]])
    return format_table(["strategy", *METRICS], rows)


def format_group_table(label: str, groups: dict[str, dict]) -> str:
    strategies = list(next(iter(groups.values()))[GATE_METRIC])
    rows = []
    for name, group in groups.items():
        intervals = [format_interval(group[GATE_METRIC][strategy]) for strategy in strategies]
        rows.append([name, str(group["count"]), *intervals])
    return format_table([f"{label} ({GATE_METRIC})", "n", *strategies], rows)


def compare_with_baseline(summary: dict, baseline: dict | None) -> str | None:
    if baseline is None:
        return None
    current_scores = summary["question_scores"].get(GATE_STRATEGY)
    baseline_scores = baseline.get("question_scores", {}).get(GATE_STRATEGY)
    if current_scores is None or baseline_scores is None:
        return None

    after = {question_id: scores[GATE_METRIC] for question_id, scores in current_scores.items()}
    before = {question_id: scores[GATE_METRIC] for question_id, scores in baseline_scores.items()}
    difference = paired_difference(after, before)
    if difference is None:
        return "The baseline shares no questions with this run."
    return (
        f"{GATE_STRATEGY} {GATE_METRIC} vs baseline: {difference['mean']:+.3f} "
        f"[{difference['low']:+.3f}, {difference['high']:+.3f}] over {difference['questions']} paired questions. "
        "Reported only; the gate uses point estimates."
    )


def write_results(directory: Path, summary: dict, questions: list[dict], save_baseline: bool) -> list[Path]:
    directory.mkdir(parents=True, exist_ok=True)
    run_at = datetime.fromisoformat(summary["run_at"])
    base_name = result_name(run_at, summary["golden_file"], summary["split"])

    summary_path = directory / f"{base_name}.json"
    questions_path = directory / f"{base_name}_questions.jsonl"
    summary_path.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    lines = [json.dumps(question, ensure_ascii=False) + "\n" for question in questions]
    questions_path.write_text("".join(lines), encoding="utf-8")

    latest_path = directory / LATEST_FILE
    shutil.copyfile(summary_path, latest_path)
    paths = [summary_path, questions_path, latest_path]
    if save_baseline:
        baseline_path = directory / BASELINE_FILE
        shutil.copyfile(summary_path, baseline_path)
        paths.append(baseline_path)
    return paths


def result_name(run_at: datetime, golden_file: str, split: str) -> str:
    timestamp = run_at.strftime(FILE_TIMESTAMP_FORMAT)
    golden_name = Path(golden_file).stem
    return f"retrieval_{timestamp}_{golden_name}_{split}"


def format_interval(interval: dict[str, float]) -> str:
    return f"{interval['mean']:.3f} [{interval['low']:.3f}, {interval['high']:.3f}]"


def format_table(header: list[str], rows: list[list[str]]) -> str:
    lines = [format_row(header), format_row(["---"] * len(header))]
    lines.extend(format_row(row) for row in rows)
    return "\n".join(lines)


def format_row(cells: list[str]) -> str:
    return "| " + " | ".join(cells) + " |"
