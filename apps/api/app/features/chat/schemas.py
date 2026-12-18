from typing import Annotated, Literal, Self
from uuid import UUID

from pydantic import BaseModel, BeforeValidator, Field, StringConstraints, field_validator, model_validator

from app.core.ai.chat.models import CostLevel
from app.core.schemas import PdfLocation, SlideLocation, TextLocation

MAX_QUESTION_CHARACTERS = 2_000
MAX_CONTEXT_PASSAGES = 24
MAX_CONTEXT_CHARACTERS = 8_000


def remove_null_characters(value: object) -> object:
    if isinstance(value, str):
        return value.replace("\x00", "")
    return value


SavableText = BeforeValidator(remove_null_characters)


class PdfPassage(PdfLocation):
    text: Annotated[str, SavableText, Field(min_length=1)]


class TextPassage(TextLocation):
    text: Annotated[str, SavableText, Field(min_length=1)]


class SlidePassage(SlideLocation):
    text: Annotated[str, SavableText, Field(min_length=1)]


ReaderPassage = Annotated[PdfPassage | TextPassage | SlidePassage, Field(discriminator="kind")]

Scope = Literal["global", "document", "course", "none"]


class ChatInput(BaseModel):
    question: Annotated[
        str, SavableText, StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_QUESTION_CHARACTERS)
    ]
    model: str
    document_id: UUID
    context: list[ReaderPassage] = Field(default=[], max_length=MAX_CONTEXT_PASSAGES)
    scope: Scope = "global"
    course_id: UUID | None = None

    @model_validator(mode="after")
    def check_course_id(self) -> Self:
        is_course_scope = self.scope == "course"
        has_course_id = self.course_id is not None
        if is_course_scope and not has_course_id:
            raise ValueError("Choose a course to search.")
        if has_course_id and not is_course_scope:
            raise ValueError("A course can only be given with the course scope.")
        return self

    @field_validator("context")
    @classmethod
    def check_context_length(cls, context: list[ReaderPassage]) -> list[ReaderPassage]:
        total_characters = sum(len(passage.text) for passage in context)
        if total_characters > MAX_CONTEXT_CHARACTERS:
            raise ValueError(f"The selected text can be at most {MAX_CONTEXT_CHARACTERS} characters.")
        return context


class ModelOut(BaseModel):
    id: str
    label: str
    provider: str
    tier: str
    cost_level: CostLevel
    is_local: bool


class LibraryPassage(BaseModel):
    chunk_id: UUID
    score: float
    document_id: UUID
    display_name: str
    location: dict
    text: str
