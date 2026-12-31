from io import BytesIO
from random import Random

import numpy as np
import pypdfium2 as pdfium
import pypdfium2.raw as pdfium_raw
import pytest
from PIL import Image
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE
from pptx.shapes.picture import Picture
from pptx.util import Inches
from pypdf import PdfReader
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen.canvas import Canvas

from app.features.indexing.parsers.pdfium import parse_pdf
from evals.documents.blocks import Figure, Paragraph, read_blocks
from evals.documents.book import take_chapter
from evals.documents.build import OUTPUT_DIRECTORY, build_chapter
from evals.documents.columns import draw_columns
from evals.documents.plan import CHAPTERS, DECKS, NOTICE, Chapter, Deck, Kind
from evals.documents.scans import distort
from evals.documents.slides import clean_deck

LOGO_CODE_SIZE = (1225, 1225)
SCANNED_SIZE = (1275, 1651)
SENTENCE = "Gel electrophoresis is a technique used to separate charged molecules on the basis of size and charge."


def saved(kind: Kind) -> list[Chapter]:
    return [chapter for chapter in CHAPTERS if chapter.kind == kind]


def pictures(pdf: bytes) -> list[list[tuple[int, int]]]:
    return [
        [image.get_px_size() for image in page.get_objects(filter=[pdfium_raw.FPDF_PAGEOBJ_IMAGE])]
        for page in pdfium.PdfDocument(pdf)
    ]


def one_line(text: str) -> str:
    return " ".join(text.split())


@pytest.fixture
def book() -> PdfReader:
    output = BytesIO()
    canvas = Canvas(output, pagesize=(612, 792), invariant=1)
    canvas.setFont("Times-Roman", 11)
    canvas.drawString(57, 700, "The cell copies its DNA before it")
    canvas.drawImage(ImageReader(Image.new("RGB", (40, 40), "red")), 57, 500, 90, 90)
    canvas.showPage()
    canvas.drawImage(ImageReader(Image.new("RGB", (80, 40), "blue")), 156, 500, 300, 150)
    canvas.setFont("Times-Roman", 8.8)
    canvas.drawString(156, 480, "Figure 1.1 A dividing cell.")
    canvas.setFont("Times-Roman", 11)
    canvas.drawString(57, 400, "divides in two.")
    canvas.showPage()
    canvas.save()
    return PdfReader(BytesIO(output.getvalue()))


def chapter(kind: Kind) -> Chapter:
    return Chapter("cells.pdf", "Cells", kind, first_page=1, last_page=2, blanked=((1, 0),))


@pytest.fixture
def deck() -> bytes:
    presentation = Presentation()
    slide = presentation.slides.add_slide(presentation.slide_layouts[6])
    picture = BytesIO()
    Image.new("RGB", (30, 20), "red").save(picture, "PNG")
    slide.shapes.add_picture(picture, 0, 0)
    video_slide = presentation.slides.add_slide(presentation.slide_layouts[5])
    video_slide.shapes.title.text = "Watch this"
    video_slide.shapes.add_movie(BytesIO(b"video"), 0, 0, Inches(1), Inches(1), mime_type="video/mp4")
    output = BytesIO()
    presentation.save(output)
    return output.getvalue()


def test_the_ten_documents_are_saved_and_attributed():
    names = {chapter.file_name for chapter in CHAPTERS} | {deck.file_name for deck in DECKS}
    attribution = (OUTPUT_DIRECTORY / "ATTRIBUTION.md").read_text(encoding="utf-8")

    assert len(names) == 10
    assert {path.name for path in OUTPUT_DIRECTORY.iterdir()} == names | {"ATTRIBUTION.md"}
    assert all(name in attribution for name in names)


@pytest.mark.parametrize("chapter", saved(Kind.SCANNED) + saved(Kind.DISTORTED), ids=lambda chapter: chapter.file_name)
def test_scanned_files_are_one_picture_per_page_without_text(chapter):
    data = (OUTPUT_DIRECTORY / chapter.file_name).read_bytes()

    assert pictures(data) == [[SCANNED_SIZE]] * (chapter.last_page - chapter.first_page + 1)
    assert not any(page.text.strip() for page in parse_pdf(data))


