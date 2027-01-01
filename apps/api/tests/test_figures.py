from io import BytesIO

import pytest
from docling_core.types.doc import BoundingBox, CoordOrigin, DocItemLabel, DoclingDocument, ProvenanceItem, Size
from PIL import Image
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen.canvas import Canvas

from app.core.figure_numbers import find_figure_numbers, split_caption
from app.features.indexing.chunking import CHUNK_SIZE, chunk_pages
from app.features.indexing.parsers import docling, pdf_layout, rapidocr
from app.features.indexing.parsers.pages import FigureBlock, Page, TableBlock, TextBlock
from app.features.indexing.parsers.registry import choose_parser
from tests.chunks import chunk_file
from tests.fakes import FakeOcrEngine
from tests.pdfs import picture_pdf
from tests.test_ocr import deck_with_picture

RED = (255, 0, 0)
BLUE = (0, 0, 255)
PAGE = (600, 800)


def draw_pdf(texts: list[tuple[float, float, str]], pictures: list[tuple] = (), rotation: int = 0) -> bytes:
    output = BytesIO()
    canvas = Canvas(output, pagesize=PAGE)
    canvas.setPageRotation(rotation)
    canvas.setFont("Helvetica", 10)
    for x, y, text in texts:
        canvas.drawString(x, y, text)
    for colour, *place in pictures:
        canvas.drawImage(ImageReader(Image.new("RGB", (60, 40), colour)), *place)
    canvas.showPage()
    canvas.save()
    return output.getvalue()


def figures_of(pages: list[Page]) -> list[FigureBlock]:
    return [block for page in pages for block in page.blocks if isinstance(block, FigureBlock)]


def read_figures(data: bytes, file_type: str = "pdf") -> list[FigureBlock]:
    return figures_of(choose_parser(file_type)(data))


