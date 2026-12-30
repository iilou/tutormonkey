import pytest

from evals.chat.results import Result, Verdict
from evals.chat.scoring import (
    CATEGORY_GROUPS,
    DISTANCE_GROUPS,
    KIND_GROUPS,
    TOTAL_GROUPS,
    count,
    fail,
    has_every_page,
    is_answerable,
)
from evals.questions.cases import QUESTIONS_FILE, Page, Question, read_questions
from evals.tests.conftest import CELLS, DECK, QUESTIONS

ANSWERABLE = [question for question in read_questions(QUESTIONS_FILE) if is_answerable(question)]


def page(number: int, document: str = CELLS) -> Page:
    return Page(document=document, page=number)


def size(group) -> int:
    return sum(group.holds(question) for question in ANSWERABLE)


@pytest.mark.parametrize(
    ("found", "expected"),
    [
        ({page(2), page(9)}, True),
        ({page(3)}, True),
        ({page(4)}, False),
        ({page(2, DECK)}, False),
        (set(), False),
    ],
)
def test_one_needed_page_is_found_through_any_page_that_gives_the_fact(found, expected):
    assert has_every_page([[page(2), page(3)]], found) is expected


@pytest.mark.parametrize(
    ("found", "expected"),
    [
        ({page(2), page(7, DECK)}, True),
        ({page(3), page(7, DECK)}, True),
        ({page(2), page(3)}, False),
        ({page(7, DECK)}, False),
    ],
)
def test_two_needed_pages_must_both_be_found(found, expected):
    assert has_every_page([[page(2), page(3)], [page(7, DECK)]], found) is expected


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


def test_a_failed_question_is_wrong_on_every_score_it_has():
    simple, *_, no_answer = [Question.model_validate(question) for question in QUESTIONS]

    failed = fail(simple, "Broken.")
    assert (failed.page_found, failed.is_correct) == (False, False)
    failed = fail(no_answer, "Broken.")
    assert (failed.page_found, failed.is_correct) == (None, False)


@pytest.mark.parametrize("passed", [True, False, None])
def test_a_no_answer_question_is_scored_on_its_refusal(passed):
    verdict = Verdict(passed=passed, justification="", cost_usd=0)
    result = Result(id="q", page_found=None, verdicts={"refusal_correctness": verdict})

    assert result.is_correct is passed


def test_unjudged_answers_are_left_out_of_the_count():
    score = count([True, False, None, True])

    assert (score.passed, score.total) == (2, 3)
