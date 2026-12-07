from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.models import Annotation, Citation, Conversation, Document, Message
from app.core.schemas import CitationOut
from app.features.annotations.schemas import AnnotationOut


def list_annotations(db: Session, user_id: UUID, document_id: UUID) -> list[AnnotationOut]:
    check_document_is_owned(db, user_id, document_id)
    query = select(Annotation).where(Annotation.document_id == document_id).order_by(Annotation.created_at.desc())
    annotations = list(db.scalars(query))
    annotation_ids = [annotation.id for annotation in annotations]
    citations_by_annotation = load_citations(db, user_id, annotation_ids)
    return [to_annotation_out(annotation, citations_by_annotation) for annotation in annotations]


def save_annotation(db: Session, user_id: UUID, document_id: UUID, message_id: UUID) -> AnnotationOut:
    check_document_is_owned(db, user_id, document_id)
    message = get_completed_reply(db, user_id, message_id)

    query = select(Annotation).where(Annotation.message_id == message_id, Annotation.document_id == document_id)
    existing = db.scalar(query)
    if existing is None:
        existing = Annotation(
            document_id=document_id,
            message_id=message_id,
            content=message.content,
            sources=unique_locations(message.reader_context or [], document_id),
        )
        db.add(existing)
        db.flush()
        copy_message_citations(db, message.id, existing.id)
        db.commit()

    citations_by_annotation = load_citations(db, user_id, [existing.id])
    return to_annotation_out(existing, citations_by_annotation)


def delete_annotation(db: Session, user_id: UUID, annotation_id: UUID) -> None:
    query = (
        select(Annotation)
        .join(Document, Document.id == Annotation.document_id)
        .where(Annotation.id == annotation_id, Document.user_id == user_id)
    )
    annotation = db.scalar(query)
    if annotation is None:
        raise HTTPException(status_code=404, detail="Annotation not found.")

    db.delete(annotation)
    db.commit()


def get_completed_reply(db: Session, user_id: UUID, message_id: UUID) -> Message:
    query = (
        select(Message)
        .join(Conversation, Conversation.id == Message.conversation_id)
        .where(
            Message.id == message_id,
            Message.role == "assistant",
            Message.status == "completed",
            Conversation.user_id == user_id,
        )
    )
    message = db.scalar(query)
    if message is None or not message.content.strip():
        raise HTTPException(status_code=404, detail="Only finished replies can be saved.")
    return message


def unique_locations(reader_context: list[dict], document_id: UUID) -> list[dict]:
    locations = []
    for passage in reader_context:
        is_from_this_document = passage.get("document_id") == str(document_id)
        if not is_from_this_document:
            continue
        location = {key: value for key, value in passage.items() if key not in ("text", "document_id")}
        if location not in locations:
            locations.append(location)
    return locations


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


def to_annotation_out(annotation: Annotation, citations_by_annotation: dict[UUID, list[CitationOut]]) -> AnnotationOut:
    citations = citations_by_annotation.get(annotation.id, [])
    return AnnotationOut(
        id=annotation.id,
        document_id=annotation.document_id,
        message_id=annotation.message_id,
        content=annotation.content,
        sources=annotation.sources,
        citations=citations,
        created_at=annotation.created_at,
    )


def check_document_is_owned(db: Session, user_id: UUID, document_id: UUID) -> None:
    document = db.get(Document, document_id)
    if document is None or document.user_id != user_id:
        raise HTTPException(status_code=404, detail="Document not found.")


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
