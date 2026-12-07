from uuid import UUID

from langfuse import Langfuse
from sqlalchemy.orm import Session

from app.features.chat.prompt import number_evidence
from app.features.chat.schemas import LibraryPassage
from evals.common.experiment import EvalError, retrieve_strictly

EVIDENCE_STRATEGY = "hybrid_rerank"


def gather_evidence(
    langfuse: Langfuse,
    db: Session,
    user_id: UUID,
    rows: list[dict],
) -> dict[str, list[LibraryPassage]]:
    evidence = {}
    failures = []
    with langfuse.start_as_current_observation(name="generation-evidence"):
        for row in rows:
            try:
                evidence[row["id"]] = retrieve_strictly(db, user_id, row["question"], EVIDENCE_STRATEGY)
            except EvalError as error:
                failures.append(f"{row['id']} retrieval failed: {error}")
    if failures:
        raise EvalError("\n".join(failures))
    return evidence


def describe_sent(passages: list[LibraryPassage]) -> list[dict]:
    _, evidence_items = number_evidence(passages)
    return [{"source_id": item["source_id"], "text": item["text"]} for item in evidence_items]
