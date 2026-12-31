from datetime import datetime
from decimal import Decimal
from pathlib import Path

from pydantic import BaseModel, ConfigDict

from app.core.ai.judges.base import Criterion
from evals.chat.errors import EvalError


class Record(BaseModel):
    model_config = ConfigDict(extra="forbid")


class IndexedDocument(Record):
    file_name: str
    pages: int
    seconds: float | None = None
    cost_usd: Decimal = Decimal(0)
    error: str | None = None


class RunInfo(Record):
    run_at: datetime
    parser: str
    model: str
    embedding_model: str
    reranker_model: str
    judge_model: str
    chat_prompt: str
    understanding_prompt: str
    image_model: str | None = None
    figure_prompt: str | None = None
    questions_file: str
    question_ids: list[str]
    documents: list[IndexedDocument]
    peak_memory_mb: float | None


class FoundPassage(Record):
    source_id: str
    document: str
    page: int
    text: str


class Verdict(Record):
    passed: bool | None
    justification: str
    cost_usd: Decimal


class Result(Record):
    id: str
    page_found: bool | None
    problem: str | None = None
    search_query: str | None = None
    passages: list[FoundPassage] = []
    answer: str = ""
    was_cut_off: bool = False
    cited: list[str] = []
    verdicts: dict[Criterion, Verdict] = {}
    cost_usd: Decimal = Decimal(0)

    @property
    def is_correct(self) -> bool | None:
        if self.problem is not None:
            return False
        criterion = "answer_correctness" if self.page_found is not None else "refusal_correctness"
        return self.verdicts[criterion].passed


class Run:
    def __init__(self, path: Path, info: RunInfo, results: dict[str, Result]) -> None:
        self.path = path
        self.info = info
        self.results = results

    @property
    def spent_usd(self) -> Decimal:
        indexing = sum(document.cost_usd for document in self.info.documents)
        return indexing + sum((result.cost_usd for result in self.results.values()), Decimal(0))

    def save(self, result: Result) -> None:
        append_line(self.path, result)
        self.results[result.id] = result


def start_run(directory: Path, info: RunInfo) -> Run:
    model_name = info.model.replace("/", "_").replace(":", "_")
    path = directory / f"{info.run_at:%Y-%m-%dT%H%M%S}_{info.parser}_{model_name}.jsonl"
    directory.mkdir(parents=True, exist_ok=True)
    append_line(path, info)
    return Run(path, info, {})


def read_run(path: Path) -> Run:
    try:
        first, *rest = path.read_text(encoding="utf-8").splitlines()
        info = RunInfo.model_validate_json(first)
        results = [Result.model_validate_json(line) for line in rest]
    except (OSError, ValueError):
        raise EvalError(f"{path} isn't a results file from evals.chat.") from None
    return Run(path, info, {result.id: result for result in results})


def append_line(path: Path, record: Record) -> None:
    with path.open("a", encoding="utf-8", newline="\n") as file:
        file.write(record.model_dump_json() + "\n")
