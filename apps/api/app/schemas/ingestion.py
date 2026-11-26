from dataclasses import dataclass

from app.schemas.reader_context import ReaderSource


@dataclass(frozen=True, slots=True)
class ExtractedChunk:
    content: str
    location: ReaderSource
