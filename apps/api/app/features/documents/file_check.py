import re
from io import BytesIO
from typing import Literal

from pypdf import PdfReader

BAD_TEXT_CHARACTERS = re.compile(r"[\x00-\x08\x0b\x0e-\x1f\x7f-\x9f]")


class InvalidFile(Exception):
    pass


def check_file(data: bytes, title: str) -> Literal["pdf", "text"]:
    looks_like_pdf = data.startswith(b"%PDF-") or title.lower().endswith(".pdf")
    if looks_like_pdf:
        check_pdf(data)
        return "pdf"

    check_text(data)
    return "text"


def check_pdf(data: bytes) -> None:
    try:
        reader = PdfReader(BytesIO(data), strict=True)
        is_encrypted = reader.is_encrypted
        page_count = len(reader.pages)
    except Exception:
        raise InvalidFile("The file is not a readable PDF.") from None

    if is_encrypted:
        raise InvalidFile("Encrypted PDFs are not supported.")
    if page_count == 0:
        raise InvalidFile("The PDF has no pages.")


def check_text(data: bytes) -> None:
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise InvalidFile("Upload a PDF or a UTF-8 text file.") from None

    if not text.strip() or BAD_TEXT_CHARACTERS.search(text):
        raise InvalidFile("Upload a PDF or a UTF-8 text file.")
