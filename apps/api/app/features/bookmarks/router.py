from uuid import UUID

from fastapi import APIRouter

from app.core.auth import CurrentUserId
from app.core.db import Db
from app.features.bookmarks import service
from app.features.bookmarks.schemas import BookmarkInput, BookmarkOut

router = APIRouter(prefix="/documents/{document_id}/bookmark", tags=["bookmarks"])


@router.get("")
def get_bookmark(document_id: UUID, user_id: CurrentUserId, db: Db) -> BookmarkOut | None:
    return service.get_bookmark(db, user_id, document_id)


@router.put("")
def save_bookmark(document_id: UUID, spot: BookmarkInput, user_id: CurrentUserId, db: Db) -> BookmarkOut:
    return service.save_bookmark(db, user_id, document_id, spot)


@router.delete("", status_code=204)
def delete_bookmark(document_id: UUID, user_id: CurrentUserId, db: Db) -> None:
    service.delete_bookmark(db, user_id, document_id)