@pytest.mark.parametrize("chapter", saved(Kind.CLEAN) + saved(Kind.COLUMNS), ids=lambda chapter: chapter.file_name)
def test_text_files_carry_the_notice_and_no_logo_codes(chapter):
    data = (OUTPUT_DIRECTORY / chapter.file_name).read_bytes()

    assert all(NOTICE in page.text for page in parse_pdf(data))
    assert not any(LOGO_CODE_SIZE in page for page in pictures(data))


def test_the_three_column_file_reads_in_the_wrong_order():
    text = one_line(" ".join(page.text for page in parse_pdf((OUTPUT_DIRECTORY / "10-biotechnology.pdf").read_bytes())))

    assert set(SENTENCE.split()) <= set(text.split())
    assert SENTENCE not in text


def test_saved_decks_have_no_videos_and_their_blanked_pictures_are_white():
    for deck in DECKS:
        presentation = Presentation(OUTPUT_DIRECTORY / deck.file_name)
        slides = list(presentation.slides)

        assert not any(shape.shape_type == MSO_SHAPE_TYPE.MEDIA for slide in slides for shape in slide.shapes)
        for number in deck.blanked:
            images = [shape for shape in slides[number - 1].shapes if isinstance(shape, Picture)]
            assert images
            assert all(is_white(image.image.blob) for image in images)


def is_white(picture: bytes) -> bool:
    return np.asarray(Image.open(BytesIO(picture)).convert("L")).min() == 255


@pytest.mark.parametrize("kind", Kind)
def test_building_a_chapter_twice_gives_the_same_file(book, kind):
    assert build_chapter(book, chapter(kind)) == build_chapter(book, chapter(kind))


def test_cleaning_a_deck_twice_gives_the_same_file(deck):
    plan = Deck("cells.pptx", "cells.pptx", blanked=(1,), videos=(2,))

    assert clean_deck(deck, plan) == clean_deck(deck, plan)


def test_cleaning_a_deck_blanks_pictures_and_removes_videos(deck):
    cleaned = clean_deck(deck, Deck("cells.pptx", "cells.pptx", blanked=(1,), videos=(2,)))
    first, second = Presentation(BytesIO(cleaned)).slides

    assert first.shapes[0].image.size == (30, 20)
    assert is_white(first.shapes[0].image.blob)
    assert [shape.text_frame.text for shape in second.shapes] == ["Watch this"]
    assert b"ppt/media/media" not in cleaned


def test_a_blanked_picture_is_removed_from_the_file(book):
    assert pictures(take_chapter(book, chapter(Kind.CLEAN))) == [[(1, 1)], [(80, 40)]]


def test_blocks_keep_captions_with_figures_and_join_text_split_by_a_page(book):
    figure, paragraph = sorted(
        read_blocks(take_chapter(book, chapter(Kind.CLEAN))), key=lambda block: isinstance(block, Paragraph)
    )

    assert isinstance(figure, Figure)
    assert figure.caption == "Figure 1.1 A dividing cell."
    assert paragraph.text == "The cell copies its DNA before it divides in two."


def test_columns_are_written_one_line_at_a_time_across_the_page():
    blocks = [Paragraph(" ".join([word] * 600)) for word in ("left", "middle", "right")]
    page = parse_pdf(draw_columns(blocks, "Columns"))[0].text

    assert set(one_line(page).split()[:20]) >= {"left", "middle"}


def test_each_page_is_distorted_differently():
    page = Image.new("RGB", (200, 300), "white")
    page.paste("black", (60, 60, 140, 240))

    first, second = distort(page, Random("a-1")), distort(page, Random("a-2"))

    assert first.size == page.size
    assert first.tobytes() != second.tobytes()
