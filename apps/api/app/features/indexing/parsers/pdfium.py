from dataclasses import replace

import pypdfium2 as pdfium

from app.features.indexing.errors import IndexingError
from app.features.indexing.parsers.figures import find_figures
from app.features.indexing.parsers.pages import Page, PictureReader, join_lines, make_text_page
from app.features.indexing.parsers.pdf_layout import clean_page_text, open_page, read_stored_figures, render_page
from app.features.indexing.parsers.scans import find_scanned_pages

MAX_PAGES = 1000
MAX_PAGE_TEXT = 60_000
MIN_OCR_GAIN = 2
UNREADABLE_PDF_MESSAGE = "The text in this PDF couldn't be read."


def parse_pdf(data: bytes, read_picture: PictureReader | None = None) -> list[Page]:
    pages = read_stored_text(data)
    document = pdfium.PdfDocument(data)
    try:
        if read_picture is None:
            return [add_stored_figures(document, page) for page in pages]
        scanned = find_scanned_pages(document, pages)
        return [
            read_scanned_page(document, page, read_picture)
            if page.number in scanned
            else add_stored_figures(document, page)
            for page in pages
        ]
    finally:
        document.close()


def add_stored_figures(document: pdfium.PdfDocument, page: Page) -> Page:
    if not page.text.strip():
        return page
    return replace(page, blocks=[*page.blocks, *read_stored_figures(document, page.number)])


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


def read_scanned_page(document: pdfium.PdfDocument, page: Page, read_picture: PictureReader) -> Page:
    with open_page(document, page.number) as opened:
        picture = render_page(opened).to_pil().convert("RGB")
    lines = read_picture(picture)
    text = join_lines(lines)
    adds_little = len(text) < len(page.text.strip()) * MIN_OCR_GAIN
    if adds_little:
        return add_stored_figures(document, page)
    scanned = make_text_page(page.number, text)
    return replace(scanned, blocks=[*scanned.blocks, *find_figures(picture, lines, [])])
