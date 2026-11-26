from dataclasses import dataclass
from uuid import UUID

from app.schemas.reader_context import ReaderSource


@dataclass(frozen=True, slots=True)
class EvidencePassage:
    document_id: UUID
    index_id: UUID
    chunk_id: UUID
    title: str
    location: ReaderSource
    content: str
    score: float
