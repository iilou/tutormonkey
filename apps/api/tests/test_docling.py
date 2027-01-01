from pathlib import Path

import pytest
from docling_core.types.doc import (
    BoundingBox,
    ContentLayer,
    DocItemLabel,
    DoclingDocument,
    ProvenanceItem,
    Size,
    TableCell,
    TableData,
)
from PIL import Image

from app.features.indexing.errors import IndexingError
from app.features.indexing.parsers import docling, rapidocr
from app.features.indexing.parsers.pages import Page, TableBlock, TextBlock
from app.features.indexing.parsers.registry import choose_parser
from tests.chunks import chunk_file
from tests.fakes import FakeOcrEngine
from tests.pdfs import make_pdf, text_stream
from tests.test_ocr import deck_with_picture

SAVED_RESULT = Path(__file__).with_name("docling_result.json")
TEXT = DocItemLabel.TEXT


@pytest.fixture
def use_docling(monkeypatch, test_settings):
    monkeypatch.setattr(test_settings, "pdf_parser", "docling")
    monkeypatch.setattr(test_settings, "slides_parser", "docling")

    def use(document: DoclingDocument) -> None:
        monkeypatch.setattr(docling, "convert_file", lambda data, name: document)

    return use


def at(page: int, start: int = 0, end: int = 0) -> ProvenanceItem:
    return ProvenanceItem(page_no=page, bbox=BoundingBox(l=0, t=0, r=1, b=1), charspan=(start, end))


def blank_pdf(page_count: int) -> bytes:
    return make_pdf([b""] * page_count)


def make_cell(text: str, row: int, column: int, is_header: bool = False, columns: int = 1) -> TableCell:
    return TableCell(
        text=text,
        start_row_offset_idx=row,
        end_row_offset_idx=row + 1,
        start_col_offset_idx=column,
        end_col_offset_idx=column + columns,
        col_span=columns,
        column_header=is_header,
    )


def read_pdf(page_count: int) -> list[Page]:
    return choose_parser("pdf")(blank_pdf(page_count))


def test_empty_pages_keep_their_numbers(use_docling):
    document = DoclingDocument(name="notes")
    document.add_text(TEXT, "One", prov=at(1))
    document.add_text(TEXT, "  ", prov=at(2))
    document.add_text(TEXT, "Three", prov=at(3))
    use_docling(document)

    assert read_pdf(4) == [Page(1, [TextBlock("One")]), Page(2, []), Page(3, [TextBlock("Three")]), Page(4, [])]


def test_a_paragraph_over_two_pages_is_split_where_the_page_ends(use_docling):
    document = DoclingDocument(name="notes")
    item = document.add_text(TEXT, "starts here ends there", prov=at(1, 0, 11))
    item.prov.append(at(2, 12, 22))
    use_docling(document)

    assert [page.text for page in read_pdf(2)] == ["starts here", "ends there"]


def test_page_headers_and_footers_are_left_out(use_docling):
    document = DoclingDocument(name="notes")
    document.add_text(DocItemLabel.PAGE_HEADER, "Chapter 4", prov=at(1), content_layer=ContentLayer.FURNITURE)
    document.add_text(TEXT, "Glycolysis", prov=at(1))
    use_docling(document)

    assert [page.text for page in read_pdf(1)] == ["Glycolysis"]


def test_the_caption_and_labels_of_a_picture_are_kept(use_docling):
    document = DoclingDocument(name="notes")
    document.add_page(1, Size(width=612, height=792))
    caption = document.add_text(DocItemLabel.CAPTION, "Figure 4.4 Energy", prov=at(1))
    picture = document.add_picture(caption=caption, prov=at(1))
    document.add_text(TEXT, "Light energy", prov=at(1), parent=picture)
    use_docling(document)

    assert [page.text for page in read_pdf(1)] == ["Figure 4.4 Energy\nLight energy"]


