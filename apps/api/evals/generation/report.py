import json
import shutil
from datetime import datetime
from pathlib import Path

from evals.common.report import format_interval, format_table, result_name
from evals.common.stats import bootstrap_ci, paired_difference

METRICS = (
    "cited",
    "cut_off",
    "cited_when_unanswerable",
    "usd_per_1000_answers",
    "seconds",
    "ttft_seconds",
    "output_tokens",
)
LATEST_FILE = "generation_latest.json"


def summarize_generation(rows: list[dict], results_by_generator: dict[str, dict[str, dict]]) -> dict:
    question_values = {}
    for generator, results in results_by_generator.items():
        question_values[generator] = {row["id"]: measure(results[row["id"]]) for row in rows}

    generators = {}
    for generator, values in question_values.items():
        generators[generator] = summarize_metrics(values)

    return {
        "generators": generators,
        "paired": compare_generators(question_values),
        "question_values": question_values,
    }


def measure(result: dict) -> dict[str, float]:
    values = {
        **result["checks"],
        "usd_per_1000_answers": result["cost_usd"] * 1000,
        "seconds": result["seconds"],
        "ttft_seconds": result["ttft_seconds"],
        "output_tokens": result["output_tokens"],
    }
    return {metric: value for metric, value in values.items() if value is not None}


def summarize_metrics(values: dict[str, dict[str, float]]) -> dict[str, dict]:
    intervals = {}
    for metric in METRICS:
        measured = [question[metric] for question in values.values() if metric in question]
        if measured:
            intervals[metric] = bootstrap_ci(measured)
    return intervals


def compare_generators(question_values: dict[str, dict]) -> dict | None:
    if len(question_values) < 2:
        return None
    first, second = list(question_values)[:2]

    difference = {}
    for metric in METRICS:
        before = metric_by_question(question_values[first], metric)
        after = metric_by_question(question_values[second], metric)
        compared = paired_difference(after, before)
        if compared is not None:
            difference[metric] = compared
    return {"first": first, "second": second, "difference": difference}


def metric_by_question(values: dict[str, dict], metric: str) -> dict[str, float]:
    return {question_id: question[metric] for question_id, question in values.items() if metric in question}


def print_generation_report(summary: dict) -> None:
    print(format_generator_table(summary["generators"]))
    paired = summary["paired"]
    if paired:
        print()
        print(format_paired_table(paired))


def format_generator_table(generators: dict[str, dict]) -> str:
    rows = []
    for generator, intervals in generators.items():
        cells = [format_cell(intervals.get(metric)) for metric in METRICS]
        rows.append([generator, *cells])
    return format_table(["generator", *METRICS], rows)


def format_paired_table(paired: dict) -> str:
    rows = []
    for metric, difference in paired["difference"].items():
        interval = f"{difference['mean']:+.3f} [{difference['low']:+.3f}, {difference['high']:+.3f}]"
        rows.append([metric, interval, str(difference["questions"])])
    header = f"metric ({paired['second']} − {paired['first']})"
    return format_table([header, "difference [95% CI]", "n"], rows)


def format_cell(interval: dict | None) -> str:
    if interval is None:
        return "–"
    return format_interval(interval)


def describe_answers(rows: list[dict], results_by_generator: dict[str, dict[str, dict]]) -> list[dict]:
    answers = []
    for row in rows:
        generators = {generator: results[row["id"]] for generator, results in results_by_generator.items()}
        answers.append(
            {
                "id": row["id"],
                "question": row["question"],
                "answerable": row["answerable"],
                "reference_answer": row["reference_answer"],
                "tags": row["tags"],
                "source": row["source"],
                "generators": generators,
            }
        )
    return answers


def write_generation_results(directory: Path, summary: dict, answers: list[dict]) -> list[Path]:
    directory.mkdir(parents=True, exist_ok=True)
    run_at = datetime.fromisoformat(summary["run_at"])
    base_name = result_name(run_at, summary["golden_file"], summary["split"], kind="generation")

    summary_path = directory / f"{base_name}.json"
    answers_path = directory / f"{base_name}_answers.jsonl"
    summary_path.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    lines = [json.dumps(answer, ensure_ascii=False) + "\n" for answer in answers]
    answers_path.write_text("".join(lines), encoding="utf-8")

    latest_path = directory / LATEST_FILE
    shutil.copyfile(summary_path, latest_path)
    return [summary_path, answers_path, latest_path]
