import json
from dataclasses import replace
from hashlib import sha256
from pathlib import Path

import pytest
from pptx import Presentation
from pptx.util import Inches

from app.core.file_types import file_type_for_title
from app.features.indexing.chunking import TextChunk, chunk_pages, parse_file
from app.features.indexing.errors import IndexingError
from app.features.indexing.parsers.pages import FigureBlock
from evals.documents.build import OUTPUT_DIRECTORY
from evals.documents.plan import CHAPTERS, DECKS
from tests.decks import TITLE_ONLY_LAYOUT, save_deck
from tests.pdfs import drop_page, make_pdf, text_stream

EXPECTED_CHUNKS = json.loads(Path(__file__).with_name("expected_chunks.json").read_text(encoding="utf-8"))
DOCUMENTS = sorted(source.file_name for source in (*CHAPTERS, *DECKS))


def pdf_with_odd_pages() -> bytes:
    long_lines = [f"Line {number} of a page that needs more than one chunk." for number in range(60)]
    pages = [
        text_stream("First page"),
        b"",
        text_stream("Damaged page"),
        text_stream(*long_lines),
        text_stream("x" * 3000),
        text_stream("a word split proofread-", "ing across lines"),
    ]
    return drop_page(make_pdf(pages), 3)


def deck_with_odd_slides() -> bytes:
    presentation = Presentation()
    layout = presentation.slide_layouts[TITLE_ONLY_LAYOUT]
    mixed, empty, long = (presentation.slides.add_slide(layout) for _ in range(3))

    mixed.shapes.title.text = "Mixed slide"
    group = mixed.shapes.add_group_shape()
    for text in ("Grouped one", "Grouped two"):
        group.shapes.add_textbox(Inches(1), Inches(1), Inches(2), Inches(1)).text_frame.text = text
    table = mixed.shapes.add_table(2, 2, Inches(4), Inches(1), Inches(4), Inches(2)).table
    for position, cell in enumerate(table.iter_cells()):
        cell.text = f"Cell {position}"
    mixed.notes_slide.notes_text_frame.text = "Say this"

    empty.shapes.title.text = ""
    long.shapes.title.text = " ".join(f"word{number}" for number in range(400))
    return save_deck(presentation)


ODD_FILES = {"odd-pages.pdf": pdf_with_odd_pages, "odd-slides.pptx": deck_with_odd_slides}


def read_file(name: str) -> bytes:
    if name in ODD_FILES:
        return ODD_FILES[name]()
    return (OUTPUT_DIRECTORY / name).read_bytes()


def fingerprint(chunk: TextChunk) -> str:
    location = " ".join(f"{key}={value}" for key, value in chunk.location.items())
    return f"{location} {sha256(chunk.text.encode()).hexdigest()[:16]}"


def describe_chunks(name: str) -> list[str] | str:
    file_type = file_type_for_title(name)
    try:
        pages = parse_file(read_file(name), file_type)
    except IndexingError as error:
        return str(error)
    figures = [
        replace(page, blocks=[block for block in page.blocks if isinstance(block, FigureBlock)]) for page in pages
    ]
    added = chunk_pages(figures, file_type)
    return [fingerprint(chunk) for chunk in chunk_pages(pages, file_type) if chunk not in added]


@pytest.mark.parametrize("name", [*DOCUMENTS, *ODD_FILES])
def test_the_first_parsers_chunks_never_change(name):
    assert describe_chunks(name) == EXPECTED_CHUNKS[name]
