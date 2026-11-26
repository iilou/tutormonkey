from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy.orm import Session

from app.api.dependencies import database_session, require_user_id
from app.api.errors import ErrorResponse
from app.repositories.document_repository import DocumentRepository
from app.schemas.document import (
    CreateDocumentUpload, DeletionResponse, DocumentContentUrl, DocumentIndexStatus, DocumentResponse,
    DocumentUploadResponse, PdfReadingPosition, RetryIndexInput, TextReadingPosition,
)
from app.services.document_service import DocumentService

router = APIRouter(prefix="/documents", tags=["documents"])
ERROR_RESPONSES = {
    status: {"model": ErrorResponse} for status in (401, 404, 409, 413, 422, 500, 503)
}


def document_service(
    request: Request, session: Annotated[Session, Depends(database_session)],
) -> DocumentService:
    settings = request.app.state.settings
    return DocumentService(
        DocumentRepository(session), request.app.state.object_storage,
        upload_max_bytes=settings.upload_max_bytes,
        upload_url_ttl_seconds=settings.upload_url_ttl_seconds,
    )


UserId = Annotated[UUID, Depends(require_user_id)]
Documents = Annotated[DocumentService, Depends(document_service)]


@router.get("", responses=ERROR_RESPONSES)
def list_documents(response: Response, user_id: UserId, service: Documents) -> list[DocumentResponse]:
    response.headers["Cache-Control"] = "private, no-store"
    return service.list_metadata(user_id)


@router.get("/deletions", responses=ERROR_RESPONSES)
def list_deletions(response: Response, user_id: UserId, service: Documents) -> list[DeletionResponse]:
    response.headers["Cache-Control"] = "private, no-store"
    return service.list_deletions(user_id)


@router.post("/uploads", status_code=201, responses=ERROR_RESPONSES)
def authorize_upload(
    upload: CreateDocumentUpload, response: Response,
    user_id: UserId, service: Documents,
) -> DocumentUploadResponse:
    response.headers["Cache-Control"] = "private, no-store"
    return service.authorize_upload(user_id, upload)


@router.post("/{document_id}/complete", responses=ERROR_RESPONSES)
def complete_upload(
    document_id: UUID, response: Response,
    user_id: UserId, service: Documents,
) -> DocumentResponse:
    response.headers["Cache-Control"] = "private, no-store"
    return service.complete_upload(user_id, document_id)


@router.get(
    "/{document_id}",
    responses=ERROR_RESPONSES,
)
def get_document_metadata(
    document_id: UUID,
    response: Response,
    user_id: UserId,
    service: Documents,
) -> DocumentResponse:
    response.headers["Cache-Control"] = "private, no-store"
    return service.get_metadata(user_id, document_id)


@router.get("/{document_id}/content-url", responses=ERROR_RESPONSES)
def get_content_url(
    document_id: UUID, response: Response,
    user_id: UserId, service: Documents,
) -> DocumentContentUrl:
    response.headers["Cache-Control"] = "private, no-store"
    return service.get_content_url(user_id, document_id)


@router.post("/{document_id}/index/retry", responses=ERROR_RESPONSES)
def retry_document_index(
    document_id: UUID, retry: RetryIndexInput, response: Response, user_id: UserId, service: Documents,
) -> DocumentIndexStatus:
    response.headers["Cache-Control"] = "private, no-store"
    return service.retry_index(user_id, document_id, retry.version)


@router.patch("/{document_id}/reading-position", status_code=204, responses=ERROR_RESPONSES)
def save_reading_position(
    document_id: UUID, position: PdfReadingPosition | TextReadingPosition,
    user_id: UserId, service: Documents,
) -> Response:
    service.save_position(user_id, document_id, position)
    return Response(status_code=204, headers={"Cache-Control": "private, no-store"})


@router.delete("/{document_id}", status_code=204, responses=ERROR_RESPONSES)
def delete_document(
    document_id: UUID, user_id: UserId, service: Documents,
) -> Response:
    service.delete_document(user_id, document_id)
    return Response(status_code=204, headers={"Cache-Control": "private, no-store"})
