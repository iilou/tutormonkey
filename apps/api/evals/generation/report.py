import json
import shutil
from datetime import datetime
from pathlib import Path

from evals.generation.judging import CRITERIA
from evals.generation.stats import bootstrap_ci

FILE_TIMESTAMP_FORMAT = "%Y-%m-%dT%H%M"
LATEST_FILE = "generation_latest.json"
METRICS = (
    "cited",
    "cut_off",
    "cited_when_unanswerable",
    *CRITERIA,
    "usd_per_1000_answers",
    "seconds",
    "ttft_seconds",
    "output_tokens",
)


def summarize_generation(rows: list[dict], results: dict[str, dict]) -> dict:
    question_values = {row["id"]: measure(results[row["id"]]) for row in rows}
    return {
        "metrics": summarize_metrics(question_values),
        "judge_errors": count_judge_errors(results[row["id"]] for row in rows),
        "question_values": question_values,
    }


def measure(result: dict) -> dict[str, float]:
    values = dict(result.get("checks", {}))
    for criterion, verdict in result.get("verdicts", {}).items():
        is_error = verdict["verdict"] == "error"
        if not is_error:
            values[criterion] = verdict["verdict"]
    if "cost_usd" in result:
        values["usd_per_1000_answers"] = result["cost_usd"] * 1000
    for metric in ("seconds", "ttft_seconds", "output_tokens"):
        values[metric] = result.get(metric)
    return {metric: value for metric, value in values.items() if value is not None}


def count_judge_errors(results) -> dict[str, int]:
    errors = {}
    for result in results:
        for criterion, verdict in result.get("verdicts", {}).items():
            if verdict["verdict"] == "error":
                errors[criterion] = errors.get(criterion, 0) + 1
    return errors


def summarize_metrics(values: dict[str, dict[str, float]]) -> dict[str, dict]:
    intervals = {}
    for metric in METRICS:
        measured = [question[metric] for question in values.values() if metric in question]
        if measured:
            intervals[metric] = bootstrap_ci(measured)
    return intervals


def print_generation_report(summary: dict) -> None:
    rows = []
    for metric, interval in summary["metrics"].items():
        rows.append([metric, format_interval(interval)])
    print(format_table([f"metric ({summary['generator']})", "mean [95% CI]"], rows))
    errors = summary["judge_errors"]
    if errors:
        counts = ", ".join(f"{criterion} {count}" for criterion, count in errors.items())
        print(f"Judge errors (not counted as fails): {counts}")


def describe_answers(
    rows: list[dict],
    generator: str,
    results: dict[str, dict],
    sent_passages: dict[str, list[dict]],
) -> list[dict]:
    answers = []
    for row in rows:
        answers.append(
            {
                "id": row["id"],
                "question": row["question"],
                "answerable": row["answerable"],
                "reference_answer": row["reference_answer"],
                "tags": row["tags"],
                "source": row["source"],
                "passages": sent_passages[row["id"]],
                "generator": generator,
                "result": results[row["id"]],
            }
        )
    return answers


def write_results(directory: Path, summary: dict, answers: list[dict]) -> list[Path]:
    directory.mkdir(parents=True, exist_ok=True)
    run_at = datetime.fromisoformat(summary["run_at"])
    base_name = result_name(run_at, summary["golden_file"], summary["split"])

    summary_path = directory / f"{base_name}.json"
    answers_path = directory / f"{base_name}_answers.jsonl"
    summary_path.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    encoded = [json.dumps(answer, ensure_ascii=False) + "\n" for answer in answers]
    answers_path.write_text("".join(encoded), encoding="utf-8")

    latest_path = directory / LATEST_FILE
    shutil.copyfile(summary_path, latest_path)
    return [summary_path, answers_path, latest_path]


def result_name(run_at: datetime, golden_file: str, split: str) -> str:
    timestamp = run_at.strftime(FILE_TIMESTAMP_FORMAT)
    golden_name = Path(golden_file).stem
    return f"generation_{timestamp}_{golden_name}_{split}"


def format_interval(interval: dict[str, float]) -> str:
    return f"{interval['mean']:.3f} [{interval['low']:.3f}, {interval['high']:.3f}]"


def format_table(header: list[str], rows: list[list[str]]) -> str:
    lines = [format_row(header), format_row(["---"] * len(header))]
    lines.extend(format_row(row) for row in rows)
    return "\n".join(lines)


def format_row(cells: list[str]) -> str:
    return "| " + " | ".join(cells) + " |"
