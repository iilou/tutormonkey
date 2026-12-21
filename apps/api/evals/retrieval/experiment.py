import logging
from collections.abc import Callable
from dataclasses import dataclass
from uuid import UUID

from langfuse import Evaluation, Langfuse
from langfuse.api import DatasetItem
from sqlalchemy.orm import Session

from app.features.chat.retrieval import RetrievalModels, Strategy, retrieve
from app.features.chat.schemas import LibraryPassage
from evals.loaders.golden import read_item
from evals.retrieval.metrics import K, score_question


class EvalError(Exception):
    pass


@dataclass(frozen=True)
class EvalRun:
    id: str
    split: str
    golden_file: str
    models: RetrievalModels


class WarningCollector(logging.Handler):
    def __init__(self) -> None:
        super().__init__(level=logging.WARNING)
        self.messages: list[str] = []

    def emit(self, record: logging.LogRecord) -> None:
        self.messages.append(record.getMessage())


def run_strategy(
    langfuse: Langfuse,
    db: Session,
    user_id: UUID,
    strategy: Strategy,
    run: EvalRun,
    items: list[dict] | list[DatasetItem],
    grades: dict[str, dict],
) -> dict[str, dict]:
    def grade_item(question_id: str, question: str) -> dict:
        return grade_question(
            db,
            user_id,
            run.models,
            question,
            strategy,
            grades[question_id],
        )

    return run_items(
        langfuse,
        name="retrieval",
        run_name=f"{run.id}_{strategy}",
        description=f"Retrieval with {strategy} on the {run.split} split of {run.golden_file}",
        items=items,
        task=grade_item,
        evaluators=[send_scores],
        label=strategy,
        metadata={
            "strategy": strategy,
            "split": run.split,
            "golden_file": run.golden_file,
            "embedding_model": run.models.embedder.model_name,
            "reranker_model": run.models.reranker.model_name,
        },
    )


def run_items(
    langfuse: Langfuse,
    *,
    name: str,
    run_name: str,
    description: str,
    items: list[dict] | list[DatasetItem],
    task: Callable[[str, str], dict],
    evaluators: list[Callable],
    label: str,
    metadata: dict[str, str],
) -> dict[str, dict]:
    failures = []

    def run_item(*, item: dict | DatasetItem, **kwargs) -> dict:
        question_id, question = read_item(item)
        try:
            return task(question_id, question)
        except Exception as error:
            failures.append(f"{question_id} with {label} failed: {error}")
            raise

    experiment = langfuse.run_experiment(
        name=name,
        run_name=run_name,
        description=description,
        data=items,
        task=run_item,
        evaluators=evaluators,
        max_concurrency=1,
        metadata=metadata,
    )
    if failures:
        raise EvalError("\n".join(failures))

    results = {}
    for result in experiment.item_results:
        question_id, _ = read_item(result.item)
        results[question_id] = result.output
    return results


def send_scores(*, output: dict, **kwargs) -> list[Evaluation]:
    return [Evaluation(name=metric, value=value) for metric, value in output["scores"].items()]


def grade_question(
    db: Session,
    user_id: UUID,
    models: RetrievalModels,
    question: str,
    strategy: Strategy,
    grades: dict,
) -> dict:
    passages = retrieve_strictly(db, user_id, models, question, strategy)
    ranked_ids = [passage.chunk_id for passage in passages]
    top_passages = []
    for passage in passages:
        grade = grades.get(passage.chunk_id, 0)
        top_passages.append({"document": passage.display_name, "page": passage.location.get("page"), "grade": grade})
    return {"scores": score_question(ranked_ids, grades), "top_5": top_passages}


def retrieve_strictly(
    db: Session,
    user_id: UUID,
    models: RetrievalModels,
    question: str,
    strategy: Strategy,
) -> list[LibraryPassage]:
    collector = WarningCollector()
    app_logger = logging.getLogger("app")
    app_logger.addHandler(collector)
    try:
        passages, notice = retrieve(db, user_id, models, question, strategy, K)
    finally:
        app_logger.removeHandler(collector)

    problems = list(collector.messages)
    if notice:
        problems.append(notice)
    if problems:
        raise EvalError("; ".join(problems))
    return passages
