from uuid import UUID

from pydantic import BaseModel


class LibraryPassage(BaseModel):
    chunk_id: UUID
    score: float
    document_id: UUID
    display_name: str
    location: dict
    text: str
