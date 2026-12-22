from typing import Annotated, Literal

from pydantic import BaseModel, BeforeValidator, ConfigDict

Decision = Literal["ask", "look_back", "look_ahead", "give_up"]
QuestionKind = Literal["multiple_choice", "short_answer"]
Mark = Literal["full", "partial", "missing"]
ScopeKind = Literal["whole_document", "page_range", "unsupported"]


def to_lower_case(value: object) -> object:
    if isinstance(value, str):
        return value.lower()
    return value


AnyCase = BeforeValidator(to_lower_case)


class ModelReply(BaseModel):
    model_config = ConfigDict(extra="forbid")


class KeyPointDraft(ModelReply):
    text: str
    source_id: str


class WriterReply(ModelReply):
    decision: Annotated[Decision, AnyCase]
    kind: Annotated[QuestionKind | None, AnyCase]
    question: str | None
    correct_answer: str | None
    wrong_answers: list[str]
    explanation: str | None
    source_id: str | None
    key_points: list[KeyPointDraft]


class MarkDraft(ModelReply):
    key_point_id: str
    mark: Annotated[Mark, AnyCase]
    answer_phrase: str | None
    note: str | None


class IncorrectClaimDraft(ModelReply):
    claim: str
    correction: str
    source_id: str
    contradicts_key_point_id: str | None


class GraderReply(ModelReply):
    marks: list[MarkDraft]
    incorrect_claims: list[IncorrectClaimDraft]


class ScopeReply(ModelReply):
    kind: Annotated[ScopeKind, AnyCase]
    start_page: int | None
    end_page: int | None
