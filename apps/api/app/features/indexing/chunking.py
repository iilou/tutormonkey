from collections.abc import Iterator
from dataclasses import dataclass
from itertools import groupby

from app.core.file_types import FILE_TYPES, FileType
from app.features.indexing.errors import IndexingError
from app.features.indexing.parsers.pages import Block, FigureBlock, Page, TableBlock
from app.features.indexing.parsers.registry import can_read_scans, choose_parser

CHUNK_SIZE = 1200
CHUNK_OVERLAP = 160
MAX_CHUNKS = 10000
DESCRIPTION_LABEL = "In the picture: "
NO_READABLE_TEXT_MESSAGE = "No readable text could be found in this file."
SCANS_NOT_SUPPORTED_MESSAGE = "No text could be found in this file. Scanned PDFs are not supported yet."


@dataclass(frozen=True)
class TextChunk:
    text: str
    location: dict
    figure_number: str | None = None


@dataclass(frozen=True)
class ChunkRules:
    number_key: str
    can_be_empty: bool


def parse_file(data: bytes, file_type: FileType) -> list[Page]:
    parse = choose_parser(file_type)
    pages = parse(data)
    has_text = any(page.text.strip() for page in pages)
    if not has_text and not CHUNK_RULES[file_type].can_be_empty:
        message = NO_READABLE_TEXT_MESSAGE if can_read_scans(file_type) else SCANS_NOT_SUPPORTED_MESSAGE
        raise IndexingError(message)
    return pages


def chunk_pages(pages: list[Page], file_type: FileType) -> list[TextChunk]:
    location_kind = FILE_TYPES[file_type].location_kind
    number_key = CHUNK_RULES[file_type].number_key
    chunks = []
    for page in pages:
        location = {"kind": location_kind, number_key: page.number}
        for text, figure_number in split_blocks(page.blocks):
            chunks.append(TextChunk(text, location, figure_number))
    if len(chunks) > MAX_CHUNKS:
        raise IndexingError("This file has too much text to index.")
    return chunks


def split_blocks(blocks: list[Block]) -> Iterator[tuple[str, str | None]]:
    for kind, group in groupby(blocks, key=type):
        if kind is FigureBlock:
            yield from ((text, figure.number) for figure in group if (text := join_figure(figure)))
        elif kind is TableBlock:
            yield from ((text, None) for table in group for text in split_table(table))
        else:
            yield from ((text, None) for text in split_text("\n".join(block.text for block in group)))


def join_figure(figure: FigureBlock) -> str:
    if not figure.number and not figure.description:
        return ""
    label = f"Figure {figure.number}" if figure.number else ""
    description = f"{DESCRIPTION_LABEL}{figure.description}" if figure.description else ""
    caption = f"{label} {figure.caption}".strip()
    room = CHUNK_SIZE - len(description) - 1
    return f"{caption[:room]}\n{description}".strip()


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
