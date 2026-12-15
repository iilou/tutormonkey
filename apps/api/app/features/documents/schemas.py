from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

Title = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True,
        min_length=1,
        max_length=255,
        pattern=r"^[^\x00-\x1f\x7f]+$",
    ),
]


class UploadRequest(BaseModel):
    title: Title
    file_size: int = Field(ge=1)


class RenameRequest(BaseModel):
    display_name: Title


class CurrentCourseRequest(BaseModel):
    course_id: UUID | None


class UploadResponse(BaseModel):
    document_id: UUID
    upload_url: str
    headers: dict[str, str]


class PdfPosition(BaseModel):
    page: int = Field(ge=1)


class TextPosition(BaseModel):
    offset: int = Field(ge=0)


class SlidePosition(BaseModel):
    slide: int = Field(ge=1)


ReadingPosition = PdfPosition | TextPosition | SlidePosition


class DocumentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    title: str
    display_name: str
    file_type: Literal["pdf", "text", "slides"]
    file_size: int
    upload_status: Literal["pending", "available", "failed"]
    index_status: Literal["queued", "processing", "ready", "failed"] | None
    index_error: str | None
    reading_position: ReadingPosition | None
    current_course_id: UUID | None
    created_at: datetime


class ContentUrlOut(BaseModel):
    content_url: str
