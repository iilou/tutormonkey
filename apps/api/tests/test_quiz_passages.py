from random import Random
from uuid import UUID

import pytest
from fastapi import HTTPException

from app.core.models import Document
from app.features.quizzes.passages import (
    ChunkSpot,
    PageRange,
    add_chunks,
    list_spots,
    load_passages,
    pick_chunks,
)
from app.features.quizzes.scope import check_pages, find_last_page, is_bare_request
from tests.quizzes import add_document, book_chunks, slide_chunks

RANGE_MESSAGE = "Enter a page range like 400–520."


@pytest.fixture
def book(session, create_user) -> UUID:
    user_id, _ = create_user()
    return add_document(session, user_id, book_chunks(60))


def make_spots(lengths: list[int]) -> list[ChunkSpot]:
    return [ChunkSpot(chunk_index=index, length=length) for index, length in enumerate(lengths)]


def test_picked_chunks_stay_in_range_and_never_repeat(session, book):
    spots = list_spots(session, book, PageRange(20, 30))
    pages_by_index = {}
    for passage in load_passages(session, book, list(range(120))):
        pages_by_index[passage.chunk_index] = passage.location["page"]

    for seed in range(200):
        random = Random(seed)
        used = set()
        while chosen := pick_chunks(spots, used, random):
            chosen = add_chunks(spots, used, chosen, "look_back")
            chosen = add_chunks(spots, used, chosen, "look_ahead")
            pages = {pages_by_index[index] for index in chosen}
            assert pages <= set(range(20, 31))
            assert not used & set(chosen)
            used |= set(chosen)
        assert used == {spot.chunk_index for spot in spots}


def test_the_whole_document_is_in_scope_without_a_range(session, book):
    assert [spot.chunk_index for spot in list_spots(session, book, None)] == list(range(120))


def test_chunks_are_consecutive_and_three_when_possible():
    spots = make_spots([1_200] * 10)

    for seed in range(20):
        first, second, third = pick_chunks(spots, set(), Random(seed))
        assert (second, third) == (first + 1, first + 2)


def test_picks_land_all_over_the_document():
    spots = make_spots([1_200] * 10)

    starts = {pick_chunks(spots, set(), Random(seed))[0] for seed in range(200)}

    assert starts == set(range(8))


def test_smaller_runs_are_used_when_three_are_not_left():
    spots = make_spots([1_200] * 5)

    assert pick_chunks(spots, {0, 3, 4}, Random(0)) == [1, 2]
    assert pick_chunks(spots, {0, 1, 3, 4}, Random(0)) == [2]
    assert pick_chunks(spots, {0, 1, 2, 3, 4}, Random(0)) == []


def test_a_one_page_range_with_one_chunk_works(session, create_user):
    user_id, _ = create_user()
    document_id = add_document(session, user_id, book_chunks(20, chunks_per_page=1))

    spots = list_spots(session, document_id, PageRange(12, 12))

    assert pick_chunks(spots, set(), Random(0)) == [11]


def test_looking_adds_about_1200_characters():
    slides = make_spots([100] * 40)
    dense = make_spots([1_200] * 10)

    assert add_chunks(slides, set(), [20, 21, 22], "look_ahead") == list(range(20, 35))
    assert add_chunks(slides, set(), [20, 21, 22], "look_back") == list(range(8, 23))
    assert add_chunks(dense, set(), [4, 5, 6], "look_ahead") == [4, 5, 6, 7]
    assert add_chunks(dense, set(), [4, 5, 6], "look_back") == [3, 4, 5, 6]


def test_looking_stops_at_used_chunks_and_the_ends():
    spots = make_spots([1_200] * 5)

    assert add_chunks(spots, {3}, [0, 1, 2], "look_ahead") == [0, 1, 2]
    assert add_chunks(spots, set(), [0, 1, 2], "look_back") == [0, 1, 2]
    assert add_chunks(spots, set(), [2, 3, 4], "look_ahead") == [2, 3, 4]


def test_looking_never_passes_6000_characters():
    spots = make_spots([1_200] * 9)

    assert add_chunks(spots, set(), [2, 3, 4, 5, 6], "look_ahead") == [2, 3, 4, 5, 6]


def test_passages_are_numbered_in_reading_order(session, book):
    passages = load_passages(session, book, [42, 40, 41])

    assert [(passage.source_id, passage.chunk_index) for passage in passages] == [("S1", 40), ("S2", 41), ("S3", 42)]
    assert passages[0].location == {"kind": "pdf", "page": 21}
    assert passages[0].text.startswith("Page 21 part 0.")


@pytest.mark.parametrize("prompt", [None, "quiz me", "Quiz me!", "  QUIZ ME. "])
def test_bare_requests(prompt):
    assert is_bare_request(prompt)


@pytest.mark.parametrize("prompt", ["quiz me on page 12", "Quiz me with multiple choice"])
def test_other_prompts_are_not_bare(prompt):
    assert not is_bare_request(prompt)


@pytest.mark.parametrize(
    ("start", "end", "detail"),
    [
        (0, 5, RANGE_MESSAGE),
        (9, 5, RANGE_MESSAGE),
        (61, 70, "The text in this document ends on page 60."),
    ],
)
def test_bad_page_ranges_are_refused(start, end, detail):
    with pytest.raises(HTTPException) as refused:
        check_pages("pdf", 60, start, end)

    assert refused.value.status_code == 422
    assert refused.value.detail == detail


def test_a_long_range_is_shortened():
    assert check_pages("pdf", 60, 50, 99) == PageRange(50, 60)


def test_a_single_page_is_a_range():
    assert check_pages("pdf", 60, 12, 12) == PageRange(12, 12)


@pytest.mark.parametrize("file_type", ["slides", "text"])
def test_page_ranges_need_a_pdf(file_type):
    with pytest.raises(HTTPException) as refused:
        check_pages(file_type, None, 1, 2)

    assert refused.value.status_code == 422
    assert refused.value.detail == "Page ranges only work for PDFs."


def test_the_last_page_is_the_last_one_with_text(session, create_user, book):
    user_id, _ = create_user()
    empty = add_document(session, user_id, [])
    deck = add_document(session, user_id, slide_chunks(3), title="Deck.pptx", file_type="slides")

    assert find_last_page(session, book) == 60
    assert find_last_page(session, empty) is None
    assert find_last_page(session, deck) is None
    assert session.get(Document, deck) is not None
