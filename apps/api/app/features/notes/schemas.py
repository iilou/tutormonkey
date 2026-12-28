from datetime import datetime
from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, BeforeValidator, StringConstraints

from app.core.schemas import CitationOut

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


class CreateNoteInput(BaseModel):
    title: Title = ""
    content: Content


class UpdateNoteInput(BaseModel):
    title: Title = ""
    content: Content


class SaveReplyInput(BaseModel):
    open_document_id: UUID


class NoteOut(BaseModel):
    id: UUID
    course_id: UUID
    message_id: UUID | None
    title: str
    content: str
    citations: list[CitationOut]
    created_at: datetime
