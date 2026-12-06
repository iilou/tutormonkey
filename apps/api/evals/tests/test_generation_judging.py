from decimal import Decimal

import pytest

from evals.common.experiment import EvalError
from evals.generation.judging import CRITERIA, JudgeSpend, judge_result
from tests.fakes import FakeJudge

PASSAGES = [{"source_id": "S1", "text": "Orchids are zygomorphic."}]
ANSWER = "Orchids are zygomorphic [[S1]]."


def golden_row(answerable: bool = True) -> dict:
    return {
        "question": "What shape are orchids?",
        "answerable": answerable,
        "reference_answer": "Zygomorphic.",
    }


def judge(judge: FakeJudge, row: dict | None = None, spend: JudgeSpend | None = None, **options) -> dict:
    return judge_result(
        judge,
        row or golden_row(),
        PASSAGES,
        ANSWER,
        spend or JudgeSpend(),
        options.pop("check_spend", lambda: None),
        **options,
    )


def judged_criteria(fake: FakeJudge) -> list[str]:
    return [request.criterion for request in fake.requests]


def test_an_answerable_row_is_judged_on_all_four_criteria_refusal_first():
    fake = FakeJudge()
    spend = JudgeSpend()

    verdicts = judge(fake, spend=spend)

    assert judged_criteria(fake) == CRITERIA
    assert CRITERIA[0] == "refusal_correctness"
    assert {verdict["verdict"] for verdict in verdicts.values()} == {1}
    assert verdicts["faithfulness"]["prompt_version"] == "judge-faithfulness-v1"
    assert spend.total == Decimal("0.0004")


def test_an_unanswerable_row_is_judged_on_refusal_and_faithfulness_only():
    fake = FakeJudge()

    verdicts = judge(fake, row=golden_row(answerable=False))

    assert set(verdicts) == {"refusal_correctness", "faithfulness"}


def test_a_refusal_on_an_answerable_row_skips_citation_correctness():
    fake = FakeJudge(verdicts={"refusal_correctness": False})

    verdicts = judge(fake)

    assert verdicts["refusal_correctness"]["verdict"] == 0
    assert "citation_correctness" not in verdicts
    assert "answer_correctness" in verdicts


def test_a_refusal_error_skips_citation_correctness_and_still_counts_its_cost():
    fake = FakeJudge(fail={"refusal_correctness"})
    spend = JudgeSpend()

    verdicts = judge(fake, spend=spend)

    assert verdicts["refusal_correctness"]["verdict"] == "error"
    assert "citation_correctness" not in verdicts
    assert spend.total == Decimal("0.0003")


def test_a_judge_error_is_recorded_and_the_other_criteria_still_run():
    fake = FakeJudge(fail={"faithfulness"})

    verdicts = judge(fake)

    assert verdicts["faithfulness"]["verdict"] == "error"
    assert verdicts["faithfulness"]["justification"] == "Judge is down."
    assert judged_criteria(fake) == CRITERIA


def test_the_spend_check_runs_before_each_call():
    fake = FakeJudge()
    checks = []

    def check_spend() -> None:
        checks.append(1)
        if len(checks) == 3:
            raise EvalError("Over --max-usd.")

    with pytest.raises(EvalError):
        judge(fake, check_spend=check_spend)

    assert len(fake.requests) == 2


def test_choosing_citation_correctness_also_runs_refusal():
    fake = FakeJudge()

    judge(fake, criteria=["citation_correctness"])

    assert judged_criteria(fake) == ["refusal_correctness", "citation_correctness"]


def test_the_judge_receives_the_sent_passages_and_the_reference_answer():
    fake = FakeJudge()

    judge(fake)

    request = fake.requests[0]
    assert request.passages == PASSAGES
    assert request.answer == ANSWER
    assert request.reference_answer == "Zygomorphic."
    assert request.answerable is True
