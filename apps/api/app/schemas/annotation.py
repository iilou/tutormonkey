from datetime import UTC, datetime
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict, field_validator

from app.schemas.citation import Citation
from app.schemas.reader_context import ReaderSource


class SaveAnnotationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    message_id: UUID


class AnnotationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True, hide_input_in_errors=True)

    id: UUID
    document_id: UUID
    message_id: UUID | None
    content: str
    sources: list[ReaderSource]
    citations: list[Citation] | None = None
    created_at: AwareDatetime

    @field_validator("created_at")
    @classmethod
    def as_utc(cls, value: datetime) -> datetime:
        return value.astimezone(UTC)
