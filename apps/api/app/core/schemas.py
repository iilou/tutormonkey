from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, Field, model_validator


class PdfLocation(BaseModel):
    kind: Literal["pdf"] = "pdf"
    page: int = Field(ge=1)


class TextLocation(BaseModel):
    kind: Literal["text"] = "text"
    start: int = Field(ge=0)
    end: int = Field(ge=1)

    @model_validator(mode="after")
    def check_order(self) -> "TextLocation":
        if self.end <= self.start:
            raise ValueError("end must be after start")
        return self


class SlideLocation(BaseModel):
    kind: Literal["slide"] = "slide"
    slide: int = Field(ge=1)


Location = Annotated[PdfLocation | TextLocation | SlideLocation, Field(discriminator="kind")]

LOCATION_KIND_FOR_FILE_TYPE = {"pdf": "pdf", "text": "text", "slides": "slide"}


class CitationOut(BaseModel):
    source_id: str
    document_id: UUID | None
    display_name: str | None
    location: Location
    available: bool = True


def js_length(text: str) -> int:
    return len(text.encode("utf-16-le")) // 2