def test_a_table_keeps_its_caption_and_every_header_row(use_docling):
    cells = [
        make_cell("Sugars", 0, 0, is_header=True, columns=2),
        make_cell("Name", 1, 0, is_header=True),
        make_cell("Kind", 1, 1, is_header=True),
        make_cell("Glucose", 2, 0),
        make_cell("Simple\nsugar", 2, 1),
        make_cell("Lactose", 4, 0),
    ]
    document = DoclingDocument(name="notes")
    caption = document.add_text(DocItemLabel.CAPTION, "Table 1", prov=at(1))
    document.add_table(TableData(table_cells=cells, num_rows=5, num_cols=2), caption=caption, prov=at(1))
    use_docling(document)

    [page] = read_pdf(1)

    assert page.blocks == [
        TableBlock("Table 1\nSugars\nName | Kind", ["Glucose | Simple sugar", "Lactose | "]),
    ]


def test_numbered_list_items_keep_their_numbers(use_docling):
    document = DoclingDocument(name="notes")
    steps = document.add_list_group()
    document.add_list_item("Glycolysis", enumerated=True, marker="1.", parent=steps, prov=at(1))
    document.add_list_item("A side note", parent=steps, prov=at(1))
    use_docling(document)

    assert [page.text for page in read_pdf(1)] == ["1. Glycolysis\nA side note"]


def test_a_saved_result_becomes_pages_of_blocks(use_docling):
    use_docling(DoclingDocument.load_from_json(SAVED_RESULT))

    pages = read_pdf(20)

    assert [page.number for page in pages if page.blocks] == [18, 19, 20]
    assert "Figure 13.12 The reproductive structures of the human male are shown.\nPubic bone" in pages[18].text
    assert "Download this book" not in "".join(page.text for page in pages)
    [table] = [block for block in pages[19].blocks if isinstance(block, TableBlock)]
    assert table.header == "Table 13.1 Male Reproductive Anatomy\nOrgan | Location | Function"
    assert table.rows[0] == "Scrotum | External | Supports testes and regulates their temperature"


def test_a_file_without_readable_text_cannot_be_indexed(use_docling):
    use_docling(DoclingDocument(name="notes"))

    with pytest.raises(IndexingError, match="^No readable text could be found in this file.$"):
        chunk_file(blank_pdf(1), "pdf")


@pytest.mark.parametrize("file_type", ["pdf", "slides"])
def test_an_unreadable_file_never_reaches_docling(use_docling, monkeypatch, file_type):
    use_docling(DoclingDocument(name="notes"))

    def fail(data, name):
        raise AssertionError("Docling was asked to read a broken file.")

    monkeypatch.setattr(docling, "convert_file", fail)

    with pytest.raises(IndexingError, match="couldn't be read"):
        chunk_file(b"not a file", file_type)


def test_a_docling_failure_is_not_reported_as_a_bad_file(use_docling, monkeypatch):
    use_docling(DoclingDocument(name="notes"))

    def fail(data, name):
        raise RuntimeError("The layout model is missing.")

    monkeypatch.setattr(docling, "convert_file", fail)

    with pytest.raises(RuntimeError):
        chunk_file(make_pdf([text_stream("Fine")]), "pdf")


@pytest.mark.parametrize(
    ("file_type", "data", "message"),
    [("pdf", blank_pdf(1), "Page 1 has too much"), ("slides", None, "Slide 1 has too much")],
)
def test_a_page_with_too_much_text_cannot_be_indexed(use_docling, monkeypatch, file_type, data, message):
    monkeypatch.setattr(rapidocr, "load_engine", lambda: FakeOcrEngine([]))
    document = DoclingDocument(name="notes")
    document.add_text(TEXT, "x" * 60_001, prov=at(1))
    use_docling(document)

    with pytest.raises(IndexingError, match=message):
        chunk_file(data or deck_with_picture(Image.new("RGB", (10, 10))), file_type)


def test_slides_get_the_text_in_their_pictures_and_their_notes(use_docling, monkeypatch):
    monkeypatch.setattr(rapidocr, "load_engine", lambda: FakeOcrEngine(["Nucleus", "Ribosome"]))
    document = DoclingDocument(name="deck")
    group = document.add_inline_group()
    for part in ("The ", "animal", " cell"):
        document.add_text(TEXT, part, prov=at(1), parent=group)
    document.add_text(TEXT, "Say this", prov=at(1), content_layer=ContentLayer.NOTES)
    use_docling(document)

    [chunk] = chunk_file(deck_with_picture(Image.new("RGB", (10, 10)), notes="Say this"), "slides")

    assert chunk.text == "The animal cell\nNucleus\nRibosome\n\nNotes:\nSay this"
    assert chunk.location == {"kind": "slide", "slide": 1}
