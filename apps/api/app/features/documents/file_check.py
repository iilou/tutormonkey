import re
import zipfile
from io import BytesIO
from typing import Literal

from pptx import Presentation
from pypdf import PdfReader

BAD_TEXT_CHARACTERS = re.compile(r"[\x00-\x08\x0b\x0e-\x1f\x7f-\x9f]")
MAX_SLIDES = 1000
MAX_ZIP_ENTRIES = 4000
MAX_UNPACKED_BYTES = 250 * 1024 * 1024
MAX_ENTRY_BYTES = 32 * 1024 * 1024
MAX_XML_BYTES = 50 * 1024 * 1024
MEDIA_FOLDER = "ppt/media/"
OLE_SIGNATURE = b"\xd0\xcf\x11\xe0"
ZIP_SIGNATURE = b"PK\x03\x04"
PRESENTATION_CONTENT_TYPE = b"application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"
UNREADABLE_SLIDES_MESSAGE = "The file is not a readable PowerPoint file."


class InvalidFile(Exception):
    pass


def check_file(data: bytes, title: str) -> Literal["pdf", "slides", "text"]:
    lower_title = title.lower()
    looks_like_pdf = data.startswith(b"%PDF-") or lower_title.endswith(".pdf")
    if looks_like_pdf:
        check_pdf(data)
        return "pdf"

    looks_like_slides = data.startswith(ZIP_SIGNATURE) or lower_title.endswith(".pptx")
    if looks_like_slides:
        check_slides(data)
        return "slides"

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


def check_slides(data: bytes) -> None:
    if data.startswith(OLE_SIGNATURE):
        raise InvalidFile("Password-protected presentations are not supported.")

    check_slides_archive(data)

    try:
        slide_count = len(Presentation(BytesIO(data)).slides)
    except Exception:
        raise InvalidFile(UNREADABLE_SLIDES_MESSAGE) from None

    if slide_count == 0:
        raise InvalidFile("The presentation has no slides.")
    if slide_count > MAX_SLIDES:
        raise InvalidFile(f"Presentations can have at most {MAX_SLIDES} slides.")


def check_slides_archive(data: bytes) -> None:
    try:
        with zipfile.ZipFile(BytesIO(data)) as archive:
            entries = archive.infolist()
            if is_archive_too_large(entries):
                raise InvalidFile("This presentation is too large to open.")
            content_types = archive.read("[Content_Types].xml")
    except InvalidFile:
        raise
    except Exception:
        raise InvalidFile(UNREADABLE_SLIDES_MESSAGE) from None

    if PRESENTATION_CONTENT_TYPE not in content_types:
        raise InvalidFile(UNREADABLE_SLIDES_MESSAGE)


def is_archive_too_large(entries: list[zipfile.ZipInfo]) -> bool:
    unpacked_bytes = sum(entry.file_size for entry in entries)
    xml_bytes = sum(entry.file_size for entry in entries if not entry.filename.startswith(MEDIA_FOLDER))
    largest_entry = max((entry.file_size for entry in entries), default=0)
    has_too_many_entries = len(entries) > MAX_ZIP_ENTRIES
    return (
        has_too_many_entries
        or unpacked_bytes > MAX_UNPACKED_BYTES
        or xml_bytes > MAX_XML_BYTES
        or largest_entry > MAX_ENTRY_BYTES
    )


def check_text(data: bytes) -> None:
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise InvalidFile("Upload a PDF, a PowerPoint file or a UTF-8 text file.") from None

    if not text.strip() or BAD_TEXT_CHARACTERS.search(text):
        raise InvalidFile("Upload a PDF, a PowerPoint file or a UTF-8 text file.")
