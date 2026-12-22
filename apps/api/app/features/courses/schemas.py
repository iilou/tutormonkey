from datetime import datetime
from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, Field, StringConstraints

from app.core.file_types import FileType

MAX_COURSE_DOCUMENTS = 1000

CourseName = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True,
        min_length=1,
        max_length=100,
        pattern=r"^[^\x00-\x1f\x7f]+$",
    ),
]


CourseDescription = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True,
        max_length=500,
        pattern=r"^[^\x00-\x1f\x7f]*$",
    ),
]


class CourseNameRequest(BaseModel):
    name: CourseName


class CourseUpdateRequest(BaseModel):
    name: CourseName | None = None
    description: CourseDescription | None = None


class CourseDocumentsRequest(BaseModel):
    document_ids: list[UUID] = Field(max_length=MAX_COURSE_DOCUMENTS)


class CourseDocumentOut(BaseModel):
    id: UUID
    display_name: str
    file_type: FileType


class CourseOut(BaseModel):
    id: UUID
    name: str
    description: str
    created_at: datetime
    documents: list[CourseDocumentOut]
