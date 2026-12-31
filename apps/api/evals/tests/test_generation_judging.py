from decimal import Decimal

import pytest

from evals.generation.judging import judge_reply
from evals.questions.cases import Question
from evals.tests.conftest import QUESTIONS
from tests.fakes import FakeJudge

PASSAGES = [{"source_id": "S1", "text": "Fermentation makes lactate."}]
ANSWER = "Lactate [[S1]]."
SIMPLE = Question.model_validate(QUESTIONS[0])
NOT_COVERED = Question.model_validate(QUESTIONS[4])
PARTLY_COVERED = Question.model_validate(QUESTIONS[5])


def judged(fake: FakeJudge) -> list[str]:
    return [request.criterion for request in fake.requests]


def test_an_answer_with_citations_is_judged_on_facts_faithfulness_and_citations():
    fake = FakeJudge()

    verdicts = judge_reply(fake, SIMPLE, PASSAGES, ANSWER, has_citations=True)

    assert judged(fake) == ["answer_correctness", "faithfulness", "citation_correctness"]
    assert all(verdict.passed for verdict in verdicts.values())
    assert sum(verdict.cost_usd for verdict in verdicts.values()) == Decimal("0.0003")


def test_an_answer_without_citations_skips_the_citation_check():
    fake = FakeJudge()

    judge_reply(fake, SIMPLE, PASSAGES, "Lactate.", has_citations=False)

    assert judged(fake) == ["answer_correctness", "faithfulness"]


@pytest.mark.parametrize(("question", "covered"), [(NOT_COVERED, "nothing"), (PARTLY_COVERED, "part")])
def test_a_question_with_a_gap_is_judged_on_disclosing_it(question: Question, covered: str):
    fake = FakeJudge(verdicts={"gap_disclosure": False})

    verdicts = judge_reply(fake, question, PASSAGES, ANSWER, has_citations=True)

    assert judged(fake) == ["gap_disclosure", "faithfulness", "citation_correctness"]
    assert fake.requests[0].covered == covered
    assert fake.requests[0].reference_answer == question.reference_answer
    assert verdicts["gap_disclosure"].passed is False


def test_a_judge_error_has_no_verdict_but_keeps_its_cost():
    fake = FakeJudge(fail={"faithfulness"})

    verdicts = judge_reply(fake, SIMPLE, PASSAGES, ANSWER, has_citations=False)

    assert verdicts["faithfulness"].passed is None
    assert verdicts["faithfulness"].justification == "Judge is down."
    assert verdicts["answer_correctness"].passed is True
    assert sum(verdict.cost_usd for verdict in verdicts.values()) == Decimal("0.0002")


def test_the_judge_receives_the_passages_the_answer_and_the_reference():
    fake = FakeJudge()

    judge_reply(fake, SIMPLE, PASSAGES, ANSWER, has_citations=False)

    request = fake.requests[0]
    assert request.passages == PASSAGES
    assert request.answer == ANSWER
    assert request.reference_answer == "Reference for cells."
    assert request.covered == "everything"
