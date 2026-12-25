from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.models import Annotation, Conversation, Document, Message
from app.core.schemas import CitationOut
from app.features.annotations.ai import AnnotationAi
from app.features.annotations.citations import copy_message_citations, load_citations
from app.features.annotations.schemas import (
    AnnotationOut,
    CreateAnnotationInput,
    SaveReplyInput,
    UpdateAnnotationInput,
)
from app.features.annotations.titles import write_title

DELETED_DOCUMENT_MESSAGE = "The document you asked this in was deleted, so the reply can't be saved."
REPLY_NOT_FOUND_MESSAGE = "Only finished replies can be saved."


def list_annotations(db: Session, user_id: UUID, document_id: UUID) -> list[AnnotationOut]:
    check_document_is_owned(db, user_id, document_id)
    query = (
        select(Annotation)
        .where(Annotation.document_id == document_id)
        .order_by(Annotation.page, Annotation.created_at, Annotation.id)
    )
    annotations = list(db.scalars(query))
    citations_by_annotation = load_citations(db, user_id, [annotation.id for annotation in annotations])
    return [to_annotation_out(annotation, citations_by_annotation) for annotation in annotations]


def create_annotation(
    db: Session,
    ai: AnnotationAi,
    user_id: UUID,
    document_id: UUID,
    body: CreateAnnotationInput,
) -> AnnotationOut:
    check_document_is_owned(db, user_id, document_id)
    title = body.title or write_title(db, user_id, ai, body.content)
    annotation = Annotation(document_id=document_id, page=body.page, title=title, content=body.content)
    db.add(annotation)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=404, detail="Document not found.") from None
    return to_annotation_out(annotation, {})


def save_reply(
    db: Session,
    ai: AnnotationAi,
    user_id: UUID,
    message_id: UUID,
    body: SaveReplyInput,
) -> AnnotationOut:
    message = get_completed_reply(db, user_id, message_id)
    existing = find_saved_reply(db, message_id)
    if existing is not None:
        return with_citations(db, user_id, existing)

    document_id, page = place_reply(db, user_id, message, body)
    content = message.content
    title = write_title(db, user_id, ai, content)
    annotation = Annotation(document_id=document_id, message_id=message_id, page=page, title=title, content=content)
    try:
        db.add(annotation)
        db.flush()
        copy_message_citations(db, message_id, annotation.id)
        db.commit()
    except IntegrityError:
        db.rollback()
        annotation = find_saved_reply(db, message_id)
        if annotation is None:
            raise HTTPException(status_code=404, detail=REPLY_NOT_FOUND_MESSAGE) from None
    return with_citations(db, user_id, annotation)


def update_annotation(
    db: Session,
    ai: AnnotationAi,
    user_id: UUID,
    annotation_id: UUID,
    body: UpdateAnnotationInput,
) -> AnnotationOut:
    get_owned_annotation(db, user_id, annotation_id)
    title = body.title or write_title(db, user_id, ai, body.content)
    annotation = get_owned_annotation(db, user_id, annotation_id)
    annotation.title = title
    annotation.content = body.content
    db.commit()
    return with_citations(db, user_id, annotation)


def delete_annotation(db: Session, user_id: UUID, annotation_id: UUID) -> None:
    annotation = get_owned_annotation(db, user_id, annotation_id)
    db.delete(annotation)
    db.commit()


def place_reply(db: Session, user_id: UUID, message: Message, body: SaveReplyInput) -> tuple[UUID, int]:
    if message.page is None:
        check_document_is_owned(db, user_id, body.open_document_id)
        return body.open_document_id, body.open_page
    if message.document_id is None:
        raise HTTPException(status_code=409, detail=DELETED_DOCUMENT_MESSAGE)
    return message.document_id, message.page


def find_saved_reply(db: Session, message_id: UUID) -> Annotation | None:
    return db.scalar(select(Annotation).where(Annotation.message_id == message_id))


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
        raise HTTPException(status_code=404, detail=REPLY_NOT_FOUND_MESSAGE)
    return message


def get_owned_annotation(db: Session, user_id: UUID, annotation_id: UUID) -> Annotation:
    query = (
        select(Annotation)
        .join(Document, Document.id == Annotation.document_id)
        .where(Annotation.id == annotation_id, Document.user_id == user_id)
    )
    annotation = db.scalar(query)
    if annotation is None:
        raise HTTPException(status_code=404, detail="Annotation not found.")
    return annotation


def check_document_is_owned(db: Session, user_id: UUID, document_id: UUID) -> None:
    document = db.get(Document, document_id)
    if document is None or document.user_id != user_id:
        raise HTTPException(status_code=404, detail="Document not found.")


def with_citations(db: Session, user_id: UUID, annotation: Annotation) -> AnnotationOut:
    return to_annotation_out(annotation, load_citations(db, user_id, [annotation.id]))


def to_annotation_out(annotation: Annotation, citations_by_annotation: dict[UUID, list[CitationOut]]) -> AnnotationOut:
    return AnnotationOut(
        id=annotation.id,
        document_id=annotation.document_id,
        message_id=annotation.message_id,
        page=annotation.page,
        title=annotation.title,
        content=annotation.content,
        citations=citations_by_annotation.get(annotation.id, []),
        created_at=annotation.created_at,
    )
