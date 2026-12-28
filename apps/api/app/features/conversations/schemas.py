from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, StringConstraints

from app.core.schemas import CitationOut

Title = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True,
        min_length=1,
        max_length=255,
        pattern=r"^[^\x00-\x1f\x7f]+$",
    ),
]


class ConversationTitle(BaseModel):
    title: Title


class ConversationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    title: str
    created_at: datetime
    last_activity_at: datetime


class SavedNoteOut(BaseModel):
    id: UUID
    course_id: UUID
    course_name: str


class MessageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    role: Literal["user", "assistant"]
    content: str
    status: Literal["completed", "stopped", "failed"]
    model: str | None
    scope: Literal["global", "document", "course", "none"] | None
    citations: list[CitationOut]
    note: SavedNoteOut | None
    has_quiz: bool
    is_quiz_intro: bool
    created_at: datetime
