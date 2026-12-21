import re
from collections.abc import Callable
from dataclasses import dataclass

import pypdfium2 as pdfium

from app.core.file_types import FileType
from app.core.schemas import js_length
from app.features.indexing.errors import IndexingError
from app.features.indexing.slide_text import read_slides

CHUNK_SIZE = 1200
CHUNK_OVERLAP = 160
MAX_CHUNKS = 10000
MAX_PAGES = 1000
MAX_PAGE_TEXT = 60_000
LINE_BREAK_HYPHEN = "￾"
CONTROL_CHARACTERS = re.compile(r"[\x00-\x08\x0b-\x1f\x7f]")
UNREADABLE_PDF_MESSAGE = "The text in this PDF couldn't be read."


@dataclass(frozen=True)
class TextChunk:
    text: str
    location: dict


@dataclass(frozen=True)
class FileChunker:
    chunk: Callable[[bytes], list[TextChunk]]
    can_be_empty: bool


def chunk_file(data: bytes, file_type: FileType) -> list[TextChunk]:
    chunker = CHUNKERS[file_type]
    chunks = chunker.chunk(data)

    if not chunks and not chunker.can_be_empty:
        raise IndexingError("No text could be found in this file. Scanned PDFs are not supported yet.")
    if len(chunks) > MAX_CHUNKS:
        raise IndexingError("This file has too much text to index.")
    return chunks


def chunk_pdf(data: bytes) -> list[TextChunk]:
    chunks = []
    for page_number, page_text in enumerate(read_pdf_pages(data), start=1):
        for start, end in split_into_ranges(page_text):
            text = page_text[start:end].strip()
            if text:
                location = {"kind": "pdf", "page": page_number}
                chunks.append(TextChunk(text, location))
    return chunks


def chunk_slides(data: bytes) -> list[TextChunk]:
    chunks = []
    for slide_number, slide_text in enumerate(read_slides(data), start=1):
        for start, end in split_into_ranges(slide_text):
            text = slide_text[start:end].strip()
            if text:
                location = {"kind": "slide", "slide": slide_number}
                chunks.append(TextChunk(text, location))
    return chunks


def read_pdf_pages(data: bytes) -> list[str]:
    try:
        document = pdfium.PdfDocument(data)
    except Exception:
        raise IndexingError(UNREADABLE_PDF_MESSAGE) from None

    try:
        page_count = len(document)
        if page_count > MAX_PAGES:
            raise IndexingError(f"PDFs can have at most {MAX_PAGES} pages.")
        return [read_page_text(document, page_number) for page_number in range(1, page_count + 1)]
    except IndexingError:
        raise
    except Exception:
        raise IndexingError(UNREADABLE_PDF_MESSAGE) from None
    finally:
        document.close()


def read_page_text(document: pdfium.PdfDocument, page_number: int) -> str:
    page = document[page_number - 1]
    text_page = page.get_textpage()
    raw_text = text_page.get_text_range()
    text_page.close()
    page.close()

    page_text = clean_page_text(raw_text)
    if len(page_text) > MAX_PAGE_TEXT:
        raise IndexingError(f"Page {page_number} has too much text to index.")
    return page_text


def clean_page_text(raw_text: str) -> str:
    joined = raw_text.replace(LINE_BREAK_HYPHEN, "").replace("\r\n", "\n")
    return CONTROL_CHARACTERS.sub(" ", joined)


def chunk_text_file(text: str) -> list[TextChunk]:
    chunks = []

    previous_start = 0
    js_position_of_previous_start = 0

    for start, end in split_into_ranges(text):
        js_position_of_previous_start += js_length(text[previous_start:start])
        previous_start = start

        piece = text[start:end]
        stripped = piece.strip()
        if not stripped:
            continue

        leading_space = piece[: len(piece) - len(piece.lstrip())]
        js_start = js_position_of_previous_start + js_length(leading_space)
        js_end = js_start + js_length(stripped)
        location = {"kind": "text", "start": js_start, "end": js_end}
        chunks.append(TextChunk(stripped, location))

    return chunks


def split_into_ranges(text: str) -> list[tuple[int, int]]:
    ranges = []
    start = 0
    while start < len(text):
        end = min(len(text), start + CHUNK_SIZE)

        if end < len(text):
            last_space = max(text.rfind(space, start + CHUNK_SIZE // 2, end) for space in (" ", "\n", "\t"))
            if last_space != -1:
                end = last_space + 1

        ranges.append((start, end))
        if end == len(text):
            break
        start = end - CHUNK_OVERLAP

    return ranges


def chunk_text_bytes(data: bytes) -> list[TextChunk]:
    return chunk_text_file(data.decode("utf-8-sig"))


CHUNKERS: dict[FileType, FileChunker] = {
    "pdf": FileChunker(chunk=chunk_pdf, can_be_empty=False),
    "slides": FileChunker(chunk=chunk_slides, can_be_empty=True),
    "text": FileChunker(chunk=chunk_text_bytes, can_be_empty=False),
}
