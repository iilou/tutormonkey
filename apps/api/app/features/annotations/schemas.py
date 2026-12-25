from datetime import datetime
from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, BeforeValidator, StringConstraints

from app.core.schemas import CitationOut, PageNumber

MAX_TITLE_CHARACTERS = 120
MAX_CONTENT_CHARACTERS = 20_000


def remove_null_characters(value: object) -> object:
    if isinstance(value, str):
        return value.replace("\x00", "")
    return value


def join_lines(value: object) -> object:
    if isinstance(value, str):
        return " ".join(value.replace("\x00", "").split())
    return value


Title = Annotated[str, StringConstraints(max_length=MAX_TITLE_CHARACTERS), BeforeValidator(join_lines)]
Content = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_CONTENT_CHARACTERS),
    BeforeValidator(remove_null_characters),
]


class CreateAnnotationInput(BaseModel):
    page: PageNumber
    title: Title = ""
    content: Content


class UpdateAnnotationInput(BaseModel):
    title: Title = ""
    content: Content


class SaveReplyInput(BaseModel):
    open_document_id: UUID
    open_page: PageNumber


class AnnotationOut(BaseModel):
    id: UUID
    document_id: UUID
    message_id: UUID | None
    page: int
    title: str
    content: str
    citations: list[CitationOut]
    created_at: datetime
