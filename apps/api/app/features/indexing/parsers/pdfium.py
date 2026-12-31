from dataclasses import replace

import pypdfium2 as pdfium

from app.features.indexing.errors import IndexingError
from app.features.indexing.parsers.figures import find_figures
from app.features.indexing.parsers.pages import Page, PictureReader, join_lines, make_text_page
from app.features.indexing.parsers.pdf_layout import clean_page_text, open_page, read_stored_figures, render_page

MAX_PAGES = 1000
MAX_PAGE_TEXT = 60_000
UNREADABLE_PDF_MESSAGE = "The text in this PDF couldn't be read."


def parse_pdf(data: bytes, read_picture: PictureReader | None = None) -> list[Page]:
    pages = read_stored_text(data)
    document = pdfium.PdfDocument(data)
    try:
        return [read_pictures(document, page, read_picture) for page in pages]
    finally:
        document.close()


def read_pictures(document: pdfium.PdfDocument, page: Page, read_picture: PictureReader | None) -> Page:
    if page.text.strip():
        return replace(page, blocks=[*page.blocks, *read_stored_figures(document, page.number)])
    if read_picture is None:
        return page
    return read_scanned_page(document, page, read_picture)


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
        is_blank = opened is None or next(opened.get_objects(max_depth=1), None) is None
        if is_blank:
            return page
        picture = render_page(opened).to_pil().convert("RGB")
    lines = read_picture(picture)
    scanned = make_text_page(page.number, join_lines(lines))
    return replace(scanned, blocks=[*scanned.blocks, *find_figures(picture, lines, [])])
