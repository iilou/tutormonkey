from datetime import datetime
from decimal import Decimal
from pathlib import Path
from typing import Self

from pydantic import BaseModel, ConfigDict

from evals.shared.errors import EvalError


class Record(BaseModel):
    model_config = ConfigDict(extra="forbid")


class RunInfo(Record):
    run_at: datetime
    questions_file: str
    question_ids: list[str]

    @property
    def setup_cost_usd(self) -> Decimal:
        return Decimal(0)


class QuestionResult(Record):
    id: str
    problem: str | None = None

    @property
    def cost_usd(self) -> Decimal:
        raise NotImplementedError


class Run[Info: RunInfo, Result: QuestionResult]:
    def __init__(self, path: Path, info: Info, results: dict[str, Result]) -> None:
        self.path = path
        self.info = info
        self.results = results

    @classmethod
    def start(cls, directory: Path, name: str, info: Info) -> Self:
        safe_name = name.replace("/", "_").replace(":", "_")
        path = directory / f"{info.run_at:%Y-%m-%dT%H%M%S}_{safe_name}.jsonl"
        directory.mkdir(parents=True, exist_ok=True)
        append_line(path, info)
        return cls(path, info, {})

    @property
    def spent_usd(self) -> Decimal:
        return self.info.setup_cost_usd + sum((result.cost_usd for result in self.results.values()), Decimal(0))

    def save(self, result: Result) -> None:
        append_line(self.path, result)
        self.results[result.id] = result


def read_run[Info: RunInfo, Result: QuestionResult](
    path: Path, info_type: type[Info], result_type: type[Result], eval_name: str
) -> Run[Info, Result]:
    try:
        first, *rest = path.read_text(encoding="utf-8").splitlines()
        info = info_type.model_validate_json(first)
        results = [result_type.model_validate_json(line) for line in rest]
    except (OSError, ValueError):
        raise EvalError(f"{path} isn't a results file from {eval_name}.") from None
    return Run(path, info, {result.id: result for result in results})


def append_line(path: Path, record: Record) -> None:
    with path.open("a", encoding="utf-8", newline="\n") as file:
        file.write(record.model_dump_json() + "\n")
