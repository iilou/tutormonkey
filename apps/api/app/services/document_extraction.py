from collections.abc import Iterator
from io import BytesIO
from typing import Literal

from pypdf import PdfReader, apply_configuration
from pypdf.errors import LimitReachedError

from app.schemas.ingestion import ExtractedChunk
from app.schemas.reader_context import PdfSource, TextSource, utf16_length

CHUNK_SIZE = 1200
CHUNK_OVERLAP = 160
MAX_PAGES = 500
MAX_PAGE_TEXT = 60_000
MAX_PAGE_CONTENT_BYTES = 4 * 1024 * 1024
MAX_CHUNKS = 256
EXTRACTION_CONFIG = {
    "version": 1, "chunk_size_codepoints": CHUNK_SIZE, "overlap_codepoints": CHUNK_OVERLAP,
    "max_pages": MAX_PAGES, "max_page_text": MAX_PAGE_TEXT, "max_chunks": MAX_CHUNKS,
    "max_page_content_bytes": MAX_PAGE_CONTENT_BYTES,
}


class ExtractionFailed(Exception):
    pass


def chunk_text(value: str, *, page: int | None = None) -> Iterator[ExtractedChunk]:
    start = offset = 0
    while start < len(value):
        end = min(len(value), start + CHUNK_SIZE)
        if end < len(value):
            boundary = max(value.rfind(separator, start + CHUNK_SIZE // 2, end)
                           for separator in (" ", "\n", "\t"))
            if boundary != -1:
                end = boundary + 1
        raw = value[start:end]
        content = raw.strip()
        if content:
            if page is not None:
                location = PdfSource(kind="pdf", page=page)
            else:
                begin = offset + utf16_length(raw[:len(raw) - len(raw.lstrip())])
                location = TextSource(kind="text", start=begin, end=begin + utf16_length(content))
            yield ExtractedChunk(content, location)
        if end == len(value):
            break
        next_start = end - CHUNK_OVERLAP
        if page is None:
            offset += utf16_length(value[start:next_start])
        start = next_start


def pdf_chunks(data: bytes) -> Iterator[ExtractedChunk]:
    try:
        with apply_configuration(
            array_based_stream_maximum_output_length=MAX_PAGE_CONTENT_BYTES,
            zlib_maximum_output_length=MAX_PAGE_CONTENT_BYTES,
            lzw_maximum_output_length=MAX_PAGE_CONTENT_BYTES,
            run_length_maximum_output_length=MAX_PAGE_CONTENT_BYTES,
            brotli_maximum_output_length=MAX_PAGE_CONTENT_BYTES,
            stream_decoding_work_maximum_length=4 * MAX_PAGE_CONTENT_BYTES,
        ):
            reader = PdfReader(BytesIO(data), strict=True)
            if reader.is_encrypted:
                raise ExtractionFailed("encrypted_pdf")
            for number, page in enumerate(reader.pages, start=1):
                if number > MAX_PAGES:
                    raise ExtractionFailed("extraction_limit")
                contents = page.get_contents()
                if contents is not None and len(contents.get_data()) > MAX_PAGE_CONTENT_BYTES:
                    raise ExtractionFailed("extraction_limit")
                value = page.extract_text()
                if len(value) > MAX_PAGE_TEXT:
                    raise ExtractionFailed("extraction_limit")
                yield from chunk_text(value.replace("\x00", ""), page=number)
    except LimitReachedError:
        raise ExtractionFailed("extraction_limit") from None
    except ExtractionFailed:
        raise
    except Exception:
        raise ExtractionFailed("pdf_extraction_failed") from None


def extract_chunks(data: bytes, file_type: Literal["pdf", "text"]) -> list[ExtractedChunk]:
    try:
        chunks = pdf_chunks(data) if file_type == "pdf" else chunk_text(data.decode("utf-8-sig"))
    except UnicodeDecodeError:
        raise ExtractionFailed("invalid_text") from None
    extracted = []
    for chunk in chunks:
        if len(extracted) == MAX_CHUNKS:
            raise ExtractionFailed("extraction_limit")
        extracted.append(chunk)
    if not extracted:
        raise ExtractionFailed("no_extractable_text")
    return extracted
