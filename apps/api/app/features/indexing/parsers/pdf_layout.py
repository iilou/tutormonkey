import logging
import re
from collections.abc import Iterator
from contextlib import contextmanager

import pypdfium2 as pdfium
import pypdfium2.raw as pdfium_raw

from app.core.figure_numbers import FIGURE_LABEL
from app.features.indexing.parsers.figures import MIN_PAGE_SHARE, find_figures
from app.features.indexing.parsers.pages import Box, FigureBlock, TextLine

PAGE_LONG_SIDE = 2000
MAX_WORD_GAP = 1.5
LINE_BREAK_HYPHEN = "￾"
CONTROL_CHARACTERS = re.compile(r"[\x00-\x08\x0b-\x1f\x7f]")

Bounds = tuple[float, float, float, float]

logger = logging.getLogger("indexing")


@contextmanager
def open_page(document: pdfium.PdfDocument, page_number: int) -> Iterator[pdfium.PdfPage | None]:
    try:
        page = document[page_number - 1]
    except pdfium.PdfiumError:
        yield None
        return
    try:
        yield page
    finally:
        page.close()


def render_page(page: pdfium.PdfPage) -> pdfium.PdfBitmap:
    return page.render(scale=PAGE_LONG_SIDE / max(page.get_size()))


def read_stored_figures(document: pdfium.PdfDocument, page_number: int) -> list[FigureBlock]:
    try:
        with open_page(document, page_number) as page:
            return [] if page is None else find_stored_figures(page)
    except pdfium.PdfiumError:
        logger.warning("The figures on page %s couldn't be read.", page_number, exc_info=True)
        return []


def find_stored_figures(page: pdfium.PdfPage) -> list[FigureBlock]:
    text_page = page.get_textpage()
    try:
        pictures = [picture.get_bounds() for picture in page.get_objects([pdfium_raw.FPDF_PAGEOBJ_IMAGE], max_depth=1)]
        smallest = page.get_width() * page.get_height() * MIN_PAGE_SHARE
        large = [bounds for bounds in pictures if measure_area(bounds) >= smallest]
        if not large and FIGURE_LABEL.search(text_page.get_text_range()) is None:
            return []
        bitmap = render_page(page)
        position = bitmap.get_posconv(page)
        boxes = [place_on_picture(position, bounds) for bounds in large]
        return find_figures(bitmap.to_pil(), read_lines(text_page, position), boxes)
    finally:
        text_page.close()


def measure_area(bounds: Bounds) -> float:
    left, bottom, right, top = bounds
    return (right - left) * (top - bottom)


def place_on_picture(position: pdfium.PdfPosConv, bounds: Bounds) -> Box:
    left, bottom, right, top = bounds
    first_x, first_y = position.to_bitmap(left, top)
    second_x, second_y = position.to_bitmap(right, bottom)
    return Box(min(first_x, second_x), min(first_y, second_y), max(first_x, second_x), max(first_y, second_y))


def read_lines(text_page: pdfium.PdfTextPage, position: pdfium.PdfPosConv) -> list[TextLine]:
    merged: list[Bounds] = []
    for index in range(text_page.count_rects()):
        bounds = text_page.get_rect(index)
        if merged and continues(merged[-1], bounds):
            merged[-1] = join_bounds(merged[-1], bounds)
        else:
            merged.append(bounds)
    lines = [
        TextLine(clean_page_text(text_page.get_text_bounded(*bounds)), place_on_picture(position, bounds))
        for bounds in merged
    ]
    return [line for line in lines if line.text.strip()]


def continues(line: Bounds, part: Bounds) -> bool:
    line_left, line_bottom, line_right, line_top = line
    left, bottom, right, top = part
    line_height, height = line_top - line_bottom, top - bottom
    shared_height = min(line_top, top) - max(line_bottom, bottom)
    is_same_line = shared_height > min(line_height, height) / 2
    return is_same_line and abs(left - line_right) <= max(line_height, height) * MAX_WORD_GAP


def join_bounds(first: Bounds, second: Bounds) -> Bounds:
    left, bottom, right, top = zip(first, second, strict=True)
    return min(left), min(bottom), max(right), max(top)


def clean_page_text(raw_text: str) -> str:
    joined = raw_text.replace(LINE_BREAK_HYPHEN, "").replace("\r\n", "\n")
    return CONTROL_CHARACTERS.sub(" ", joined)
