import logging
from uuid import UUID

from langfuse import Langfuse
from sqlalchemy.orm import Session

from app.features.chat.prompt import number_evidence
from app.features.chat.retrieval import FINAL_LIMIT, RetrievalModels, retrieve
from app.features.chat.schemas import LibraryPassage
from evals.generation.experiment import EvalError

EVIDENCE_STRATEGY = "hybrid_rerank"


class WarningCollector(logging.Handler):
    def __init__(self) -> None:
        super().__init__(level=logging.WARNING)
        self.messages: list[str] = []

    def emit(self, record: logging.LogRecord) -> None:
        self.messages.append(record.getMessage())


def gather_evidence(
    langfuse: Langfuse,
    db: Session,
    user_id: UUID,
    models: RetrievalModels,
    rows: list[dict],
) -> dict[str, list[LibraryPassage]]:
    evidence = {}
    failures = []
    with langfuse.start_as_current_observation(name="generation-evidence"):
        for row in rows:
            try:
                evidence[row["id"]] = retrieve_strictly(db, user_id, models, row["question"])
            except EvalError as error:
                failures.append(f"{row['id']} retrieval failed: {error}")
    if failures:
        raise EvalError("\n".join(failures))
    return evidence


def describe_sent(passages: list[LibraryPassage]) -> list[dict]:
    _, evidence_items = number_evidence(passages)
    return [{"source_id": item["source_id"], "text": item["text"]} for item in evidence_items]


def retrieve_strictly(db: Session, user_id: UUID, models: RetrievalModels, question: str) -> list[LibraryPassage]:
    collector = WarningCollector()
    app_logger = logging.getLogger("app")
    app_logger.addHandler(collector)
    try:
        passages, notice = retrieve(
            db,
            user_id,
            models,
            question,
            EVIDENCE_STRATEGY,
            FINAL_LIMIT,
        )
    finally:
        app_logger.removeHandler(collector)

    problems = list(collector.messages)
    if notice:
        problems.append(notice)
    if problems:
        raise EvalError("; ".join(problems))
    return passages
