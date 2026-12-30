from dataclasses import dataclass, field
from io import BytesIO
from math import ceil

from reportlab.lib.utils import ImageReader, simpleSplit
from reportlab.pdfgen.canvas import Canvas

from evals.documents.blocks import Block, Figure, Heading, Paragraph
from evals.documents.book import draw_notice

PAGE_WIDTH, PAGE_HEIGHT = 612, 792
MARGIN = 45
GUTTER = 18
COLUMNS = 3
FULL_WIDTH = PAGE_WIDTH - 2 * MARGIN
COLUMN_WIDTH = (FULL_WIDTH - (COLUMNS - 1) * GUTTER) / COLUMNS
ROW = 11.5
ROWS = int((PAGE_HEIGHT - 2 * MARGIN) / ROW)
WIDE_FIGURE = 350
MOST_FIGURE_ROWS = 40
BODY = ("Times-Roman", 9.5)
CAPTION = ("Times-Italic", 8.5)
TITLE = ("Helvetica-Bold", 14)
SUBTITLE = ("Helvetica-Bold", 10.5)
LARGE_HEADING = 20
WINDOWS_TEXT = str.maketrans({"′": "'", "″": '"', "−": "-", "→": "->"})


@dataclass(frozen=True)
class PlacedLine:
    row: int
    column: int
    text: str
    font: tuple[str, float]


@dataclass(frozen=True)
class PlacedPicture:
    picture: bytes
    left: float
    top_row: int
    width: float
    height: float


@dataclass
class Page:
    first_row: int = 0
    lines: list[PlacedLine] = field(default_factory=list)
    pictures: list[PlacedPicture] = field(default_factory=list)


class ColumnLayout:
    def __init__(self) -> None:
        self.pages = [Page()]
        self.column = 0
        self.row = 0
        self.waiting: list[Figure] = []

    def add(self, block: Block) -> None:
        match block:
            case Heading():
                self.add_heading(block)
            case Paragraph():
                self.add_text(split(block.text, BODY, COLUMN_WIDTH), BODY)
                self.row += 1
            case Figure() if block.width > WIDE_FIGURE:
                self.waiting.append(block)
            case Figure():
                self.add_narrow_figure(block)

    def finish(self) -> list[Page]:
        while self.waiting:
            self.start_page()
        return self.pages

    def add_heading(self, heading: Heading) -> None:
        font = TITLE if heading.size > LARGE_HEADING else SUBTITLE
        lines = split(heading.text, font, COLUMN_WIDTH)
        rows_between = 1 if font == TITLE else 0
        self.make_room((1 + rows_between) * len(lines) + 4)
        self.row += 1
        for line in lines:
            self.place(line, font)
            self.row += rows_between
        self.row += 1

    def add_narrow_figure(self, figure: Figure) -> None:
        height = COLUMN_WIDTH * figure.height / figure.width
        caption = split(figure.caption, CAPTION, COLUMN_WIDTH)
        rows = ceil(height / ROW) + 1
        self.make_room(rows + len(caption) + 1)
        left = MARGIN + self.column * (COLUMN_WIDTH + GUTTER)
        self.pages[-1].pictures.append(PlacedPicture(figure.picture, left, self.row, COLUMN_WIDTH, height))
        self.row += rows
        self.add_text(caption, CAPTION)
        self.row += 1

    def add_text(self, lines: list[str], font: tuple[str, float]) -> None:
        for line in lines:
            self.make_room(1)
            self.place(line, font)

    def place(self, text: str, font: tuple[str, float]) -> None:
        self.pages[-1].lines.append(PlacedLine(self.row, self.column, text, font))
        self.row += 1

    def make_room(self, rows: int) -> None:
        if self.row + rows <= ROWS:
            return
        self.column += 1
        self.row = self.pages[-1].first_row
        if self.column == COLUMNS:
            self.start_page()

    def start_page(self) -> None:
        page = Page()
        self.pages.append(page)
        while self.waiting and (page.first_row == 0 or fits(page, self.waiting[0])):
            page.first_row = place_wide_figure(page, self.waiting.pop(0))
        self.column = 0
        self.row = page.first_row


def fits(page: Page, figure: Figure) -> bool:
    return page.first_row + ceil(wide_size(figure)[1] / ROW) < MOST_FIGURE_ROWS


def wide_size(figure: Figure) -> tuple[float, float]:
    width = min(FULL_WIDTH, figure.width * 1.1)
    return width, width * figure.height / figure.width


def place_wide_figure(page: Page, figure: Figure) -> int:
    width, height = wide_size(figure)
    row = page.first_row
    page.pictures.append(PlacedPicture(figure.picture, (PAGE_WIDTH - width) / 2, row, width, height))
    row += ceil(height / ROW) + 1
    for text in split(figure.caption, CAPTION, FULL_WIDTH):
        page.lines.append(PlacedLine(row, 0, text, CAPTION))
        row += 1
    return row + 1


def split(text: str, font: tuple[str, float], width: float) -> list[str]:
    return simpleSplit(text.translate(WINDOWS_TEXT), *font, width)


def draw_columns(blocks: list[Block], title: str) -> bytes:
    layout = ColumnLayout()
    for block in blocks:
        layout.add(block)

    output = BytesIO()
    canvas = Canvas(output, pagesize=(PAGE_WIDTH, PAGE_HEIGHT), invariant=1)
    canvas.setTitle(title)
    for page in layout.finish():
        draw_page(canvas, page)
    canvas.save()
    return output.getvalue()


def draw_page(canvas: Canvas, page: Page) -> None:
    for picture in page.pictures:
        bottom = PAGE_HEIGHT - MARGIN - picture.top_row * ROW - picture.height
        canvas.drawImage(ImageReader(BytesIO(picture.picture)), picture.left, bottom, picture.width, picture.height)
    for line in sorted(page.lines, key=lambda line: (line.row, line.column)):
        canvas.setFont(*line.font)
        left = MARGIN + line.column * (COLUMN_WIDTH + GUTTER)
        canvas.drawString(left, PAGE_HEIGHT - MARGIN - (line.row + 1) * ROW, line.text)
    draw_notice(canvas, PAGE_WIDTH)
    canvas.setFillGray(0)
    canvas.showPage()
