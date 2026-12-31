import pytest

from evals.chat.results import Result, Verdict
from evals.chat.scoring import (
    CATEGORY_GROUPS,
    DISTANCE_GROUPS,
    KIND_GROUPS,
    TOTAL_GROUPS,
    count,
    is_answerable,
)
from evals.questions.cases import QUESTIONS_FILE, read_questions

ANSWERABLE = [question for question in read_questions(QUESTIONS_FILE) if is_answerable(question)]


def size(group) -> int:
    return sum(group.holds(question) for question in ANSWERABLE)


def test_the_groups_cover_the_hundred_answerable_questions():
    assert [size(group) for group in TOTAL_GROUPS] == [100, 70, 30]
    assert {group.label: size(group) for group in KIND_GROUPS} == {
        "Clean PDF": 40,
        "Slides": 30,
        "Scanned": 10,
        "Scanned and distorted": 10,
        "Three columns": 10,
    }
    assert [size(group) for group in CATEGORY_GROUPS] == [30, 30, 20, 20]


def test_memory_questions_are_split_by_distance():
    assert {group.label: size(group) for group in DISTANCE_GROUPS} == {
        "Memory, 1 turn ago": 10,
        "Memory, 3 turns ago": 10,
        "Memory, 5 turns ago": 5,
        "Memory, 10 turns ago": 5,
    }


def test_a_question_with_a_problem_is_wrong():
    assert Result(id="q", problem="Broken.").is_correct is False


def test_a_question_that_was_only_searched_has_no_answer_score():
    assert Result(id="q").is_correct is None


@pytest.mark.parametrize("passed", [True, False, None])
def test_a_no_answer_question_is_scored_on_its_refusal(passed):
    verdict = Verdict(passed=passed, justification="", cost_usd=0)
    result = Result(id="q", verdicts={"refusal_correctness": verdict})

    assert result.is_correct is passed


def test_unjudged_answers_are_left_out_of_the_count():
    score = count([True, False, None, True])

    assert (score.passed, score.total) == (2, 3)
