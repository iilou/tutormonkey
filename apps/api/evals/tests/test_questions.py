import re
from collections import Counter
from collections.abc import Iterable

import pypdfium2 as pdfium
import pytest
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE

from evals.documents.build import OUTPUT_DIRECTORY
from evals.documents.columns import COLUMN_WIDTH, COLUMNS, GUTTER, MARGIN
from evals.documents.plan import CHAPTERS, DECKS, Kind
from evals.questions.cases import QUESTIONS_FILE, Category, Figure, Page, Question, Quote, read_questions
from evals.retrieval.matching import split_words

DOCUMENTS = sorted(source.file_name for source in (*CHAPTERS, *DECKS))
PER_DOCUMENT = {
    Category.SIMPLE: 3,
    Category.MEMORY: 3,
    Category.DIAGRAM: 2,
    Category.MULTI_HOP: 2,
    Category.NO_ANSWER: 2,
    Category.PARTLY_COVERED: 1,
}
FACTS_NEEDED = {
    Category.SIMPLE: 1,
    Category.MEMORY: 1,
    Category.DIAGRAM: 1,
    Category.MULTI_HOP: 2,
    Category.NO_ANSWER: 0,
    Category.PARTLY_COVERED: 1,
}
QUESTIONS = read_questions(QUESTIONS_FILE)


def of(category: Category) -> list[Question]:
    return [question for question in QUESTIONS if question.category == category]


def answer_pages(question: Question) -> list[Page]:
    return [evidence for fact in question.facts for evidence in fact]


def all_evidence(question: Question) -> list[Page]:
    return [*answer_pages(question), *question.supporting]


def read_columns(page: pdfium.PdfPage) -> str:
    text = page.get_textpage()
    lefts = [MARGIN + column * (COLUMN_WIDTH + GUTTER) for column in range(COLUMNS)]
    return "\n".join(
        text.get_text_bounded(left=left - GUTTER / 3, right=left + COLUMN_WIDTH + GUTTER / 3) for left in lefts
    )


def read_slide(slide) -> str:
    notes = slide.notes_slide.notes_text_frame if slide.has_notes_slide else None
    return "\n".join([read_shapes(slide.shapes), notes.text if notes else ""])


def read_shapes(shapes) -> str:
    texts = []
    for shape in shapes:
        if shape.shape_type == MSO_SHAPE_TYPE.GROUP:
            texts.append(read_shapes(shape.shapes))
        elif shape.has_text_frame:
            texts.append(shape.text_frame.text)
    return "\n".join(texts)


def read_stored_pages() -> dict[str, list[str]]:
    pages = {}
    for chapter in CHAPTERS:
        if chapter.kind in (Kind.CLEAN, Kind.COLUMNS):
            read = read_columns if chapter.kind == Kind.COLUMNS else lambda page: page.get_textpage().get_text_bounded()
            pages[chapter.file_name] = [read(page) for page in pdfium.PdfDocument(OUTPUT_DIRECTORY / chapter.file_name)]
    for deck in DECKS:
        pages[deck.file_name] = [read_slide(slide) for slide in Presentation(OUTPUT_DIRECTORY / deck.file_name).slides]
    return pages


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
    assert len(QUESTIONS) == 130
    assert len(set(ids(QUESTIONS))) == 130
    assert len({question.question for question in QUESTIONS}) == 130


@pytest.mark.parametrize("document", DOCUMENTS)
def test_every_document_has_the_same_mix_of_questions(document: str):
    mix = Counter(question.category for question in QUESTIONS if question.opened.document == document)

    assert mix == PER_DOCUMENT


def test_every_page_named_exists(page_counts: dict[str, int]):
    missing = [
        (question.id, page)
        for question in QUESTIONS
        for page in (question.opened, *all_evidence(question))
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


def test_each_category_needs_the_right_number_of_facts():
    wrong = [question for question in QUESTIONS if len(question.facts) != FACTS_NEEDED[question.category]]
    empty = [question for question in QUESTIONS if not all(question.facts)]
    repeated = [question for question in QUESTIONS if len(set(all_evidence(question))) != len(all_evidence(question))]

    assert (ids(wrong), ids(empty), ids(repeated)) == ([], [], [])


def test_every_quote_is_on_its_page_in_the_files_with_stored_text():
    pages = {
        name: [f" {' '.join(split_words(text))} " for text in texts] for name, texts in read_stored_pages().items()
    }
    quotes = [
        (question.id, evidence)
        for question in QUESTIONS
        for evidence in all_evidence(question)
        if isinstance(evidence, Quote) and evidence.document in pages
    ]
    missing = [
        (question_id, quote.quote)
        for question_id, quote in quotes
        if f" {' '.join(split_words(quote.quote))} " not in pages[quote.document][quote.page - 1]
    ]

    assert len(quotes) > 100
    assert missing == []


def test_diagram_questions_are_answered_by_a_figure_with_its_number_in_pdfs():
    evidence = [(question.id, item) for question in of(Category.DIAGRAM) for item in answer_pages(question)]

    assert [name for name, item in evidence if not isinstance(item, Figure)] == []
    assert [name for name, item in evidence if (item.figure is None) != item.document.endswith(".pptx")] == []


def test_the_open_page_never_holds_the_answer_outside_memory_questions():
    given_away = [
        question
        for question in QUESTIONS
        if question.category != Category.MEMORY
        and (question.opened.document, question.opened.page)
        in {(evidence.document, evidence.page) for evidence in answer_pages(question)}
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
        if min(abs(first.page - second.page) for first in question.facts[0] for second in question.facts[1]) < 3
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