def colour_of(figure: FigureBlock) -> tuple[int, int, int]:
    picture = Image.open(BytesIO(figure.picture))
    assert picture.format == "JPEG"
    return picture.getpixel((picture.width // 2, picture.height // 2))


@pytest.mark.parametrize(
    ("text", "numbers"),
    [
        ("what does fig 9.13 show", ["9.13"]),
        ("Figure 9-13", ["9.13"]),
        ("in Fig. 9.13b, which", ["9.13b"]),
        ("FIGURE 9.13B.", ["9.13b"]),
        ("fig.9.13 and figure 4", ["9.13", "4"]),
        ("fig 9.13, then Figure 9.13 again", ["9.13"]),
        ("the figure on page 9", []),
        ("config 9.13 or 3 figures", []),
        ("table 9.13", []),
    ],
)
def test_figure_numbers_are_found_in_every_common_format(text, numbers):
    assert find_figure_numbers(text) == numbers


@pytest.mark.parametrize(
    ("caption", "expected"),
    [
        ("Figure 4.3 Catabolic pathways", ("4.3", "Catabolic pathways")),
        ("Fig. 2: The cell", ("2", "The cell")),
        ("Figure 4.20", ("4.20", "")),
        ("As Figure 4.3 shows", (None, "As Figure 4.3 shows")),
    ],
)
def test_a_caption_is_split_into_its_number_and_text(caption, expected):
    assert split_caption(caption) == expected


def test_a_picture_gets_the_caption_below_it_and_not_the_body_text():
    data = draw_pdf(
        [
            (100, 480, "Figure 1.2 A red square that is shown"),
            (100, 468, "on two lines."),
            (100, 430, "Body text mentions Figure 1.1 too."),
        ],
        [(RED, 100, 500, 300, 200)],
    )

    [figure] = read_figures(data)

    assert (figure.number, figure.caption) == ("1.2", "A red square that is shown on two lines.")
    assert colour_of(figure) == pytest.approx(RED, abs=5)


def test_a_label_on_its_own_line_takes_the_text_below_it():
    data = draw_pdf(
        [(200, 480, "Figure 8.12"), (100, 450, "Affected people are blue."), (100, 420, "Another paragraph.")],
        [(RED, 100, 500, 300, 200)],
    )

    assert [(figure.number, figure.caption) for figure in read_figures(data)] == [("8.12", "Affected people are blue.")]


def test_neighbouring_columns_keep_their_own_captions():
    data = draw_pdf(
        [(50, 480, "Figure 1 The red one"), (320, 480, "Figure 2 The blue one")],
        [(RED, 50, 500, 230, 200), (BLUE, 320, 500, 230, 200)],
    )

    figures = read_figures(data)

    assert [(figure.number, figure.caption) for figure in figures] == [("1", "The red one"), ("2", "The blue one")]
    assert [colour_of(figure) for figure in figures] == [pytest.approx(RED, abs=5), pytest.approx(BLUE, abs=5)]


def test_a_caption_above_its_picture_is_used_when_there_is_none_below():
    data = draw_pdf([(100, 710, "Fig. 3 Above")], [(RED, 100, 500, 300, 200)])

    assert [(figure.number, figure.caption) for figure in read_figures(data)] == [("3", "Above")]


def test_pictures_under_one_caption_are_one_figure():
    data = draw_pdf(
        [(240, 480, "Figure 7 Two parts of one figure")], [(RED, 100, 500, 190, 200), (BLUE, 300, 500, 190, 200)]
    )

    [figure] = read_figures(data)

    picture = Image.open(BytesIO(figure.picture))
    assert picture.getpixel((20, 100)) == pytest.approx(RED, abs=5)
    assert picture.getpixel((picture.width - 20, 100)) == pytest.approx(BLUE, abs=5)


def test_small_pictures_and_page_backgrounds_are_not_figures():
    logo = (RED, 20, 700, 90, 90)
    background = (BLUE, 0, 0, 600, 800)

    assert read_figures(draw_pdf([(100, 400, "Some text")], [logo, background])) == []


@pytest.mark.parametrize("left", [-400, 700])
def test_a_picture_outside_the_page_is_ignored(left):
    data = draw_pdf([(100, 700, "Some text on the page.")], [(RED, left, 300, 300, 300)])

    assert read_figures(data) == []


def test_a_picture_partly_outside_the_page_keeps_the_part_inside():
    data = draw_pdf([(100, 700, "Some text on the page.")], [(RED, -100, 300, 300, 300)])

    [figure] = read_figures(data)
    width, height = Image.open(BytesIO(figure.picture)).size

    assert width / height == pytest.approx(2 / 3, abs=0.02)


def test_a_drawing_without_a_stored_picture_is_found_through_its_caption():
    body = "This is a full line of body text that runs over the whole width of the page."
    data = draw_pdf([(50, 700, body), (200, 550, "Nucleus"), (50, 400, "Figure 5.1 A cell"), (50, 360, body)])

    [figure] = read_figures(data)

    assert (figure.number, figure.caption) == ("5.1", "A cell")
    picture = Image.open(BytesIO(figure.picture))
    assert picture.width > picture.height


def test_body_text_that_starts_with_a_figure_number_is_not_a_figure():
    body = "This is a full line of body text that runs over the whole width of the page."
    data = draw_pdf([(50, 700, body), (50, 688, "Figure 4.4. The next sentence goes on"), (50, 676, body)])

    assert read_figures(data) == []


def test_a_figure_on_a_turned_page_is_cropped_in_the_right_place():
    [figure] = read_figures(draw_pdf([(100, 200, "Text")], [(RED, 100, 500, 300, 200)], rotation=90))

    picture = Image.open(BytesIO(figure.picture))
    assert picture.height > picture.width
    assert colour_of(figure) == pytest.approx(RED, abs=5)


def test_a_figure_that_cannot_be_drawn_does_not_stop_the_document(monkeypatch):
    def fail(page):
        raise pdf_layout.pdfium.PdfiumError("Out of memory.")

    monkeypatch.setattr(pdf_layout, "render_page", fail)

    chunks = chunk_file(draw_pdf([(100, 400, "Some text")], [(RED, 100, 500, 300, 200)]), "pdf")

    assert [chunk.text for chunk in chunks] == ["Some text"]


def test_a_scan_is_never_sent_as_a_figure_without_ocr():
    pages = choose_parser("pdf")(picture_pdf(Image.new("RGB", PAGE, RED)))

    assert figures_of(pages) == []


def test_ocr_finds_a_figure_on_a_scanned_page_between_body_text_and_caption(monkeypatch, test_settings):
    monkeypatch.setattr(test_settings, "pdf_parser", "pdfium-rapidocr")
    scan = Image.new("RGB", (1500, 2000), "white")
    scan.paste(RED, (200, 400, 1300, 1000))
    lines = ["Body text above", "Label", "Figure 9.1 The red part", "Body text below"]
    boxes = [(100, 300, 1400, 330), (700, 600, 800, 630), (100, 1050, 1200, 1080), (100, 1200, 1400, 1230)]
    monkeypatch.setattr(rapidocr, "load_engine", lambda: FakeOcrEngine(lines, boxes))

    [page] = choose_parser("pdf")(picture_pdf(scan))

    assert page.text == "\n".join(lines)
    [figure] = figures_of([page])
    assert (figure.number, figure.caption) == ("9.1", "The red part")
    assert Image.open(BytesIO(figure.picture)).size == pytest.approx((1200, 665), abs=5)
    assert colour_of(figure) == pytest.approx(RED, abs=5)


def test_a_picture_on_a_slide_is_a_figure_with_the_slides_text():
    red_half = Image.new("RGB", (100, 50), RED)
    red_half.paste(BLUE, (50, 0, 100, 50))

    [figure] = read_figures(deck_with_picture(red_half, notes="Say this", crop_left=0.5), "slides")

    assert (figure.number, figure.caption) == (None, "The cell")
    assert colour_of(figure) == pytest.approx(BLUE, abs=5)


def test_a_blank_picture_on_a_slide_is_not_a_figure():
    assert read_figures(deck_with_picture(Image.new("RGB", (120, 60), "white")), "slides") == []


@pytest.mark.parametrize("is_linked", [True, False])
def test_docling_figures_are_cropped_with_their_caption(monkeypatch, test_settings, is_linked):
    monkeypatch.setattr(test_settings, "pdf_parser", "docling")
    data = draw_pdf([(100, 480, "Figure 1.2 Red")], [(RED, 100, 500, 300, 200), (BLUE, 500, 20, 60, 60)])
    document = DoclingDocument(name="notes")
    document.add_page(1, Size(width=600, height=800))

    def at(left: int, bottom: int, right: int, top: int) -> ProvenanceItem:
        box = BoundingBox(l=left, b=bottom, r=right, t=top, coord_origin=CoordOrigin.BOTTOMLEFT)
        return ProvenanceItem(page_no=1, bbox=box, charspan=(0, 0))

    caption = document.add_text(DocItemLabel.CAPTION, "Figure 1.2 Red", prov=at(100, 470, 300, 490))
    document.add_picture(caption=caption if is_linked else None, prov=at(100, 500, 400, 700))
    document.add_picture(prov=at(500, 20, 560, 80))
    monkeypatch.setattr(docling, "convert_file", lambda data, name: document)

    [page] = choose_parser("pdf")(data)

    assert page.text == "Figure 1.2 Red"
    [figure] = figures_of([page])
    assert (figure.number, figure.caption) == ("1.2", "Red")
    assert colour_of(figure) == pytest.approx(RED, abs=5)


def test_a_figure_is_its_own_chunk_and_leaves_the_text_chunks_alone():
    table = TableBlock("Name", ["Glucose"])
    figure = FigureBlock("9.13", "Thymine dimers", b"", "Two bases joined by a bond.")

    chunks = chunk_pages([Page(4, [TextBlock("Before"), table, TextBlock("After"), figure, figure])], "pdf")

    described = ("Figure 9.13 Thymine dimers\nIn the picture: Two bases joined by a bond.", "9.13")
    assert [(chunk.text, chunk.figure_number) for chunk in chunks] == [
        ("Before", None),
        ("Name\nGlucose", None),
        ("After", None),
        described,
        described,
    ]
    assert {chunk.location["page"] for chunk in chunks} == {4}


@pytest.mark.parametrize(
    ("figure", "expected"),
    [
        (FigureBlock("2", "A cell", b""), ["Figure 2 A cell"]),
        (FigureBlock("2", "", b""), ["Figure 2"]),
        (FigureBlock(None, "Slide text", b"", "A cell."), ["Slide text\nIn the picture: A cell."]),
        (FigureBlock(None, "Slide text that is already in the page", b""), []),
    ],
)
def test_a_figure_without_a_number_needs_a_description_to_be_worth_a_chunk(figure, expected):
    assert [chunk.text for chunk in chunk_pages([Page(1, [figure])], "slides")] == expected


def test_a_long_caption_is_cut_so_the_description_fits():
    [chunk] = chunk_pages([Page(1, [FigureBlock("1", "word " * 400, b"", "x" * 800)])], "pdf")

    assert len(chunk.text) <= CHUNK_SIZE
    assert chunk.text.endswith("x" * 800)
