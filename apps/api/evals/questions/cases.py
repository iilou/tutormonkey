from enum import StrEnum
from pathlib import Path

from pydantic import BaseModel, ConfigDict, Field

QUESTIONS_FILE = Path(__file__).resolve().parents[1] / "data" / "questions" / "questions_v2.jsonl"


class Category(StrEnum):
    SIMPLE = "simple"
    MEMORY = "memory"
    DIAGRAM = "diagram"
    MULTI_HOP = "multi_hop"
    NO_ANSWER = "no_answer"
    PARTLY_COVERED = "partly_covered"


class Page(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    document: str
    page: int


class Quote(Page):
    quote: str = Field(min_length=1, max_length=160)


class Figure(Page):
    figure: str | None


Evidence = Quote | Figure


class Turn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question: str
    answer: str


class Question(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    category: Category
    opened: Page
    question: str
    history: list[Turn]
    turns_back: int | None
    facts: list[list[Evidence]]
    supporting: list[Evidence]
    reference_answer: str


def read_questions(path: Path) -> list[Question]:
    lines = path.read_text(encoding="utf-8").splitlines()
    return [Question.model_validate_json(line) for line in lines if line.strip()]
