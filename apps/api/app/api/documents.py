from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy.orm import Session

from app.api.dependencies import database_session, require_user_id
from app.api.errors import ErrorResponse
from app.repositories.document_repository import DocumentRepository
from app.schemas.document import (
    CreateDocumentUpload, DeletionResponse, DocumentContentUrl, DocumentResponse,
    DocumentUploadResponse, PdfReadingPosition, TextReadingPosition,
)
from app.services.document_service import DocumentService

router = APIRouter(prefix="/documents", tags=["documents"])
ERROR_RESPONSES = {
    status: {"model": ErrorResponse} for status in (401, 404, 409, 413, 422, 500, 503)
}


def document_service(session: Annotated[Session, Depends(database_session)]) -> DocumentService:
    return DocumentService(DocumentRepository(session))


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
    upload: CreateDocumentUpload, request: Request, response: Response,
    user_id: UserId, service: Documents,
) -> DocumentUploadResponse:
    response.headers["Cache-Control"] = "private, no-store"
    return service.authorize_upload(
        user_id, upload, request.app.state.object_storage, request.app.state.settings.upload_max_bytes,
        request.app.state.settings.upload_url_ttl_seconds,
    )


@router.post("/{document_id}/complete", responses=ERROR_RESPONSES)
def complete_upload(
    document_id: UUID, request: Request, response: Response,
    user_id: UserId, service: Documents,
) -> DocumentResponse:
    response.headers["Cache-Control"] = "private, no-store"
    return service.complete_upload(
        user_id, document_id, request.app.state.object_storage,
        request.app.state.settings.upload_max_bytes,
    )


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
    document_id: UUID, request: Request, response: Response,
    user_id: UserId, service: Documents,
) -> DocumentContentUrl:
    response.headers["Cache-Control"] = "private, no-store"
    return service.get_content_url(user_id, document_id, request.app.state.object_storage)


@router.patch("/{document_id}/reading-position", responses=ERROR_RESPONSES)
def save_reading_position(
    document_id: UUID, position: PdfReadingPosition | TextReadingPosition,
    response: Response, user_id: UserId, service: Documents,
) -> DocumentResponse:
    response.headers["Cache-Control"] = "private, no-store"
    return service.save_position(user_id, document_id, position)


@router.delete("/{document_id}", status_code=204, responses=ERROR_RESPONSES)
def delete_document(
    document_id: UUID, request: Request, user_id: UserId, service: Documents,
) -> Response:
    service.delete_document(user_id, document_id, request.app.state.object_storage)
    return Response(status_code=204, headers={"Cache-Control": "private, no-store"})
