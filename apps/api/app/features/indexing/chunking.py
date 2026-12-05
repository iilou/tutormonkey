from dataclasses import dataclass
from io import BytesIO

from pypdf import PdfReader, apply_configuration

from app.core.schemas import js_length

CHUNK_SIZE = 1200
CHUNK_OVERLAP = 160
MAX_CHUNKS = 10000
MAX_PAGES = 1000
MAX_PAGE_TEXT = 60_000
MAX_DECOMPRESSED_STREAM_BYTES = 50 * 1024 * 1024


class IndexingError(Exception):
    pass


@dataclass(frozen=True)
class TextChunk:
    text: str
    location: dict


def chunk_file(data: bytes, file_type: str) -> list[TextChunk]:
    if file_type == "pdf":
        chunks = chunk_pdf(data)
    else:
        chunks = chunk_text_file(data.decode("utf-8-sig"))

    if not chunks:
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


def read_pdf_pages(data: bytes) -> list[str]:
    pages = []
    try:
        with apply_configuration(
            array_based_stream_maximum_output_length=MAX_DECOMPRESSED_STREAM_BYTES,
            zlib_maximum_output_length=MAX_DECOMPRESSED_STREAM_BYTES,
            lzw_maximum_output_length=MAX_DECOMPRESSED_STREAM_BYTES,
            run_length_maximum_output_length=MAX_DECOMPRESSED_STREAM_BYTES,
            brotli_maximum_output_length=MAX_DECOMPRESSED_STREAM_BYTES,
            stream_decoding_work_maximum_length=4 * MAX_DECOMPRESSED_STREAM_BYTES,
        ):
            reader = PdfReader(BytesIO(data), strict=True)
            if len(reader.pages) > MAX_PAGES:
                raise IndexingError(f"PDFs can have at most {MAX_PAGES} pages.")

            for page_number, page in enumerate(reader.pages, start=1):
                page_text = page.extract_text().replace("\x00", "")
                if len(page_text) > MAX_PAGE_TEXT:
                    raise IndexingError(f"Page {page_number} has too much text to index.")
                pages.append(page_text)
    except IndexingError:
        raise
    except Exception:
        raise IndexingError("The text in this PDF couldn't be read.") from None
    return pages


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
