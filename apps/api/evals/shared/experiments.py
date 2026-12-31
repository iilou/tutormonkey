from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

from langfuse import Evaluation, Langfuse, get_client
from langfuse.api import DatasetItem, DatasetStatus, NotFoundError
from pydantic import BaseModel

from app.core import tracing
from evals.questions.cases import Question

DATASET_DESCRIPTION = (
    "Copy of apps/api/evals/data/{file}, updated by each eval run. "
    "Git is the source of truth: edits made here are overwritten."
)

Item = dict | DatasetItem


@dataclass(frozen=True)
class Experiment:
    eval_name: str
    run_name: str
    metadata: dict[str, str]


def describe_question(question: Question) -> dict:
    fields = question.model_dump(mode="json")
    expected = {name: fields[name] for name in ("reference_answer", "facts", "supporting")}
    metadata = {name: fields[name] for name in ("category", "turns_back")}
    return {
        "id": question.id,
        "input": {name: fields[name] for name in ("question", "opened", "history")},
        "expected_output": expected,
        "metadata": {"question_id": question.id, **metadata},
    }


def open_dataset(langfuse: Langfuse, file: Path, rows: list[dict]) -> dict[str, Item]:
    name = file.stem
    items = {row["id"]: {**row, "id": f"{name}-{row['id']}"} for row in rows}
    if not tracing.should_trace():
        return items

    stored = read_dataset(langfuse, file)
    current = {}
    for row_id, item in items.items():
        found = stored.pop(item["id"], None)
        is_current = found is not None and is_same(found, item)
        current[row_id] = found if is_current else langfuse.create_dataset_item(dataset_name=name, **item)
    for item in stored.values():
        if item.status != DatasetStatus.ARCHIVED:
            archive(langfuse, item)
    return current


def read_dataset(langfuse: Langfuse, file: Path) -> dict[str, DatasetItem]:
    try:
        return {item.id: item for item in langfuse.get_dataset(file.stem).items}
    except NotFoundError:
        description = DATASET_DESCRIPTION.format(file=f"{file.parent.name}/{file.name}")
        langfuse.create_dataset(name=file.stem, description=description)
        return {}


def is_same(found: DatasetItem, item: dict) -> bool:
    has_same_content = all(getattr(found, name) == item[name] for name in ("input", "expected_output", "metadata"))
    return found.status == DatasetStatus.ACTIVE and has_same_content


def archive(langfuse: Langfuse, item: DatasetItem) -> None:
    langfuse.create_dataset_item(
        dataset_name=item.dataset_name,
        id=item.id,
        input=item.input,
        expected_output=item.expected_output,
        metadata=item.metadata,
        status=DatasetStatus.ARCHIVED,
    )


def record[Result: BaseModel](
    experiment: Experiment, item: Item, task: Callable[[], Result], score: Callable[[Result], list[Evaluation]]
) -> Result:
    results: list[Result] = []
    failures: list[Exception] = []

    def run_task(**_: object) -> dict:
        try:
            results.append(task())
        except Exception as error:
            failures.append(error)
            raise
        return results[0].model_dump(mode="json")

    def scores(**_: object) -> list[Evaluation]:
        return score(results[0])

    get_client().run_experiment(
        name=experiment.eval_name,
        run_name=experiment.run_name,
        data=[item],
        task=run_task,
        evaluators=[scores],
        max_concurrency=1,
        metadata=experiment.metadata,
    )
    if failures:
        raise failures[0]
    return results[0]


def pass_or_fail(name: str, passed: bool, comment: str | None = None) -> Evaluation:
    return Evaluation(name=name, value=int(passed), data_type="BOOLEAN", comment=comment)
