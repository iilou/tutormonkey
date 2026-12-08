from datetime import datetime
from uuid import UUID

from pydantic import BaseModel

from app.core.schemas import CitationOut, Location


class SaveAnnotationInput(BaseModel):
    message_id: UUID


class AnnotationOut(BaseModel):
    id: UUID
    document_id: UUID
    message_id: UUID | None
    content: str
    sources: list[Location]
    citations: list[CitationOut]
    created_at: datetime
