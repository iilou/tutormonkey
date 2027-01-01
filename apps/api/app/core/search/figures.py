from uuid import UUID

from langfuse import get_client, observe
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.figure_numbers import find_figure_numbers, without_part
from app.core.models import Chunk, Document
from app.core.search.dense_search import describe_results
from app.core.search.passages import LibraryPassage


@observe(name="figure-lookup", as_type="retriever", capture_input=False, capture_output=False)
def find_named_figures(
    db: Session,
    user_id: UUID,
    texts: list[str],
    open_document_id: UUID | None,
    document_ids: list[UUID] | None = None,
) -> list[LibraryPassage]:
    numbers = list(dict.fromkeys(number for text in texts for number in find_figure_numbers(text)))
    found = [find_figure(db, user_id, number, open_document_id, document_ids) for number in numbers]
    passages = list({passage.chunk_id: passage for passage in found if passage is not None}.values())
    get_client().update_current_span(input={"numbers": numbers}, output={"results": describe_results(passages)})
    return passages


def find_figure(
    db: Session,
    user_id: UUID,
    number: str,
    open_document_id: UUID | None,
    document_ids: list[UUID] | None,
) -> LibraryPassage | None:
    query = (
        select(Chunk, Document.display_name)
        .join(Document, Document.id == Chunk.document_id)
        .where(Document.user_id == user_id, Chunk.figure_number.in_([number, without_part(number)]))
        .order_by(
            (Document.id == open_document_id).desc(),
            (Chunk.figure_number == number).desc(),
            Document.course_position.nulls_last(),
            Document.created_at,
            Document.id,
            Chunk.chunk_index,
        )
        .limit(1)
    )
    if document_ids is not None:
        query = query.where(Chunk.document_id.in_(document_ids))

    row = db.execute(query).first()
    if row is None:
        return None
    chunk, display_name = row
    return LibraryPassage(
        chunk_id=chunk.id,
        score=1,
        document_id=chunk.document_id,
        display_name=display_name,
        location=chunk.location,
        text=chunk.text,
    )


def put_first(figures: list[LibraryPassage], passages: list[LibraryPassage], limit: int) -> list[LibraryPassage]:
    named = {figure.chunk_id for figure in figures}
    return [*figures, *(passage for passage in passages if passage.chunk_id not in named)][:limit]
