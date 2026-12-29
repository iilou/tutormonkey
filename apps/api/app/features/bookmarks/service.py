from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.models import Bookmark, Document
from app.features.bookmarks.schemas import BookmarkInput

DOCUMENT_NOT_FOUND_MESSAGE = "Document not found."


def get_bookmark(db: Session, user_id: UUID, document_id: UUID) -> Bookmark | None:
    check_owns_document(db, user_id, document_id)
    return db.get(Bookmark, document_id)


def save_bookmark(db: Session, user_id: UUID, document_id: UUID, spot: BookmarkInput) -> BookmarkInput:
    check_owns_document(db, user_id, document_id)
    values = spot.model_dump()
    new_bookmark = insert(Bookmark).values(document_id=document_id, **values)
    try:
        db.execute(new_bookmark.on_conflict_do_update(index_elements=[Bookmark.document_id], set_=values))
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=404, detail=DOCUMENT_NOT_FOUND_MESSAGE) from None
    return spot


def delete_bookmark(db: Session, user_id: UUID, document_id: UUID) -> None:
    check_owns_document(db, user_id, document_id)
    db.execute(delete(Bookmark).where(Bookmark.document_id == document_id))
    db.commit()


def check_owns_document(db: Session, user_id: UUID, document_id: UUID) -> None:
    owned = select(Document.id).where(Document.id == document_id, Document.user_id == user_id)
    if db.scalar(owned) is None:
        raise HTTPException(status_code=404, detail=DOCUMENT_NOT_FOUND_MESSAGE)
