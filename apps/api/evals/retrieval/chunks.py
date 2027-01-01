from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.models import Chunk, Document
from app.core.search.passages import LibraryPassage
from app.features.indexing.chunking import DESCRIPTION_LABEL
from evals.questions.cases import Evidence, Figure, Question
from evals.retrieval.matching import holds
from evals.retrieval.results import FoundPassage, Passage, RetrievalRun
from evals.shared.groups import is_answerable
from evals.shared.library import Library, identify_user


def describe_passages(db: Session, library: Library, evidence: list[LibraryPassage]) -> list[FoundPassage]:
    titles = {document.id: title for title, document in library.documents.items()}
    ids = [passage.chunk_id for passage in evidence]
    numbers = dict(db.execute(select(Chunk.id, Chunk.figure_number).where(Chunk.id.in_(ids))).tuples().all())
    return [
        FoundPassage(
            **passage.model_dump(),
            document=titles[passage.document_id],
            page=read_page(passage.location),
            is_figure=is_figure(numbers[passage.chunk_id], passage.text),
        )
        for passage in evidence
    ]


def list_unreadable(db: Session, run: RetrievalRun, questions: list[Question]) -> list[str] | None:
    chunks = read_chunks(db, run)
    texts = {chunk.text for chunk in chunks}
    searches = [search for result in run.results.values() for search in result.searches.values()]
    if any(passage.text not in texts for search in searches for passage in search.passages):
        return None
    return [
        f"{question.id}: {describe_evidence(fact[0])}"
        for question in questions
        if question.id in run.results and run.results[question.id].problem is None and is_answerable(question)
        for fact in question.facts
        if not any(holds(chunk, evidence) for evidence in fact for chunk in chunks)
    ]


def read_chunks(db: Session, run: RetrievalRun) -> list[Passage]:
    _, user_id = identify_user(run.info.parser, run.info.embedding_model)
    query = (
        select(Document.title, Chunk.location, Chunk.text, Chunk.figure_number)
        .join(Document, Document.id == Chunk.document_id)
        .where(Document.user_id == user_id)
    )
    return [
        Passage(document=title, page=read_page(location), text=text, is_figure=is_figure(number, text))
        for title, location, text, number in db.execute(query)
    ]


def is_figure(figure_number: str | None, text: str) -> bool:
    return figure_number is not None or DESCRIPTION_LABEL in text


def read_page(location: dict) -> int:
    return location.get("page") or location["slide"]


def describe_evidence(evidence: Evidence) -> str:
    place = f"{evidence.document}, page {evidence.page}"
    if isinstance(evidence, Figure):
        return f"the figure on {place}"
    return f"“{evidence.quote}” on {place}"
