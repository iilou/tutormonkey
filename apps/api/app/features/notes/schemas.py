from datetime import datetime
from typing import Annotated, Self
from uuid import UUID

from pydantic import BaseModel, BeforeValidator, StringConstraints, model_validator

from app.core.schemas import CitationOut, Location, PageNumber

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
    StringConstraints(strip_whitespace=True, max_length=MAX_CONTENT_CHARACTERS),
    BeforeValidator(remove_null_characters),
]


class NoteText(BaseModel):
    title: Title = ""
    content: Content

    @model_validator(mode="after")
    def needs_a_title_or_text(self) -> Self:
        if not self.title and not self.content:
            raise ValueError("Write a title or some text.")
        return self


class CreateNoteInput(NoteText):
    parent_id: UUID | None = None
    after_id: UUID | None = None


class UpdateNoteInput(NoteText):
    pass


class PlaceNoteInput(BaseModel):
    parent_id: UUID | None = None
    before_id: UUID | None = None


class SaveReplyInput(BaseModel):
    open_document_id: UUID


class LinkPageInput(BaseModel):
    document_id: UUID
    page: PageNumber


class PageLinkOut(BaseModel):
    id: UUID
    document_id: UUID
    display_name: str
    location: Location


class NoteOut(BaseModel):
    id: UUID
    course_id: UUID
    message_id: UUID | None
    parent_id: UUID | None
    title: str
    content: str
    citations: list[CitationOut]
    page_links: list[PageLinkOut]
    created_at: datetime
