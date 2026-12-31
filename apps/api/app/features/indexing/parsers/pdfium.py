import re

import pypdfium2 as pdfium
from PIL import Image

from app.features.indexing.errors import IndexingError
from app.features.indexing.parsers.pages import Page, PictureReader, make_text_page

MAX_PAGES = 1000
MAX_PAGE_TEXT = 60_000
SCAN_LONG_SIDE = 2000
LINE_BREAK_HYPHEN = "￾"
CONTROL_CHARACTERS = re.compile(r"[\x00-\x08\x0b-\x1f\x7f]")
UNREADABLE_PDF_MESSAGE = "The text in this PDF couldn't be read."


def parse_pdf(data: bytes, read_picture: PictureReader | None = None) -> list[Page]:
    pages = read_stored_text(data)
    if read_picture is None:
        return pages
    return read_scanned_pages(data, pages, read_picture)


def read_stored_text(data: bytes) -> list[Page]:
    page_count = count_pages(data)
    document = pdfium.PdfDocument(data)
    try:
        return [make_text_page(number, read_page_text(document, number)) for number in range(1, page_count + 1)]
    except IndexingError:
        raise
    except Exception:
        raise IndexingError(UNREADABLE_PDF_MESSAGE) from None
    finally:
        document.close()


def count_pages(data: bytes) -> int:
    try:
        document = pdfium.PdfDocument(data)
        page_count = len(document)
        document.close()
    except Exception:
        raise IndexingError(UNREADABLE_PDF_MESSAGE) from None
    if page_count > MAX_PAGES:
        raise IndexingError(f"PDFs can have at most {MAX_PAGES} pages.")
    return page_count


def read_page_text(document: pdfium.PdfDocument, page_number: int) -> str:
    try:
        page = document[page_number - 1]
    except pdfium.PdfiumError:
        return ""
    text_page = page.get_textpage()
    raw_text = text_page.get_text_range()
    text_page.close()
    page.close()

    page_text = clean_page_text(raw_text)
    if len(page_text) > MAX_PAGE_TEXT:
        raise IndexingError(f"Page {page_number} has too much text to index.")
    return page_text


def read_scanned_pages(data: bytes, pages: list[Page], read_picture: PictureReader) -> list[Page]:
    document = pdfium.PdfDocument(data)
    try:
        return [page if page.text.strip() else read_scanned_page(document, page, read_picture) for page in pages]
    finally:
        document.close()


def read_scanned_page(document: pdfium.PdfDocument, page: Page, read_picture: PictureReader) -> Page:
    picture = render_page(document, page.number)
    if picture is None:
        return page
    return make_text_page(page.number, read_picture(picture))


def render_page(document: pdfium.PdfDocument, page_number: int) -> Image.Image | None:
    try:
        page = document[page_number - 1]
    except pdfium.PdfiumError:
        return None
    try:
        is_blank = next(page.get_objects(max_depth=1), None) is None
        if is_blank:
            return None
        return page.render(scale=SCAN_LONG_SIDE / max(page.get_size())).to_pil().convert("RGB")
    finally:
        page.close()


def clean_page_text(raw_text: str) -> str:
    joined = raw_text.replace(LINE_BREAK_HYPHEN, "").replace("\r\n", "\n")
    return CONTROL_CHARACTERS.sub(" ", joined)
