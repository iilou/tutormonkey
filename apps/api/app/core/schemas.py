from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, Field

MAX_PAGE_NUMBER = 100_000
PageNumber = Annotated[int, Field(ge=1, le=MAX_PAGE_NUMBER)]


class PdfLocation(BaseModel):
    kind: Literal["pdf"] = "pdf"
    page: int = Field(ge=1)


class SlideLocation(BaseModel):
    kind: Literal["slide"] = "slide"
    slide: int = Field(ge=1)


Location = Annotated[PdfLocation | SlideLocation, Field(discriminator="kind")]


class CitationOut(BaseModel):
    source_id: str
    document_id: UUID | None
    display_name: str | None
    location: Location
    available: bool = True


class QuizRequest(BaseModel):
    start_page: int | None = None
    end_page: int | None = None
    topic: str | None = None
    prompt: str
