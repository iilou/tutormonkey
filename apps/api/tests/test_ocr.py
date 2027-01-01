from io import BytesIO
from typing import get_args

import pytest
from PIL import Image
from pptx import Presentation
from pptx.util import Inches
from pypdf import PdfReader, PdfWriter

from app.core.config import Settings
from app.features.indexing.errors import IndexingError
from app.features.indexing.parsers import rapidocr, scans
from app.features.indexing.parsers.registry import PARSERS
from tests.chunks import chunk_file
from tests.decks import TITLE_ONLY_LAYOUT, save_deck
from tests.fakes import FakeOcrEngine
from tests.pdfs import drop_page, make_pdf, picture_pdf, text_stream

RED = (255, 0, 0)
BLUE = (0, 0, 255)
WHITE = (255, 255, 255)


@pytest.fixture
def use_ocr(monkeypatch, test_settings):
    monkeypatch.setattr(test_settings, "pdf_parser", "pdfium-rapidocr")
    monkeypatch.setattr(test_settings, "slides_parser", "python-pptx-rapidocr")

    def use(*lines: str) -> FakeOcrEngine:
        engine = FakeOcrEngine(list(lines))
        monkeypatch.setattr(rapidocr, "load_engine", lambda: engine)
        return engine

    return use


def join_pdfs(*pdfs: bytes) -> bytes:
    writer = PdfWriter()
    for pdf in pdfs:
        writer.append(PdfReader(BytesIO(pdf)))
    output = BytesIO()
    writer.write(output)
    return output.getvalue()


def as_file(picture: Image.Image) -> BytesIO:
    file = BytesIO()
    picture.save(file, format="PNG")
    file.seek(0)
    return file


def red_and_blue() -> Image.Image:
    picture = Image.new("RGB", (100, 50), RED)
    picture.paste(BLUE, (50, 0, 100, 50))
    return picture


def deck_with_picture(picture: Image.Image, notes: str | None = None, in_group: bool = False, **crops: float) -> bytes:
    presentation = Presentation()
    slide = presentation.slides.add_slide(presentation.slide_layouts[TITLE_ONLY_LAYOUT])
    slide.shapes.title.text = "The cell"
    shapes = slide.shapes.add_group_shape().shapes if in_group else slide.shapes
    shape = shapes.add_picture(as_file(picture), Inches(1), Inches(2), Inches(4), Inches(2))
    for side, share in crops.items():
        setattr(shape, side, share)
    if notes is not None:
        slide.notes_slide.notes_text_frame.text = notes
    return save_deck(presentation)


@pytest.mark.parametrize(("file_type", "setting"), [("pdf", "pdf_parser"), ("slides", "slides_parser")])
def test_settings_accept_exactly_the_registered_parsers(file_type, setting):
    assert set(get_args(Settings.model_fields[setting].annotation)) == set(PARSERS[file_type])


def test_only_scanned_pages_are_read_with_ocr(use_ocr):
    engine = use_ocr("Read from", "the scan")
    data = join_pdfs(make_pdf([text_stream("Stored text")]), picture_pdf(), make_pdf([text_stream("More text")]))

    chunks = chunk_file(data, "pdf")

    assert [(chunk.text, chunk.location["page"]) for chunk in chunks] == [
        ("Stored text", 1),
        ("Read from\nthe scan", 2),
        ("More text", 3),
    ]
    assert len(engine.pictures) == 1


def test_a_scanned_page_is_drawn_upright_in_colour_at_a_readable_size(use_ocr):
    engine = use_ocr("Text")

    chunk_file(picture_pdf(red_and_blue()), "pdf")

    [picture] = engine.pictures
    assert picture.size == (2000, 1000)
    assert picture.getpixel((100, 500)) == pytest.approx(RED, abs=5)
    assert picture.getpixel((1900, 500)) == pytest.approx(BLUE, abs=5)


def test_blank_and_damaged_pages_are_not_read_and_keep_their_numbers(use_ocr):
    engine = use_ocr("Scanned text")
    data = drop_page(make_pdf([text_stream("One"), text_stream("Two"), b"", text_stream("   ")]), 2)

    chunks = chunk_file(data, "pdf")

    assert [(chunk.text, chunk.location["page"]) for chunk in chunks] == [("One", 1), ("Scanned text", 4)]
    assert len(engine.pictures) == 1


def test_a_scan_without_readable_text_cannot_be_indexed(use_ocr):
    use_ocr()

    with pytest.raises(IndexingError, match="^No readable text could be found in this file.$"):
        chunk_file(picture_pdf(), "pdf")


def test_a_broken_ocr_engine_is_not_reported_as_a_bad_file(use_ocr, monkeypatch):
    use_ocr()

    def fail():
        raise RuntimeError("The OCR engine is broken.")

    monkeypatch.setattr(rapidocr, "load_engine", fail)

    for data, file_type in ((picture_pdf(), "pdf"), (deck_with_picture(red_and_blue()), "slides")):
        with pytest.raises(RuntimeError):
            chunk_file(data, file_type)


