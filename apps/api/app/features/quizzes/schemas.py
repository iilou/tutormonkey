from datetime import datetime
from typing import Annotated, Literal, Self
from uuid import UUID

from pydantic import BaseModel, BeforeValidator, StringConstraints, model_validator

from app.core.file_types import FileType
from app.core.schemas import CitationOut
from app.features.quizzes.replies import Mark, QuestionKind
from app.features.quizzes.verdict import Verdict

MAX_TEXT_CHARACTERS = 2_000


def remove_null_characters(value: object) -> object:
    if isinstance(value, str):
        return value.replace("\x00", "")
    return value


ReaderText = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_TEXT_CHARACTERS),
    BeforeValidator(remove_null_characters),
]


class Pages(BaseModel):
    start: int
    end: int


class QuizInput(BaseModel):
    model: str
    conversation_id: UUID | None = None
    prompt: ReaderText | None = None
    pages: Pages | None = None

    @model_validator(mode="after")
    def check_scope(self) -> Self:
        if self.prompt is not None and self.pages is not None:
            raise ValueError("Send a prompt or pages, not both.")
        return self


class NextQuestionInput(BaseModel):
    model: str


class AnswerInput(BaseModel):
    model: str
    answer: ReaderText | None


class OptionOut(BaseModel):
    id: str
    text: str


class KeyPointOut(BaseModel):
    id: str
    text: str
    mark: Mark | None
    answer_phrase: str | None
    note: str | None
    citation: CitationOut


class IncorrectClaimOut(BaseModel):
    claim: str
    correction: str
    citation: CitationOut


class QuizResultOut(BaseModel):
    correct_option_id: str | None
    explanation: str | None
    citation: CitationOut | None
    key_points: list[KeyPointOut]
    incorrect_claims: list[IncorrectClaimOut]


class QuizQuestionOut(BaseModel):
    id: UUID
    position: int
    kind: QuestionKind
    question: str
    options: list[OptionOut]
    status: Literal["open", "answered", "unknown", "skipped"]
    answer: str | None
    verdict: Verdict | None
    result: QuizResultOut | None


class MissedOut(BaseModel):
    text: str
    citation: CitationOut


class QuizSummaryOut(BaseModel):
    correct: int
    partial: int
    incorrect: int
    missed: list[MissedOut]


class QuizOut(BaseModel):
    id: UUID
    conversation_id: UUID
    document_id: UUID
    document_name: str
    file_type: FileType
    pages: Pages | None
    created_at: datetime
    ended_at: datetime | None
    questions: list[QuizQuestionOut]
    summary: QuizSummaryOut | None
    notice: str | None = None
