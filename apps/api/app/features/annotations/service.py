from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.models import Annotation, Conversation, Document, Message
from app.core.schemas import Citation
from app.features.annotations.schemas import AnnotationOut


def list_annotations(db: Session, user_id: UUID, document_id: UUID) -> list[AnnotationOut]:
    check_document_is_owned(db, user_id, document_id)
    query = select(Annotation).where(Annotation.document_id == document_id).order_by(Annotation.created_at.desc())
    annotations = list(db.scalars(query))
    existing_document_ids = find_existing_document_ids(db, user_id)
    return [to_annotation_out(annotation, existing_document_ids) for annotation in annotations]


def save_annotation(db: Session, user_id: UUID, document_id: UUID, message_id: UUID) -> AnnotationOut:
    check_document_is_owned(db, user_id, document_id)
    message = get_completed_reply(db, document_id, message_id)

    existing = db.scalar(select(Annotation).where(Annotation.message_id == message_id))
    if existing is None:
        existing = Annotation(
            document_id=document_id,
            message_id=message_id,
            content=message.content,
            sources=unique_locations(message.reader_context or []),
            citations=message.citations or [],
        )
        db.add(existing)
        db.commit()

    existing_document_ids = find_existing_document_ids(db, user_id)
    return to_annotation_out(existing, existing_document_ids)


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


def get_completed_reply(db: Session, document_id: UUID, message_id: UUID) -> Message:
    query = (
        select(Message)
        .join(Conversation, Conversation.id == Message.conversation_id)
        .where(
            Message.id == message_id,
            Message.role == "assistant",
            Message.status == "completed",
            Conversation.document_id == document_id,
        )
    )
    message = db.scalar(query)
    if message is None or not message.content.strip():
        raise HTTPException(status_code=404, detail="Only finished replies can be saved.")
    return message


def unique_locations(reader_context: list[dict]) -> list[dict]:
    locations = []
    for passage in reader_context:
        location = {key: value for key, value in passage.items() if key != "text"}
        if location not in locations:
            locations.append(location)
    return locations


def to_annotation_out(annotation: Annotation, existing_document_ids: set[UUID]) -> AnnotationOut:
    citations = [Citation.model_validate(citation) for citation in annotation.citations or []]
    for citation in citations:
        citation.available = citation.document_id in existing_document_ids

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


def find_existing_document_ids(db: Session, user_id: UUID) -> set[UUID]:
    query = select(Document.id).where(Document.user_id == user_id)
    return set(db.scalars(query))