@pytest.mark.parametrize("in_group", [False, True])
def test_pictures_on_a_slide_are_read_before_its_notes(use_ocr, in_group):
    use_ocr("Nucleus", "Ribosome")

    [chunk] = chunk_file(deck_with_picture(red_and_blue(), notes="Say this", in_group=in_group), "slides")

    assert chunk.text == "The cell\nNucleus\nRibosome\n\nNotes:\nSay this"
    assert chunk.location == {"kind": "slide", "slide": 1}


def test_only_the_part_of_a_picture_shown_on_the_slide_is_read(use_ocr):
    engine = use_ocr("Label")

    chunk_file(deck_with_picture(red_and_blue(), crop_left=0.5, crop_right=-0.2, crop_top=0.2), "slides")

    [picture] = engine.pictures
    assert picture.size == (50, 40)
    assert picture.getcolors() == [(2000, BLUE)]


def test_a_transparent_picture_is_read_on_white(use_ocr):
    engine = use_ocr("Label")

    chunk_file(deck_with_picture(Image.new("RGBA", (20, 10), (0, 0, 0, 0))), "slides")

    assert engine.pictures[0].getcolors() == [(200, WHITE)]


def test_a_picture_that_cannot_be_opened_is_skipped(use_ocr, monkeypatch):
    engine = use_ocr("Label")
    data = deck_with_picture(red_and_blue())

    def fail(file):
        raise Image.UnidentifiedImageError("Unknown format.")

    monkeypatch.setattr(Image, "open", fail)

    assert [chunk.text for chunk in chunk_file(data, "slides")] == ["The cell"]
    assert engine.pictures == []


def stamp(pdf: bytes, *lines: str) -> bytes:
    page = PdfReader(BytesIO(make_pdf([text_stream(*lines)]))).pages[0]
    writer = PdfWriter(clone_from=PdfReader(BytesIO(pdf)))
    writer.pages[0].merge_page(page)
    output = BytesIO()
    writer.write(output)
    return output.getvalue()


def test_a_scan_with_a_stamp_from_a_scanning_app_is_read_with_ocr(use_ocr):
    engine = use_ocr("The nucleus holds the DNA of the cell.", "Ribosomes build proteins.", "Scanned with an app")

    chunks = chunk_file(stamp(picture_pdf(), "Scanned with an app"), "pdf")

    assert [chunk.text for chunk in chunks] == [
        "The nucleus holds the DNA of the cell.\nRibosomes build proteins.\nScanned with an app"
    ]
    assert len(engine.pictures) == 1


@pytest.mark.parametrize("lines", [[], ["Chapter One"]])
def test_stored_text_is_kept_when_ocr_finds_little_more(use_ocr, lines):
    use_ocr(*lines)

    chunks = chunk_file(stamp(picture_pdf(), "Chapter One"), "pdf")

    assert [chunk.text for chunk in chunks] == ["Chapter One"]


def test_a_scan_with_its_full_text_stored_is_not_read_again(use_ocr):
    engine = use_ocr("Misread text")
    lines = ["The nucleus holds the DNA of the cell and controls its growth."] * 3

    chunks = chunk_file(stamp(picture_pdf(), *lines), "pdf")

    assert "nucleus" in chunks[0].text
    assert engine.pictures == []


def test_a_short_page_with_a_small_picture_is_not_read_with_ocr(use_ocr):
    engine = use_ocr("Misread text")
    small = PdfReader(BytesIO(picture_pdf(red_and_blue()))).pages[0]
    writer = PdfWriter(clone_from=PdfReader(BytesIO(make_pdf([text_stream("Stored text")]))))
    writer.pages[0].merge_page(small)
    output = BytesIO()
    writer.write(output)

    assert [chunk.text for chunk in chunk_file(output.getvalue(), "pdf")] == ["Stored text"]
    assert engine.pictures == []


def test_a_pdf_with_too_many_scanned_pages_fails_before_any_is_read(use_ocr, monkeypatch):
    engine = use_ocr("Scanned text")
    monkeypatch.setattr(scans, "MAX_SCANNED_PAGES", 2)
    page = Image.new("RGB", (85, 110), "white")
    text = make_pdf([text_stream("Stored text")] * 3)

    assert len(chunk_file(join_pdfs(text, picture_pdf(page, page)), "pdf")) == 5
    engine.pictures.clear()

    with pytest.raises(IndexingError, match="^This PDF has 3 scanned pages, and at most 2 can be read. Split it"):
        chunk_file(join_pdfs(text, picture_pdf(page, page, page)), "pdf")
    assert engine.pictures == []
