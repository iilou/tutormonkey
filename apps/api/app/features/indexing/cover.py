import logging
from io import BytesIO

import pypdfium2 as pdfium

from app.core import storage
from app.core.models import Document

COVER_WIDTH = 320
COVER_QUALITY = 75
COVER_CONTENT_TYPE = "image/webp"
MAX_COVER_HEIGHT = COVER_WIDTH * 3

logger = logging.getLogger("indexing")


def save_cover(document: Document, data: bytes) -> str | None:
    if document.file_type != "pdf":
        return None

    try:
        image = render_first_page(data)
        cover_key = f"covers/{document.user_id}/{document.id}.webp"
        storage.write_file(cover_key, image, COVER_CONTENT_TYPE)
    except Exception:
        logger.warning("Could not make a cover for document %s.", document.id, exc_info=True)
        return None
    return cover_key


def render_first_page(data: bytes) -> bytes:
    document = pdfium.PdfDocument(data)
    try:
        page = document[0]
        width, height = page.get_size()
        scale = min(COVER_WIDTH / width, MAX_COVER_HEIGHT / height)
        bitmap = page.render(scale=scale)
        image = bitmap.to_pil()
        page.close()
    finally:
        document.close()

    output = BytesIO()
    image.convert("RGB").save(output, format="WEBP", quality=COVER_QUALITY)
    return output.getvalue()
