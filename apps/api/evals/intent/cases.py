from pathlib import Path

from pydantic import BaseModel, ConfigDict

CASES_FILE = Path(__file__).resolve().parents[1] / "data" / "intent" / "messages_v1.jsonl"


class Expected(BaseModel):
    model_config = ConfigDict(extra="forbid")

    quiz: bool
    answer: bool = True
    pages: tuple[int, int] | None = None
    topic: str | None = None


class Case(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    message: str
    page: int | None = None
    quiz_question: str | None = None
    history: list[tuple[str, str]] = []
    expected: Expected


def read_cases(path: Path) -> list[Case]:
    lines = path.read_text(encoding="utf-8").splitlines()
    return [Case.model_validate_json(line) for line in lines if line.strip()]
