from collections.abc import Iterator
from dataclasses import dataclass
from itertools import groupby

from app.core.file_types import FILE_TYPES, FileType
from app.features.indexing.errors import IndexingError
from app.features.indexing.parsers.pages import Block, Page, TableBlock
from app.features.indexing.parsers.registry import can_read_scans, choose_parser

CHUNK_SIZE = 1200
CHUNK_OVERLAP = 160
MAX_CHUNKS = 10000
NO_READABLE_TEXT_MESSAGE = "No readable text could be found in this file."
SCANS_NOT_SUPPORTED_MESSAGE = "No text could be found in this file. Scanned PDFs are not supported yet."


@dataclass(frozen=True)
class TextChunk:
    text: str
    location: dict


@dataclass(frozen=True)
class ChunkRules:
    number_key: str
    can_be_empty: bool


def chunk_file(data: bytes, file_type: FileType) -> list[TextChunk]:
    parse = choose_parser(file_type)
    chunks = chunk_pages(parse(data), file_type)

    if not chunks and not CHUNK_RULES[file_type].can_be_empty:
        message = NO_READABLE_TEXT_MESSAGE if can_read_scans(file_type) else SCANS_NOT_SUPPORTED_MESSAGE
        raise IndexingError(message)
    if len(chunks) > MAX_CHUNKS:
        raise IndexingError("This file has too much text to index.")
    return chunks


def chunk_pages(pages: list[Page], file_type: FileType) -> list[TextChunk]:
    location_kind = FILE_TYPES[file_type].location_kind
    number_key = CHUNK_RULES[file_type].number_key
    chunks = []
    for page in pages:
        for text in split_blocks(page.blocks):
            location = {"kind": location_kind, number_key: page.number}
            chunks.append(TextChunk(text, location))
    return chunks


def split_blocks(blocks: list[Block]) -> Iterator[str]:
    for is_table, group in groupby(blocks, key=lambda block: isinstance(block, TableBlock)):
        if is_table:
            for table in group:
                yield from split_table(table)
        else:
            yield from split_text("\n".join(block.text for block in group))


def split_table(table: TableBlock) -> Iterator[str]:
    room = CHUNK_SIZE - len(table.header) - 1
    if room < CHUNK_SIZE // 2:
        yield from split_text(table.text)
        return

    lines: list[str] = []
    for row in table.rows:
        for line in split_text(row, room):
            is_full = len("\n".join([*lines, line])) > room
            if is_full:
                yield join_table(table.header, lines)
                lines = []
            lines.append(line)
    if lines or table.header:
        yield join_table(table.header, lines)


def join_table(header: str, lines: list[str]) -> str:
    return "\n".join(line for line in (header, *lines) if line)


def split_text(text: str, size: int = CHUNK_SIZE) -> Iterator[str]:
    for start, end in split_into_ranges(text, size):
        part = text[start:end].strip()
        if part:
            yield part


def split_into_ranges(text: str, size: int = CHUNK_SIZE) -> list[tuple[int, int]]:
    ranges = []
    start = 0
    while start < len(text):
        end = min(len(text), start + size)

        if end < len(text):
            last_space = max(text.rfind(space, start + size // 2, end) for space in (" ", "\n", "\t"))
            if last_space != -1:
                end = last_space + 1

        ranges.append((start, end))
        if end == len(text):
            break
        start = end - CHUNK_OVERLAP

    return ranges


CHUNK_RULES: dict[FileType, ChunkRules] = {
    "pdf": ChunkRules(number_key="page", can_be_empty=False),
    "slides": ChunkRules(number_key="slide", can_be_empty=True),
}
