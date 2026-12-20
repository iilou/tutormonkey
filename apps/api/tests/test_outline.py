import pypdfium2 as pdfium

from app.features.indexing.outline import (
    ACCEPTED_PERCENT,
    HEADING_LINES,
    TITLE_MATCH_PERCENT,
    OutlineEntry,
    check_entry,
    judge_outline,
    read_outline,
    title_words,
)
from tests.pdfs import add_outline, make_pdf, text_stream

NESTED_OUTLINE = [(1, "Vectors", 1), (2, "Dot product", 2), (3, "Angles", 2), (1, "Matrices", 3)]


def three_pages() -> bytes:
    return make_pdf([text_stream("One"), text_stream("Two"), text_stream("Three")])


def outline_of(data: bytes) -> list[OutlineEntry]:
    document = pdfium.PdfDocument(data)
    try:
        return read_outline(document)
    finally:
        document.close()


def pages_reader(pages: dict[int, str]):
    return lambda page_number: pages.get(page_number, "")


def test_read_outline_returns_levels_titles_and_one_based_pages():
    data = add_outline(three_pages(), NESTED_OUTLINE)

    assert outline_of(data) == [OutlineEntry(*entry) for entry in NESTED_OUTLINE]


def test_read_outline_follows_goto_actions():
    data = add_outline(three_pages(), NESTED_OUTLINE, use_actions=True)

    assert outline_of(data) == [OutlineEntry(*entry) for entry in NESTED_OUTLINE]


def test_read_outline_keeps_three_levels():
    entries = [(1, "A", 1), (2, "B", 1), (3, "C", 2), (4, "D", 2), (1, "E", 3)]

    outline = outline_of(add_outline(three_pages(), entries))

    assert [entry.title for entry in outline] == ["A", "B", "C", "E"]


def test_read_outline_drops_out_of_range_and_blank_entries():
    entries = [
        (1, "Far", 99),
        (2, "Child", 2),
        (1, "Before", 0),
        (1, "  ", 1),
        (1, "Nowhere", None),
        (1, " Real ", 3),
    ]

    outline = outline_of(add_outline(three_pages(), entries))

    assert outline == [OutlineEntry(2, "Child", 2), OutlineEntry(1, "Real", 3)]


def test_read_outline_of_pdf_without_bookmarks_is_empty():
    assert outline_of(three_pages()) == []


def test_title_words_strips_numbering_and_label_words():
    assert title_words("Chapter 3: Linear Maps") == ["linear", "maps"]
    assert title_words("Part IV") == []
    assert title_words("1.2 Vectors, and more") == ["vectors", "and", "more"]


def test_title_words_unpacks_ligatures_and_keeps_accents():
    assert title_words("ﬁnite Café") == ["finite", "café"]


def test_check_entry_matches_only_within_the_heading_lines():
    inside = "\n".join(f"filler line {number}" for number in range(HEADING_LINES - 1))
    outside = "\n".join(f"filler line {number}" for number in range(HEADING_LINES))
    pages = {5: f"{inside}\nLinear Maps\nbody", 6: f"{outside}\nInner Products"}
    read_page = pages_reader(pages)

    assert check_entry(OutlineEntry(1, "Linear Maps", 5), read_page, 9) is True
    assert check_entry(OutlineEntry(1, "Inner Products", 6), read_page, 9) is False


def test_check_entry_falls_back_to_next_page():
    pages = {5: "Part Two", 6: "Linear Maps"}

    assert check_entry(OutlineEntry(1, "Linear Maps", 5), pages_reader(pages), 9) is True


def test_check_entry_matches_ligatures_and_case():
    pages = {2: "FINITE FIELDS", 3: "CAFÉ CULTURE"}
    read_page = pages_reader(pages)

    assert check_entry(OutlineEntry(1, "ﬁnite Fields", 2), read_page, 3) is True
    assert check_entry(OutlineEntry(1, "Café culture", 3), read_page, 3) is True


