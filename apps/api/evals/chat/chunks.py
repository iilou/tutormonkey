from collections.abc import Iterable

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.models import Chunk, Document
from app.core.search.passages import LibraryPassage
from evals.chat.library import Library, identify_user
from evals.chat.matching import holds
from evals.chat.results import FoundPassage, Passage, Run, has_figure_label
from evals.chat.scoring import can_score_search
from evals.questions.cases import Evidence, Figure, Question


def describe_passages(db: Session, library: Library, evidence: list[LibraryPassage]) -> list[FoundPassage]:
    titles = {document.id: title for title, document in library.documents.items()}
    ids = [passage.chunk_id for passage in evidence]
    numbered = set(db.scalars(select(Chunk.id).where(Chunk.id.in_(ids), Chunk.figure_number.is_not(None))))
    return [
        FoundPassage(
            source_id=f"S{number}",
            document=titles[passage.document_id],
            page=read_page(passage.location),
            text=passage.text,
            is_figure=passage.chunk_id in numbered or has_figure_label(passage.text),
        )
        for number, passage in enumerate(evidence, start=1)
    ]


def list_unreadable(db: Session, run: Run, questions: Iterable[Question]) -> list[str] | None:
    chunks = read_chunks(db, run)
    texts = {chunk.text for chunk in chunks}
    if any(passage.text not in texts for result in run.results.values() for passage in result.passages):
        return None
    return [
        f"{question.id}: {describe_evidence(fact[0])}"
        for question in questions
        if question.id in run.results and run.results[question.id].problem is None and can_score_search(run, question)
        for fact in question.facts
        if not any(holds(chunk, evidence) for evidence in fact for chunk in chunks)
    ]


def read_chunks(db: Session, run: Run) -> list[Passage]:
    _, user_id = identify_user(run.info.parser, run.info.embedding_model)
    query = (
        select(Document.title, Chunk.location, Chunk.text, Chunk.figure_number)
        .join(Document, Document.id == Chunk.document_id)
        .where(Document.user_id == user_id)
    )
    return [
        Passage(
            document=title,
            page=read_page(location),
            text=text,
            is_figure=figure_number is not None or has_figure_label(text),
        )
        for title, location, text, figure_number in db.execute(query)
    ]


def read_page(location: dict) -> int:
    return location.get("page") or location["slide"]


def describe_evidence(evidence: Evidence) -> str:
    place = f"{evidence.document}, page {evidence.page}"
    if isinstance(evidence, Figure):
        return f"the figure on {place}"
    return f"“{evidence.quote}” on {place}"
