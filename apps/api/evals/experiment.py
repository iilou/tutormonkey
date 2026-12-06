import logging
from dataclasses import dataclass
from uuid import UUID

from langfuse import Evaluation, Langfuse
from langfuse.api import DatasetItem
from sqlalchemy.orm import Session

from app.features.chat.retrieval import Strategy, retrieve
from evals.metrics import K, score_question


class EvalError(Exception):
    pass


@dataclass(frozen=True)
class EvalRun:
    id: str
    split: str
    golden_file: str
    embedding_model: str
    reranker_model: str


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
    failures = []

    def grade_item(*, item: dict | DatasetItem, **kwargs) -> dict:
        question_id, question = read_item(item)
        try:
            return grade_question(
                db,
                user_id,
                question,
                strategy,
                grades[question_id],
            )
        except Exception as error:
            failures.append(f"{question_id} with {strategy} failed: {error}")
            raise

    experiment = langfuse.run_experiment(
        name="retrieval",
        run_name=f"{run.id}_{strategy}",
        description=f"Retrieval with {strategy} on the {run.split} split of {run.golden_file}",
        data=items,
        task=grade_item,
        evaluators=[send_scores],
        max_concurrency=1,
        metadata={
            "strategy": strategy,
            "split": run.split,
            "golden_file": run.golden_file,
            "embedding_model": run.embedding_model,
            "reranker_model": run.reranker_model,
        },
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


def read_item(item: dict | DatasetItem) -> tuple[str, str]:
    if isinstance(item, DatasetItem):
        return item.metadata["question_id"], item.input["question"]
    return item["metadata"]["question_id"], item["input"]["question"]


def grade_question(db: Session, user_id: UUID, question: str, strategy: Strategy, grades: dict) -> dict:
    collector = WarningCollector()
    app_logger = logging.getLogger("app")
    app_logger.addHandler(collector)
    try:
        passages, notice = retrieve(db, user_id, question, strategy, K)
    finally:
        app_logger.removeHandler(collector)

    problems = list(collector.messages)
    if notice:
        problems.append(notice)
    if problems:
        raise EvalError("; ".join(problems))

    ranked_ids = [passage.chunk_id for passage in passages]
    top_passages = []
    for passage in passages:
        grade = grades.get(passage.chunk_id, 0)
        top_passages.append({"document": passage.title, "page": passage.location.get("page"), "grade": grade})
    return {"scores": score_question(ranked_ids, grades), "top_5": top_passages}
