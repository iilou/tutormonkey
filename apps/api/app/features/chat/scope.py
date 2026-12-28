from dataclasses import dataclass
from uuid import UUID

from sqlalchemy import exists, select
from sqlalchemy.orm import Session

from app.core.models import Chunk, Document
from app.features.chat.schemas import RetryInput, Scope

DOCUMENT_NOTICE = "This document isn't indexed yet. Answering from the reader context only."
COURSE_NOTICE = "This course has no indexed documents yet. Answering from the reader context only."


@dataclass(frozen=True)
class SearchScope:
    name: Scope
    document_ids: list[UUID] | None = None
    empty_notice: str | None = None


def resolve_scope(db: Session, user_id: UUID, reply_input: RetryInput, document: Document) -> SearchScope:
    if reply_input.scope == "document":
        return SearchScope("document", [document.id], DOCUMENT_NOTICE)
    if reply_input.scope == "course":
        document_ids = list_course_document_ids(db, user_id, document.course_id)
        return SearchScope("course", document_ids, COURSE_NOTICE)
    return SearchScope(reply_input.scope)


def has_indexed_chunks(db: Session, document_ids: list[UUID]) -> bool:
    if not document_ids:
        return False
    query = select(exists().where(Chunk.document_id.in_(document_ids)))
    return bool(db.scalar(query))


def list_course_document_ids(db: Session, user_id: UUID, course_id: UUID) -> list[UUID]:
    query = select(Document.id).where(Document.course_id == course_id, Document.user_id == user_id)
    return list(db.scalars(query))
