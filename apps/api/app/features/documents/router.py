from uuid import UUID

from fastapi import APIRouter

from app.core.auth import CurrentUserId
from app.core.db import Db
from app.core.rate_limit import rate_limit
from app.features.documents import service
from app.features.documents.schemas import (
    ContentUrlOut,
    CurrentCourseRequest,
    DocumentOut,
    ReadingPosition,
    RenameRequest,
    UploadRequest,
    UploadResponse,
)

router = APIRouter(prefix="/documents", tags=["documents"])


@router.get("")
def list_documents(user_id: CurrentUserId, db: Db) -> list[DocumentOut]:
    return service.list_documents(db, user_id)


@router.post(
    "/uploads",
    status_code=201,
    dependencies=[rate_limit("upload", "uploads_per_hour", window_seconds=3600)],
)
def start_upload(upload: UploadRequest, user_id: CurrentUserId, db: Db) -> UploadResponse:
    return service.start_upload(db, user_id, upload)


@router.post("/{document_id}/complete")
def complete_upload(document_id: UUID, user_id: CurrentUserId, db: Db) -> DocumentOut:
    return service.complete_upload(db, user_id, document_id)


@router.get("/{document_id}")
def get_document(document_id: UUID, user_id: CurrentUserId, db: Db) -> DocumentOut:
    return service.get_owned_document(db, user_id, document_id)


@router.patch("/{document_id}")
def rename_document(document_id: UUID, rename: RenameRequest, user_id: CurrentUserId, db: Db) -> DocumentOut:
    return service.rename_document(db, user_id, document_id, rename)


@router.get("/{document_id}/content-url")
def get_content_url(document_id: UUID, user_id: CurrentUserId, db: Db) -> ContentUrlOut:
    content_url = service.get_content_url(db, user_id, document_id)
    return ContentUrlOut(content_url=content_url)


@router.post(
    "/{document_id}/index/retry",
    dependencies=[rate_limit("index-retry", "index_retries_per_hour", window_seconds=3600)],
)
def retry_indexing(document_id: UUID, user_id: CurrentUserId, db: Db) -> DocumentOut:
    return service.retry_indexing(db, user_id, document_id)


@router.put("/{document_id}/reading-position", status_code=204)
def save_reading_position(document_id: UUID, position: ReadingPosition, user_id: CurrentUserId, db: Db) -> None:
    service.save_reading_position(db, user_id, document_id, position)


@router.put("/{document_id}/current-course", status_code=204)
def set_current_course(document_id: UUID, request: CurrentCourseRequest, user_id: CurrentUserId, db: Db) -> None:
    service.set_current_course(db, user_id, document_id, request)


@router.delete("/{document_id}", status_code=204)
def delete_document(document_id: UUID, user_id: CurrentUserId, db: Db) -> None:
    service.delete_document(db, user_id, document_id)
