from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.models import Citation, Document
from app.core.schemas import CitationOut


def copy_message_citations(db: Session, message_id: UUID, annotation_id: UUID) -> None:
    query = select(Citation).where(Citation.message_id == message_id).order_by(Citation.position)
    for message_citation in db.scalars(query):
        annotation_citation = Citation(
            annotation_id=annotation_id,
            document_id=message_citation.document_id,
            position=message_citation.position,
            source_id=message_citation.source_id,
            location=message_citation.location,
        )
        db.add(annotation_citation)


def load_citations(db: Session, user_id: UUID, annotation_ids: list[UUID]) -> dict[UUID, list[CitationOut]]:
    is_owned_document = (Document.id == Citation.document_id) & (Document.user_id == user_id)
    query = (
        select(Citation, Document.display_name)
        .outerjoin(Document, is_owned_document)
        .where(Citation.annotation_id.in_(annotation_ids))
        .order_by(Citation.position)
    )
    citations_by_annotation: dict[UUID, list[CitationOut]] = {}
    for citation, display_name in db.execute(query):
        citation_out = to_citation_out(citation, display_name)
        citations_by_annotation.setdefault(citation.annotation_id, []).append(citation_out)
    return citations_by_annotation


def to_citation_out(citation: Citation, display_name: str | None) -> CitationOut:
    is_available = display_name is not None
    document_id = None
    if is_available:
        document_id = citation.document_id
    return CitationOut(
        source_id=citation.source_id,
        document_id=document_id,
        display_name=display_name,
        location=citation.location,
        available=is_available,
    )
