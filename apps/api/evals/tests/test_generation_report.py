import json

from evals.common.report import write_results
from evals.generation.report import measure, print_generation_report, summarize_generation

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


def results_by_generator() -> dict[str, dict[str, dict]]:
    return {
        "luna": {
            "q001": result(True, 0.0004, 0.5),
            "q002": result(False, 0.0004, None),
            "q003": result(False, 0.0002, 0.5, answerable=False),
        },
        "haiku": {
            "q001": result(True, 0.0006, 0.3),
            "q002": result(True, 0.0006, 0.3),
            "q003": result(True, 0.0004, 0.3, answerable=False),
        },
    }


def test_each_metric_is_averaged_over_the_rows_that_have_it():
    summary = summarize_generation(ROWS, results_by_generator())

    luna = summary["generators"]["luna"]
    assert luna["cited"]["mean"] == 0.5
    assert luna["cited_when_unanswerable"]["mean"] == 0.0
    assert luna["ttft_seconds"]["mean"] == 0.5
    assert luna["usd_per_1000_answers"]["mean"] == round((0.4 + 0.4 + 0.2) / 3, 4)


def test_the_second_generator_is_compared_with_the_first_on_shared_questions():
    summary = summarize_generation(ROWS, results_by_generator())

    paired = summary["paired"]
    assert (paired["first"], paired["second"]) == ("luna", "haiku")
    assert paired["difference"]["cited"]["mean"] == 0.5
    assert paired["difference"]["cited"]["questions"] == 2
    assert paired["difference"]["ttft_seconds"]["questions"] == 2
    assert paired["difference"]["usd_per_1000_answers"]["mean"] == 0.2


def verdict(value: int | str) -> dict:
    return {"verdict": value, "justification": "Checked.", "prompt_version": "judge-x-v1", "cost_usd": 0.0001}


def test_a_result_with_only_verdicts_is_measured_without_its_errors():
    result = {"verdicts": {"faithfulness": verdict(1), "answer_correctness": verdict("error")}}

    assert measure(result) == {"faithfulness": 1}


def test_judge_errors_are_counted_per_generator_and_criterion(capsys):
    results = results_by_generator()
    results["luna"]["q001"]["verdicts"] = {"faithfulness": verdict("error")}
    results["luna"]["q002"]["verdicts"] = {"faithfulness": verdict(0)}
    results["haiku"]["q001"]["verdicts"] = {"faithfulness": verdict(1)}

    summary = summarize_generation(ROWS, results)
    print_generation_report(summary)

    assert summary["judge_errors"] == {"luna": {"faithfulness": 1}, "haiku": {}}
    assert summary["generators"]["luna"]["faithfulness"]["mean"] == 0.0
    assert "luna: faithfulness 1" in capsys.readouterr().out


def test_one_generator_has_no_comparison():
    summary = summarize_generation(ROWS, {"luna": results_by_generator()["luna"]})

    assert summary["paired"] is None


def test_the_report_has_a_row_per_generator_and_the_paired_difference(capsys):
    summary = summarize_generation(ROWS, results_by_generator())

    print_generation_report(summary)

    output = capsys.readouterr().out
    assert "| luna | 0.500 [0.000, 1.000]" in output
    assert "| usd_per_1000_answers | +0.200" in output
    assert "haiku - luna" in output
    output.encode("cp1252")


def test_results_are_written_as_summary_answers_and_latest(tmp_path):
    summary = {
        "run_at": "2026-12-06T10:00:00+00:00",
        "golden_file": "golden_v2.jsonl",
        "split": "dev",
        **summarize_generation(ROWS, results_by_generator()),
    }
    answers = [{"id": "q001", "generators": {}}]

    paths = write_results(tmp_path, summary, answers, kind="generation", lines_suffix="answers")

    names = sorted(path.name for path in paths)
    assert names == [
        "generation_2026-12-06T1000_golden_v2_dev.json",
        "generation_2026-12-06T1000_golden_v2_dev_answers.jsonl",
        "generation_latest.json",
    ]
    latest = json.loads((tmp_path / "generation_latest.json").read_text(encoding="utf-8"))
    assert latest["split"] == "dev"
