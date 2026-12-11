import json
from datetime import UTC, datetime
from random import Random
from types import SimpleNamespace

import pytest

from evals.agreement import run as agreement
from evals.tests.conftest import HAIKU, LUNA

EARLY = datetime(2026, 12, 10, 8, tzinfo=UTC)
LATE = datetime(2026, 12, 10, 9, tzinfo=UTC)


def answer_row(question_id: str, verdicts: dict[str, dict[str, int]]) -> dict:
    generators = {}
    for generator, criteria in verdicts.items():
        generators[generator] = {
            "trace_id": f"{question_id}-{generator}",
            "verdicts": {criterion: {"verdict": verdict} for criterion, verdict in criteria.items()},
        }
    return {"id": question_id, "generators": generators}


def label(trace_id: str, criterion: str, value: bool, timestamp=EARLY, kind: str = "trace") -> dict:
    return {
        "subject_kind": kind,
        "trace_id": trace_id,
        "criterion": criterion,
        "value": value,
        "timestamp": timestamp,
    }


def pair(human: bool, judge: bool, trace_id: str = "t1") -> dict:
    return {"human": human, "judge": judge, "trace_id": trace_id}


def test_kappa_is_one_for_perfect_agreement_and_zero_for_chance():
    perfect = [pair(True, True), pair(False, False)]
    chance = [pair(True, True), pair(True, False), pair(False, True), pair(False, False)]

    assert agreement.cohen_kappa(perfect) == 1
    assert agreement.cohen_kappa(chance) == 0


def test_kappa_is_undefined_when_everyone_always_passes():
    assert agreement.cohen_kappa([pair(True, True), pair(True, True)]) is None


def test_kappa_matches_a_worked_example():
    pairs = [pair(True, True)] * 20 + [pair(True, False)] * 5 + [pair(False, True)] * 10 + [pair(False, False)] * 15

    assert agreement.cohen_kappa(pairs) == pytest.approx(0.4)


def test_pairs_use_the_latest_human_label_and_skip_observation_labels():
    answers = [answer_row("q001", {LUNA: {"faithfulness": 1, "answer_correctness": 0}})]
    labels = [
        label(f"q001-{LUNA}", "faithfulness", False, EARLY),
        label(f"q001-{LUNA}", "faithfulness", True, LATE),
        label(f"q001-{LUNA}", "answer_correctness", True, kind="observation"),
    ]

    pairs = agreement.pair_labels(answers, labels)

    assert pairs == [
        {
            "trace_id": f"q001-{LUNA}",
            "question_id": "q001",
            "generator": LUNA,
            "criterion": "faithfulness",
            "judge": True,
            "human": True,
        }
    ]


def test_pairs_skip_judge_errors_and_labels_from_other_runs():
    answers = [answer_row("q001", {LUNA: {"faithfulness": "error"}})]
    labels = [
        label(f"q001-{LUNA}", "faithfulness", True),
        label("some-other-run-trace", "faithfulness", True),
    ]

    assert agreement.pair_labels(answers, labels) == []


def test_the_interval_resamples_whole_traces():
    pairs = [pair(True, True, "a"), pair(False, False, "a"), pair(True, False, "b"), pair(False, False, "c")]

    low, high = agreement.kappa_interval(pairs, Random(0))

    assert -1 <= low <= agreement.cohen_kappa(pairs) <= high <= 1


def score(trace_id: str, name: str, value: bool, kind: str = "trace"):
    return SimpleNamespace(
        subject=SimpleNamespace(kind=kind, id=trace_id),
        name=name,
        value=value,
        timestamp=EARLY,
    )


class FakeScores:
    def __init__(self, pages: list[list]):
        self.pages = pages
        self.requests = []

    def get_many(self, **request):
        self.requests.append(request)
        index = int(request["cursor"] or 0)
        next_cursor = None
        if index + 1 < len(self.pages):
            next_cursor = str(index + 1)
        return SimpleNamespace(data=self.pages[index], meta=SimpleNamespace(cursor=next_cursor))


def test_reports_pooled_and_per_criterion_agreement(tmp_path, monkeypatch, capsys):
    rows = [
        answer_row("q001", {LUNA: {"faithfulness": 1, "answer_correctness": 1}, HAIKU: {"faithfulness": 0}}),
        answer_row("q002", {LUNA: {"faithfulness": 0}}),
    ]
    answers = tmp_path / "answers.jsonl"
    answers.write_text("".join(json.dumps(row) + "\n" for row in rows), encoding="utf-8")
    scores = FakeScores(
        [
            [
                score(f"q001-{LUNA}", "human-faithfulness", True),
                score(f"q001-{LUNA}", "human-answer_correctness", False),
            ],
            [
                score(f"q001-{HAIKU}", "human-faithfulness", False),
                score(f"q002-{LUNA}", "human-faithfulness", True),
            ],
        ]
    )
    langfuse = SimpleNamespace(api=SimpleNamespace(scores=scores))
    monkeypatch.setattr(agreement.tracing, "start_tracing", lambda: langfuse)
    monkeypatch.setattr(agreement.tracing, "should_trace", lambda: True)

    agreement.main(["--answers", str(answers)])

    output = capsys.readouterr().out
    assert len(scores.requests) == 2
    assert all(request["source"] == "ANNOTATION" for request in scores.requests)
    assert "| faithfulness | 3 | 0.667 | 0.400 |" in output
    assert "| answer_correctness | 1 | 0.000 | 0.000 |" in output
    assert "| **pooled** (3 traces) | 4 | 0.500 |" in output
    assert "q001 gpt-6-luna         answer_correctness     human fail, judge pass" in output
    assert "q002 gpt-6-luna         faithfulness           human pass, judge fail" in output


def test_says_so_when_no_label_matches(tmp_path, monkeypatch):
    answers = tmp_path / "answers.jsonl"
    answers.write_text(json.dumps(answer_row("q001", {LUNA: {"faithfulness": 1}})) + "\n", encoding="utf-8")
    langfuse = SimpleNamespace(api=SimpleNamespace(scores=FakeScores([[]])))
    monkeypatch.setattr(agreement.tracing, "start_tracing", lambda: langfuse)
    monkeypatch.setattr(agreement.tracing, "should_trace", lambda: True)

    with pytest.raises(SystemExit, match="No human label"):
        agreement.main(["--answers", str(answers)])