def test_check_entry_cannot_check_textless_pages():
    assert check_entry(OutlineEntry(1, "Linear Maps", 5), pages_reader({}), 9) is None


def test_check_entry_cannot_check_titles_without_words():
    pages = {5: "Chapter 3"}

    assert check_entry(OutlineEntry(1, "Chapter 3", 5), pages_reader(pages), 9) is None


def test_check_entry_needs_enough_of_the_title_words():
    words = [f"word{number}" for number in range(100)]
    entry = OutlineEntry(1, " ".join(words), 1)
    enough = " ".join(words[:TITLE_MATCH_PERCENT])
    too_few = " ".join(words[: TITLE_MATCH_PERCENT - 1])

    assert check_entry(entry, pages_reader({1: enough}), 1) is True
    assert check_entry(entry, pages_reader({1: too_few}), 1) is False


def test_judge_outline_accepts_well_made_book():
    entries = [OutlineEntry(1, "Vectors", 1), OutlineEntry(1, "Matrices", 4), OutlineEntry(1, "Spaces", 7)]
    pages = {1: "Vectors", 4: "Matrices", 7: "Spaces"}

    assert judge_outline(entries, pages_reader(pages), 9) == "accepted"


def test_judge_outline_rejects_offset_bookmarks():
    entries = [OutlineEntry(1, "Vectors", 1), OutlineEntry(1, "Matrices", 4), OutlineEntry(1, "Spaces", 7)]
    pages = {number: "body text" for number in range(1, 10)}
    pages.update({4: "Vectors", 7: "Matrices"})

    assert judge_outline(entries, pages_reader(pages), 9) == "rejected"


def test_judge_outline_needs_enough_matching_top_level_entries():
    count = 100
    entries = [OutlineEntry(1, f"Topic{number}", number) for number in range(1, count + 1)]

    def pages_with(matching: int) -> dict[int, str]:
        return {number: f"Topic{number}" if number <= matching else "unrelated" for number in range(1, count + 2)}

    enough = pages_with(ACCEPTED_PERCENT)
    too_few = pages_with(ACCEPTED_PERCENT - 1)

    assert judge_outline(entries, pages_reader(enough), count + 1) == "accepted"
    assert judge_outline(entries, pages_reader(too_few), count + 1) == "rejected"


def test_judge_outline_needs_two_entries():
    pages = pages_reader({1: "Vectors"})

    assert judge_outline([OutlineEntry(1, "Vectors", 1)], pages, 1) == "missing"
    assert judge_outline([], pages, 1) == "missing"


def test_judge_outline_trusts_scanned_books():
    entries = [OutlineEntry(1, "Vectors", 1), OutlineEntry(1, "Matrices", 4)]

    assert judge_outline(entries, pages_reader({}), 9) == "accepted"


def test_judge_outline_leaves_out_entries_it_cannot_check():
    entries = [
        OutlineEntry(1, "Vectors", 1),
        OutlineEntry(1, "Chapter 2", 3),
        OutlineEntry(1, "Chapter 3", 5),
        OutlineEntry(1, "Chapter 4", 7),
    ]
    pages = {1: "Vectors", 3: "unrelated", 5: "unrelated", 7: "unrelated"}

    assert judge_outline(entries, pages_reader(pages), 9) == "accepted"


def test_judge_outline_ignores_failing_deeper_entries():
    entries = [
        OutlineEntry(1, "Vectors", 1),
        OutlineEntry(2, "Exercises", 2),
        OutlineEntry(1, "Matrices", 4),
        OutlineEntry(2, "Summary", 5),
    ]
    pages = {1: "Vectors", 2: "body", 3: "body", 4: "Matrices", 5: "body", 6: "body"}

    assert judge_outline(entries, pages_reader(pages), 9) == "accepted"


def test_judge_outline_checks_the_shallowest_level_present():
    entries = [OutlineEntry(2, "Vectors", 1), OutlineEntry(2, "Matrices", 4)]
    pages = {number: "body text" for number in range(1, 10)}

    assert judge_outline(entries, pages_reader(pages), 9) == "rejected"
