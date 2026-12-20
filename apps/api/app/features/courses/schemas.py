from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, Field, StringConstraints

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


class CourseNameRequest(BaseModel):
    name: CourseName


class CourseDocumentsRequest(BaseModel):
    document_ids: list[UUID] = Field(max_length=MAX_COURSE_DOCUMENTS)


class CourseDocumentOut(BaseModel):
    id: UUID
    display_name: str
    file_type: Literal["pdf", "text", "slides"]


class CourseOut(BaseModel):
    id: UUID
    name: str
    created_at: datetime
    documents: list[CourseDocumentOut]
