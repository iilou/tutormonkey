from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.schemas.reader_context import (
    MAX_EXCERPT_UNITS, MAX_SELECTION_UNITS, MAX_SELECTIONS, ReaderPassage, utf16_length,
)

MAX_QUESTION_UNITS = 2_000


class ChatPromptInput(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, hide_input_in_errors=True)

    question: Annotated[str, Field(min_length=1, max_length=MAX_QUESTION_UNITS)]
    selections: Annotated[tuple[ReaderPassage, ...], Field(max_length=MAX_SELECTIONS)] = ()
    current: ReaderPassage | None = None

    @field_validator("question", mode="before")
    @classmethod
    def trim_question(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value

    @field_validator("question")
    @classmethod
    def validate_question(cls, value: str) -> str:
        if "\x00" in value or utf16_length(value) > MAX_QUESTION_UNITS:
            raise ValueError("Invalid question.")
        return value

    @model_validator(mode="after")
    def bound_context(self) -> "ChatPromptInput":
        if self.selections and self.current is not None:
            raise ValueError("Send either selections or the current excerpt.")
        if sum(utf16_length(passage.text) for passage in self.selections) > MAX_SELECTION_UNITS:
            raise ValueError("The combined selections are too long.")
        if self.current is not None and utf16_length(self.current.text) > MAX_EXCERPT_UNITS:
            raise ValueError("The current excerpt is too long.")
        return self
