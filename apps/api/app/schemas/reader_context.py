from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.schemas.document import MAX_SAFE_INTEGER

MAX_SELECTIONS = 24
MAX_SELECTION_UNITS = 6_000
MAX_EXCERPT_UNITS = 2_000


def utf16_length(value: str) -> int:
    return len(value.encode("utf-16-le")) // 2


class PdfSource(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, hide_input_in_errors=True)

    kind: Literal["pdf"]
    page: Annotated[int, Field(strict=True, ge=1, le=MAX_SAFE_INTEGER)]


class TextSource(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, hide_input_in_errors=True)

    kind: Literal["text"]
    start: Annotated[int, Field(strict=True, ge=0, le=MAX_SAFE_INTEGER)]
    end: Annotated[int, Field(strict=True, ge=1, le=MAX_SAFE_INTEGER)]

    @model_validator(mode="after")
    def ordered_range(self) -> "TextSource":
        if self.end <= self.start:
            raise ValueError("The source range is empty or reversed.")
        return self


ReaderSource = Annotated[PdfSource | TextSource, Field(discriminator="kind")]


class PassageText(BaseModel):
    text: Annotated[str, Field(min_length=1, max_length=MAX_SELECTION_UNITS)]

    @field_validator("text")
    @classmethod
    def validate_text(cls, value: str) -> str:
        if not value.strip() or "\x00" in value or utf16_length(value) > MAX_SELECTION_UNITS:
            raise ValueError("Invalid passage text.")
        return value


class PdfPassage(PdfSource, PassageText):
    pass


class TextPassage(TextSource, PassageText):
    @model_validator(mode="after")
    def match_range(self) -> "TextPassage":
        if self.end - self.start != utf16_length(self.text):
            raise ValueError("The source range must match the supplied text length.")
        return self


ReaderPassage = Annotated[PdfPassage | TextPassage, Field(discriminator="kind")]
