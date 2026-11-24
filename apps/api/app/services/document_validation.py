import re
from io import BytesIO
from typing import Literal

from pypdf import PdfReader

DISALLOWED_TEXT_CONTROLS = re.compile(r"[\x00-\x08\x0b\x0e-\x1f\x7f-\x9f]")


class InvalidDocument(Exception):
    pass


def validate_document(data: bytes, title: str) -> Literal["pdf", "text"]:
    if data.startswith(b"%PDF-") or title.lower().endswith(".pdf"):
        try:
            reader = PdfReader(BytesIO(data), strict=True)
            if reader.is_encrypted:
                raise InvalidDocument("Encrypted PDFs are not supported.")
            if not reader.pages:
                raise InvalidDocument("The PDF contains no pages.")
        except InvalidDocument:
            raise
        except Exception:
            # Parser exceptions can contain excerpts from the uploaded file.
            raise InvalidDocument("The file is not a readable PDF.") from None
        return "pdf"

    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise InvalidDocument("Use a PDF or readable UTF-8 text file.") from None
    if not text or DISALLOWED_TEXT_CONTROLS.search(text):
        raise InvalidDocument("Use a PDF or readable UTF-8 text file.")
    return "text"
