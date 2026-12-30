import re
from dataclasses import dataclass
from io import BytesIO

import pypdfium2 as pdfium
import pypdfium2.raw as pdfium_raw
from pypdf import PageObject, PdfReader

CAPTION_SIZE = 8.8
HEADING_FONT = "Roboto"
SMALLEST_HEADING = 9.5
RUNNING_HEADER_SIZE = 8.4
SAME_LINE = 5
PARAGRAPH_GAP = 17
SENTENCE_ENDS = (".", "?", "!", ":", ")", "”", ";")
LIST_ITEM = re.compile(r"(\w\.|•) ")
VIDEO_LINKS = ("https://www.youtube.com", "watch?v=")


@dataclass(frozen=True)
class Heading:
    text: str
    size: float


@dataclass(frozen=True)
class Paragraph:
    text: str


@dataclass(frozen=True)
class Figure:
    picture: bytes
    width: float
    height: float
    caption: str


@dataclass
class Line:
    y: float
    x: float
    size: float
    is_heading: bool
    text: str


@dataclass(frozen=True)
class Picture:
    y: float
    data: bytes
    width: float
    height: float


Block = Heading | Paragraph | Figure


def read_blocks(pdf: bytes) -> list[Block]:
    blocks: list[Block] = []
    pages = PdfReader(BytesIO(pdf)).pages
    for page, drawn_page in zip(pages, pdfium.PdfDocument(pdf), strict=True):
        lines = [line for line in read_lines(page) if is_content(line)]
        join_pages(blocks, group_page(lines, read_pictures(drawn_page)))
    return blocks


def is_content(line: Line) -> bool:
    is_running_header = line.is_heading and line.size <= RUNNING_HEADER_SIZE
    is_notice = not line.is_heading and line.size < CAPTION_SIZE
    is_video = line.text.startswith(VIDEO_LINKS)
    return line.y > 0 and not (is_running_header or is_notice or is_video)


def read_lines(page: PageObject) -> list[Line]:
    lines: list[Line] = []

    def visit(text, matrix, text_matrix, font, font_size):
        text = without_shadow(text.replace("\n", ""))
        if not text:
            return
        x = text_matrix[4] * matrix[0] + matrix[4]
        y = text_matrix[5] * matrix[3] + matrix[5]
        line = next((line for line in lines if abs(line.y - y) < SAME_LINE), None)
        if line:
            line.text += text
            return
        size = round(font_size * abs(text_matrix[0]), 1)
        lines.append(Line(y, x, size, HEADING_FONT in str((font or {}).get("/BaseFont")), text))

    page.extract_text(visitor_text=visit)
    return [line for line in lines if line.text.strip()]


def without_shadow(text: str) -> str:
    half = len(text) // 2
    return text[:half] if half > 1 and text[:half] == text[half:] else text


def read_pictures(page: pdfium.PdfPage) -> list[Picture]:
    pictures = []
    for image in page.get_objects(filter=[pdfium_raw.FPDF_PAGEOBJ_IMAGE]):
        if image.get_px_size() == (1, 1):
            continue
        left, bottom, right, top = image.get_bounds()
        data = BytesIO()
        if image.get_filters() == ["DCTDecode"]:
            data.write(image.get_data())
        else:
            image.get_bitmap().to_pil().convert("RGB").save(data, "PNG")
        pictures.append(Picture(top, data.getvalue(), right - left, top - bottom))
    return pictures


def group_page(lines: list[Line], pictures: list[Picture]) -> list[Block]:
    groups: list[list[Line]] = []
    for line in sorted(lines, key=lambda line: -line.y):
        if groups and continues(groups[-1][-1], line):
            groups[-1].append(line)
        else:
            groups.append([line])

    placed = [(group[0].y, group) for group in groups]
    captions = [(y, group) for y, group in placed if group[0].text.startswith("Figure ") and is_caption(group[0])]
    blocks: list[tuple[float, Block]] = [
        (y, text_block(group)) for y, group in placed if not any(group is caption for _, caption in captions)
    ]
    for picture in pictures:
        below = [(y, group) for y, group in captions if y < picture.y]
        caption = join_lines(max(below, key=lambda item: item[0])[1]) if below else ""
        blocks.append((picture.y, Figure(picture.data, picture.width, picture.height, caption)))
    return [block for _, block in sorted(blocks, key=lambda item: -item[0])]


def is_caption(line: Line) -> bool:
    return line.size == CAPTION_SIZE and not line.is_heading


def continues(above: Line, line: Line) -> bool:
    same_style = above.size == line.size and above.is_heading == line.is_heading
    return same_style and not line.is_heading and above.y - line.y < PARAGRAPH_GAP


def text_block(group: list[Line]) -> Block:
    text = join_lines(group)
    return Heading(text, group[0].size) if group[0].is_heading else Paragraph(text)


def join_lines(group: list[Line]) -> str:
    return " ".join(" ".join(line.text for line in group).split())


def join_pages(blocks: list[Block], page: list[Block]) -> None:
    last = next((i for i in reversed(range(len(blocks))) if not isinstance(blocks[i], Figure)), None)
    first = next((i for i in range(len(page)) if not isinstance(page[i], Figure)), None)
    if last is not None and first is not None and is_split(blocks[last], page[first]):
        blocks[last] = Paragraph(f"{blocks[last].text} {page.pop(first).text}")
    blocks.extend(page)


def is_split(start: Block, end: Block) -> bool:
    if not (isinstance(start, Paragraph) and isinstance(end, Paragraph)):
        return False
    return not start.text.endswith(SENTENCE_ENDS) and not LIST_ITEM.match(end.text)
