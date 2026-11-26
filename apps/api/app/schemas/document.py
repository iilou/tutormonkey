from datetime import UTC, datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, field_validator, model_validator

MAX_SAFE_INTEGER = 9_007_199_254_740_991


class CreateDocumentUpload(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    title: Annotated[str, Field(min_length=1, max_length=255, pattern=r"^[^\x00-\x1f\x7f]+$")]
    file_size: Annotated[int, Field(strict=True, ge=1)]


class DocumentUploadResponse(BaseModel):
    document_id: UUID
    upload_url: str
    headers: dict[str, str]


class DocumentContentUrl(BaseModel):
    content_url: str


class PdfReadingPosition(BaseModel):
    model_config = ConfigDict(extra="forbid")

    page: Annotated[int, Field(strict=True, ge=1, le=MAX_SAFE_INTEGER)]


class TextReadingPosition(BaseModel):
    model_config = ConfigDict(extra="forbid")

    offset: Annotated[int, Field(strict=True, ge=0, le=MAX_SAFE_INTEGER)]


class DeletionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    title: str


class DocumentIndexStatus(BaseModel):
    status: Literal["pending", "processing", "ready", "failed"]
    active: bool
    version: int | None
    error_code: str | None = None
    can_retry: bool = False


class RetryIndexInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    version: Annotated[int, Field(strict=True, ge=1, le=2_147_483_646)]


class DocumentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True, hide_input_in_errors=True)

    id: UUID
    title: str
    file_type: Literal["pdf", "text"]
    file_size: Annotated[int, Field(ge=0)]
    upload_status: Literal["pending", "available", "failed"]
    reading_position: PdfReadingPosition | TextReadingPosition | None
    created_at: AwareDatetime
    updated_at: AwareDatetime
    indexing: DocumentIndexStatus | None = None

    @field_validator("created_at", "updated_at")
    @classmethod
    def as_utc(cls, value: datetime) -> datetime:
        return value.astimezone(UTC)

    @model_validator(mode="after")
    def validate_position_type(self) -> "DocumentResponse":
        position = self.reading_position
        if position is not None and (
            (self.file_type == "pdf") != isinstance(position, PdfReadingPosition)
        ):
            raise ValueError("Reading position must match the document type")
        return self
