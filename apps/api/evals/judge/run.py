import argparse
import json
import sys
from argparse import Namespace
from collections.abc import Callable
from datetime import UTC, datetime
from decimal import Decimal
from pathlib import Path

from langfuse import Langfuse

from app.core import tracing
from app.core.ai.judges.base import Judge
from app.core.config import settings
from evals.common.experiment import EvalError
from evals.common.report import write_results
from evals.generation.judging import CRITERIA, JudgeSpend, choose_judge, judge_result
from evals.generation.report import print_generation_report, summarize_generation
from evals.retrieval.gate import RESULTS_DIRECTORY

ANSWERS_SUFFIX = "_answers.jsonl"
NOT_AN_ANSWERS_FILE = "{name} isn't a generation answers file. Pass a generation_…_answers.jsonl file."
MISSING_SUMMARY = "{name} is missing. evals.judge reads the split and golden file from it."
NO_PASSAGES = "This answers file has no passages. Re-run evals.generation to make one evals.judge can read."
SPEND_CAP_ERROR = (
    "Judging has spent ${spent:.5f}, which reached --max-usd ${limit}. Pass --criteria or raise --max-usd."
)


def main(arguments: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Judge the answers of a saved generation run again.")
    parser.add_argument("--answers", type=Path, required=True)
    parser.add_argument("--criteria", nargs="+", choices=CRITERIA, default=CRITERIA)
    parser.add_argument("--max-usd", type=Decimal, default=Decimal("2.00"))
    parser.add_argument("--results", type=Path, default=RESULTS_DIRECTORY)
    parser.add_argument("--trace", action="store_true")
    options = parser.parse_args(arguments)

    settings.tracing_enabled = options.trace
    langfuse = tracing.start_tracing()
    try:
        generation_summary = read_generation_summary(options.answers)
        answers = read_answers(options.answers)
        judge = choose_judge()
        summary, verdict_lines = judge_answers(langfuse, judge, answers, options, generation_summary)
    except EvalError as error:
        sys.exit(str(error))
    finally:
        langfuse.flush()

    paths = write_results(options.results, summary, verdict_lines, kind="judge", lines_suffix="verdicts")
    print_generation_report(summary)
    for path in paths:
        print(f"Saved {path}")


def judge_answers(
    langfuse: Langfuse,
    judge: Judge,
    answers: list[dict],
    options: Namespace,
    generation_summary: dict,
) -> tuple[dict, list[dict]]:
    spend = JudgeSpend()

    def check_spend() -> None:
        if spend.total >= options.max_usd:
            raise EvalError(SPEND_CAP_ERROR.format(spent=spend.total, limit=options.max_usd))

    results_by_generator: dict[str, dict[str, dict]] = {}
    verdict_lines = []
    for line in answers:
        for generator, result in line["generators"].items():
            verdicts = judge_one_answer(langfuse, judge, line, result, spend, check_spend, options)
            results_by_generator.setdefault(generator, {})[line["id"]] = {"verdicts": verdicts}
            verdict_lines.extend(describe_verdicts(line["id"], generator, verdicts))

    summary = {
        "run_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "golden_file": generation_summary["golden_file"],
        "split": generation_summary["split"],
        "answers_file": options.answers.name,
        "judge_model": judge.model_name,
        "prompt_versions": sorted({line["prompt_version"] for line in verdict_lines if line["prompt_version"]}),
        "judge_spent_usd": float(spend.total),
        **summarize_generation(answers, results_by_generator),
    }
    return summary, verdict_lines


def judge_one_answer(
    langfuse: Langfuse,
    judge: Judge,
    line: dict,
    result: dict,
    spend: JudgeSpend,
    check_spend: Callable[[], None],
    options: Namespace,
) -> dict[str, dict]:
    def judge_now() -> dict[str, dict]:
        return judge_result(
            judge,
            line,
            line["passages"],
            result["answer"],
            spend,
            check_spend,
            options.criteria,
        )

    trace_id = result.get("trace_id")
    should_trace = options.trace and trace_id is not None
    if not should_trace:
        return judge_now()

    with langfuse.start_as_current_observation(name="judge-answer", trace_context={"trace_id": trace_id}):
        verdicts = judge_now()
    send_scores(langfuse, trace_id, judge.model_name, verdicts)
    return verdicts


def send_scores(langfuse: Langfuse, trace_id: str, judge_model: str, verdicts: dict[str, dict]) -> None:
    for criterion, verdict in verdicts.items():
        if verdict["verdict"] == "error":
            continue
        langfuse.create_score(
            trace_id=trace_id,
            score_id=f"{trace_id}-{criterion}",
            name=criterion,
            value=verdict["verdict"],
            data_type="BOOLEAN",
            comment=verdict["justification"],
            metadata={"judge_model": judge_model, "prompt_version": verdict["prompt_version"]},
        )


def describe_verdicts(question_id: str, generator: str, verdicts: dict[str, dict]) -> list[dict]:
    return [
        {"id": question_id, "generator": generator, "criterion": criterion, **verdict}
        for criterion, verdict in verdicts.items()
    ]


def read_generation_summary(answers_path: Path) -> dict:
    if not answers_path.name.endswith(ANSWERS_SUFFIX):
        raise EvalError(NOT_AN_ANSWERS_FILE.format(name=answers_path.name))
    summary_name = answers_path.name.removesuffix(ANSWERS_SUFFIX) + ".json"
    summary_path = answers_path.with_name(summary_name)
    if not summary_path.exists():
        raise EvalError(MISSING_SUMMARY.format(name=summary_name))
    return json.loads(summary_path.read_text(encoding="utf-8"))


def read_answers(answers_path: Path) -> list[dict]:
    answers = [json.loads(line) for line in answers_path.read_text(encoding="utf-8").splitlines() if line.strip()]
    has_passages = all("passages" in line for line in answers)
    if not has_passages:
        raise EvalError(NO_PASSAGES)
    return answers
