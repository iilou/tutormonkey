import json

from evals.generation.report import measure, print_generation_report, summarize_generation, write_results

ROWS = [
    {"id": "q001", "answerable": True},
    {"id": "q002", "answerable": True},
    {"id": "q003", "answerable": False},
]


def result(cited: bool, cost: float, ttft: float | None, answerable: bool = True) -> dict:
    checks = {"cut_off": 0}
    if answerable:
        checks["cited"] = int(cited)
    else:
        checks["cited_when_unanswerable"] = int(cited)
    return {
        "checks": checks,
        "cost_usd": cost,
        "seconds": 2.0,
        "ttft_seconds": ttft,
        "output_tokens": 100,
    }


def results() -> dict[str, dict]:
    return {
        "q001": result(True, 0.0004, 0.5),
        "q002": result(False, 0.0004, None),
        "q003": result(False, 0.0002, 0.5, answerable=False),
    }


def test_each_metric_is_averaged_over_the_rows_that_have_it():
    summary = summarize_generation(ROWS, results())

    metrics = summary["metrics"]
    assert metrics["cited"]["mean"] == 0.5
    assert metrics["cited_when_unanswerable"]["mean"] == 0.0
    assert metrics["ttft_seconds"]["mean"] == 0.5
    assert metrics["usd_per_1000_answers"]["mean"] == round((0.4 + 0.4 + 0.2) / 3, 4)
    assert set(summary["question_values"]) == {"q001", "q002", "q003"}


def verdict(value: int | str) -> dict:
    return {"verdict": value, "justification": "Checked.", "prompt_version": "judge-x-v1", "cost_usd": 0.0001}


def test_a_result_with_only_verdicts_is_measured_without_its_errors():
    result = {"verdicts": {"faithfulness": verdict(1), "answer_correctness": verdict("error")}}

    assert measure(result) == {"faithfulness": 1}


def test_judge_errors_are_counted_per_criterion(capsys):
    answers = results()
    answers["q001"]["verdicts"] = {"faithfulness": verdict("error")}
    answers["q002"]["verdicts"] = {"faithfulness": verdict(0)}

    summary = {"generator": "luna", **summarize_generation(ROWS, answers)}
    print_generation_report(summary)

    assert summary["judge_errors"] == {"faithfulness": 1}
    assert summary["metrics"]["faithfulness"]["mean"] == 0.0
    assert "Judge errors (not counted as fails): faithfulness 1" in capsys.readouterr().out


def test_the_report_has_a_row_per_metric(capsys):
    summary = {"generator": "luna", **summarize_generation(ROWS, results())}

    print_generation_report(summary)

    output = capsys.readouterr().out
    assert "| metric (luna) | mean [95% CI] |" in output
    assert "| cited | 0.500 [0.000, 1.000] |" in output
    output.encode("cp1252")


def test_results_are_written_as_summary_answers_and_latest(tmp_path):
    summary = {
        "run_at": "2026-12-06T10:00:00+00:00",
        "golden_file": "golden_v2.jsonl",
        "split": "dev",
        **summarize_generation(ROWS, results()),
    }
    answers = [{"id": "q001", "result": {}}]

    paths = write_results(tmp_path, summary, answers)

    names = sorted(path.name for path in paths)
    assert names == [
        "generation_2026-12-06T1000_golden_v2_dev.json",
        "generation_2026-12-06T1000_golden_v2_dev_answers.jsonl",
        "generation_latest.json",
    ]
    latest = json.loads((tmp_path / "generation_latest.json").read_text(encoding="utf-8"))
    assert latest["split"] == "dev"
