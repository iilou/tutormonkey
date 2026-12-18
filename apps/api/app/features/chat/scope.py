from dataclasses import dataclass
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import exists, select
from sqlalchemy.orm import Session

from app.core.models import Chunk, Course, CourseDocument, Document
from app.features.chat.schemas import ChatInput, Scope

DOCUMENT_NOTICE = "This document isn't indexed yet. Answering from the reader context only."
COURSE_NOTICE = "This course has no indexed documents yet. Answering from the reader context only."


@dataclass(frozen=True)
class SearchScope:
    name: Scope
    document_ids: list[UUID] | None = None
    empty_notice: str | None = None


def resolve_scope(db: Session, user_id: UUID, chat_input: ChatInput, document: Document) -> SearchScope:
    if chat_input.scope == "document":
        return SearchScope("document", [document.id], DOCUMENT_NOTICE)
    if chat_input.scope == "course":
        check_owned_course(db, user_id, chat_input.course_id)
        document_ids = list_course_document_ids(db, user_id, chat_input.course_id)
        return SearchScope("course", document_ids, COURSE_NOTICE)
    return SearchScope(chat_input.scope)


def has_indexed_chunks(db: Session, document_ids: list[UUID]) -> bool:
    if not document_ids:
        return False
    query = select(exists().where(Chunk.document_id.in_(document_ids)))
    return bool(db.scalar(query))


def check_owned_course(db: Session, user_id: UUID, course_id: UUID) -> None:
    course = db.get(Course, course_id)
    if course is None or course.user_id != user_id:
        raise HTTPException(status_code=404, detail="Course not found.")


def list_course_document_ids(db: Session, user_id: UUID, course_id: UUID) -> list[UUID]:
    query = (
        select(CourseDocument.document_id)
        .join(Document, Document.id == CourseDocument.document_id)
        .where(CourseDocument.course_id == course_id, Document.user_id == user_id)
    )
    return list(db.scalars(query))
