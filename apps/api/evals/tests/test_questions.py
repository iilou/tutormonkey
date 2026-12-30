import re
from collections import Counter
from collections.abc import Iterable

import pypdfium2 as pdfium
import pytest
from pptx import Presentation

from evals.documents.build import OUTPUT_DIRECTORY
from evals.documents.plan import CHAPTERS, DECKS
from evals.questions.cases import QUESTIONS_FILE, Category, Page, Question, read_questions

DOCUMENTS = sorted(source.file_name for source in (*CHAPTERS, *DECKS))
PER_DOCUMENT = {
    Category.SIMPLE: 3,
    Category.MEMORY: 3,
    Category.DIAGRAM: 2,
    Category.MULTI_HOP: 2,
    Category.NO_ANSWER: 1,
}
PAGES_NEEDED = {
    Category.SIMPLE: 1,
    Category.MEMORY: 1,
    Category.DIAGRAM: 1,
    Category.MULTI_HOP: 2,
    Category.NO_ANSWER: 0,
}
QUESTIONS = read_questions(QUESTIONS_FILE)


def of(category: Category) -> list[Question]:
    return [question for question in QUESTIONS if question.category == category]


def answer_pages(question: Question) -> list[Page]:
    return [page for acceptable in question.pages for page in acceptable]


def ids(questions: Iterable[Question]) -> list[str]:
    return [question.id for question in questions]


def names_a_figure(question: Question) -> bool:
    return re.search(r"\bfig(ure)?\.? \d+\.\d+", question.question) is not None


@pytest.fixture(scope="module")
def page_counts() -> dict[str, int]:
    return {
        name: len(Presentation(str(OUTPUT_DIRECTORY / name)).slides)
        if name.endswith(".pptx")
        else len(pdfium.PdfDocument(OUTPUT_DIRECTORY / name))
        for name in DOCUMENTS
    }


def test_every_question_has_its_own_id_and_wording():
    assert len(QUESTIONS) == 110
    assert len(set(ids(QUESTIONS))) == 110
    assert len({question.question for question in QUESTIONS}) == 110


@pytest.mark.parametrize("document", DOCUMENTS)
def test_every_document_has_the_same_mix_of_questions(document: str):
    mix = Counter(question.category for question in QUESTIONS if question.opened.document == document)

    assert mix == PER_DOCUMENT


def test_every_page_named_exists(page_counts: dict[str, int]):
    missing = [
        (question.id, page)
        for question in QUESTIONS
        for page in (question.opened, *answer_pages(question))
        if not 1 <= page.page <= page_counts[page.document]
    ]

    assert missing == []


def test_every_question_and_turn_has_text():
    texts = [
        text
        for question in QUESTIONS
        for text in (
            question.question,
            question.reference_answer,
            *(part for turn in question.history for part in (turn.question, turn.answer)),
        )
    ]

    assert all(text.strip() for text in texts)


def test_each_category_needs_the_right_number_of_pages():
    wrong = [question for question in QUESTIONS if len(question.pages) != PAGES_NEEDED[question.category]]
    empty = [question for question in QUESTIONS if not all(question.pages)]
    repeated = [question for question in QUESTIONS if len(set(answer_pages(question))) != len(answer_pages(question))]

    assert (ids(wrong), ids(empty), ids(repeated)) == ([], [], [])


def test_the_open_page_never_holds_the_answer_outside_memory_questions():
    given_away = [
        question
        for question in QUESTIONS
        if question.category != Category.MEMORY and question.opened in answer_pages(question)
    ]

    assert ids(given_away) == []


def test_memory_questions_refer_back_the_planned_distances():
    distances = Counter(question.turns_back for question in of(Category.MEMORY))

    assert distances == {1: 10, 3: 10, 5: 5, 10: 5}


@pytest.mark.parametrize("document", DOCUMENTS)
def test_every_document_has_a_near_a_middle_and_a_far_memory_question(document: str):
    near, middle, far = sorted(
        question.turns_back or 0 for question in of(Category.MEMORY) if question.opened.document == document
    )

    assert (near, middle) == (1, 3)
    assert far in (5, 10)


def test_only_memory_questions_have_earlier_turns():
    wrong = [
        question
        for question in QUESTIONS
        if len(question.history) != (question.turns_back or 0)
        or (question.turns_back is not None) != (question.category == Category.MEMORY)
    ]

    assert ids(wrong) == []


def test_half_the_diagram_questions_name_a_figure_and_all_of_those_are_in_pdfs():
    named = [question for question in of(Category.DIAGRAM) if names_a_figure(question)]

    assert len(named) == 10
    assert all(page.document.endswith(".pdf") for question in named for page in answer_pages(question))


def test_diagram_and_simple_questions_are_answered_in_the_open_document():
    elsewhere = [
        question
        for question in (*of(Category.SIMPLE), *of(Category.DIAGRAM))
        if question.opened.document not in {page.document for page in answer_pages(question)}
    ]

    assert ids(elsewhere) == []


def test_half_the_multi_hop_questions_use_two_pages_far_apart_in_one_document():
    inside = [
        question
        for question in of(Category.MULTI_HOP)
        if {page.document for page in answer_pages(question)} == {question.opened.document}
    ]
    too_close = [
        question
        for question in inside
        if min(abs(first.page - second.page) for first in question.pages[0] for second in question.pages[1]) < 3
    ]

    assert len(inside) == 10
    assert ids(too_close) == []


def test_the_other_multi_hop_questions_use_every_document_second_once():
    across = [
        (question.opened.document, documents)
        for question in of(Category.MULTI_HOP)
        if len(documents := {page.document for page in answer_pages(question)}) > 1
    ]
    seconds = [document for opener, documents in across for document in documents - {opener}]

    assert all(len(documents) == 2 for _, documents in across)
    assert sorted(opener for opener, _ in across) == DOCUMENTS
    assert sorted(seconds) == DOCUMENTS
