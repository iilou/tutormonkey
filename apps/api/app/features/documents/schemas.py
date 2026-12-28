from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, computed_field

from app.core import storage
from app.core.file_types import FileType
from app.core.index_status import IndexStatus

COVER_URL_SECONDS = 3600
MAX_BATCH_FILES = 10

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
    course_id: UUID | None = None
    batch_titles: list[Title] = Field(default=[], max_length=MAX_BATCH_FILES)


class RenameRequest(BaseModel):
    display_name: Title


class SectionOut(BaseModel):
    id: UUID
    title: str
    level: int
    start_page: int
    end_page: int
    children: list["SectionOut"] = []


class UploadResponse(BaseModel):
    document_id: UUID
    course_id: UUID
    upload_url: str
    headers: dict[str, str]


class DocumentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    title: str
    display_name: str
    file_type: FileType
    file_size: int
    upload_status: Literal["pending", "available", "failed"]
    index_status: IndexStatus | None
    index_error: str | None
    course_id: UUID
    created_at: datetime
    cover_key: str | None = Field(default=None, exclude=True)

    @computed_field
    @property
    def cover_url(self) -> str | None:
        if self.cover_key is None:
            return None
        return storage.sign_download_url(self.cover_key, expires_in=COVER_URL_SECONDS)


class ContentUrlOut(BaseModel):
    content_url: str
