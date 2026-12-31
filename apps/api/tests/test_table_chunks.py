import pytest

from app.features.indexing.chunking import CHUNK_SIZE, chunk_pages
from app.features.indexing.parsers.pages import Block, Page, TableBlock, TextBlock

HEADER = "Table 1 Sugars\nName | Kind"


def chunk_texts(*blocks: Block) -> list[str]:
    return [chunk.text for chunk in chunk_pages([Page(3, list(blocks))], "pdf")]


def test_a_table_that_fits_is_one_chunk_apart_from_the_text_around_it():
    table = TableBlock(HEADER, ["Glucose | Monosaccharide", "Lactose | Disaccharide"])

    chunks = chunk_pages([Page(3, [TextBlock("Before"), TextBlock("it"), table, TextBlock("After")])], "pdf")

    assert [chunk.text for chunk in chunks] == [
        "Before\nit",
        "Table 1 Sugars\nName | Kind\nGlucose | Monosaccharide\nLactose | Disaccharide",
        "After",
    ]
    assert {chunk.location["page"] for chunk in chunks} == {3}


def test_a_long_table_is_split_between_rows_and_repeats_its_header():
    rows = [f"Sugar {number} | {'long description ' * 5}".strip() for number in range(40)]

    texts = chunk_texts(TableBlock(HEADER, rows))

    assert len(texts) > 1
    assert all(text.startswith(f"{HEADER}\n") for text in texts)
    assert all(len(text) <= CHUNK_SIZE for text in texts)
    assert [row for text in texts for row in text.removeprefix(f"{HEADER}\n").split("\n")] == rows


def test_a_row_longer_than_a_chunk_is_split_and_keeps_the_header():
    words = [f"word{number}" for number in range(400)]

    texts = chunk_texts(TableBlock(HEADER, ["Short | row", " ".join(words)]))

    assert all(text.startswith(HEADER) and len(text) <= CHUNK_SIZE for text in texts)
    assert set(words) <= set(" ".join(texts).split())


def test_a_table_with_a_huge_header_is_cut_like_text():
    header = " ".join(f"heading{number}" for number in range(200))

    texts = chunk_texts(TableBlock(header, ["last | row"]))

    assert all(len(text) <= CHUNK_SIZE for text in texts)
    assert texts[-1].endswith("last | row")


@pytest.mark.parametrize(("header", "expected"), [("", []), ("Table 2 Empty", ["Table 2 Empty"])])
def test_a_table_without_rows_keeps_only_its_caption(header, expected):
    assert chunk_texts(TableBlock(header, [])) == expected
