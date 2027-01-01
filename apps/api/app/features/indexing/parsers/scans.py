import pypdfium2 as pdfium
import pypdfium2.raw as pdfium_raw

from app.features.indexing.errors import IndexingError
from app.features.indexing.parsers.pages import Page
from app.features.indexing.parsers.pdf_layout import measure_area, open_page

MAX_SCANNED_PAGES = 150
MAX_STAMP_TEXT = 150
MIN_SCAN_SHARE = 0.8


def find_scanned_pages(document: pdfium.PdfDocument, pages: list[Page]) -> set[int]:
    scanned = {page.number for page in pages if is_scanned_page(document, page)}
    if len(scanned) > MAX_SCANNED_PAGES:
        raise IndexingError(
            f"This PDF has {len(scanned)} scanned pages, and at most {MAX_SCANNED_PAGES} can be read. "
            "Split it into smaller files and upload those."
        )
    return scanned


def is_scanned_page(document: pdfium.PdfDocument, page: Page) -> bool:
    stored_text = page.text.strip()
    if len(stored_text) > MAX_STAMP_TEXT:
        return False
    with open_page(document, page.number) as opened:
        if opened is None:
            return False
        if not stored_text:
            return next(opened.get_objects(max_depth=1), None) is not None
        return measure_picture_share(opened) >= MIN_SCAN_SHARE


def measure_picture_share(page: pdfium.PdfPage) -> float:
    try:
        pictures = page.get_objects([pdfium_raw.FPDF_PAGEOBJ_IMAGE], max_depth=1)
        covered = sum(measure_area(picture.get_bounds()) for picture in pictures)
    except pdfium.PdfiumError:
        return 0
    return covered / (page.get_width() * page.get_height())
