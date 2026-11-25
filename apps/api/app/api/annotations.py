from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from app.api.dependencies import database_session, require_user_id
from app.api.errors import ErrorResponse
from app.repositories.annotation_repository import AnnotationRepository
from app.repositories.document_repository import DocumentRepository
from app.schemas.annotation import AnnotationResponse, SaveAnnotationRequest
from app.services.annotation_service import AnnotationService

router = APIRouter(
    tags=["annotations"],
    responses={status: {"model": ErrorResponse} for status in (401, 404, 409, 422, 500, 503)},
)
PRIVATE_HEADERS = {"Cache-Control": "private, no-store"}


def annotation_service(session: Annotated[Session, Depends(database_session)]) -> AnnotationService:
    return AnnotationService(AnnotationRepository(session), DocumentRepository(session))


UserId = Annotated[UUID, Depends(require_user_id)]
Annotations = Annotated[AnnotationService, Depends(annotation_service)]


@router.get("/documents/{document_id}/annotations")
def list_annotations(
    document_id: UUID, response: Response, user_id: UserId, service: Annotations,
) -> list[AnnotationResponse]:
    response.headers.update(PRIVATE_HEADERS)
    return service.list_annotations(user_id, document_id)


@router.post("/documents/{document_id}/annotations", status_code=201)
def save_annotation(
    document_id: UUID, data: SaveAnnotationRequest, response: Response,
    user_id: UserId, service: Annotations,
) -> AnnotationResponse:
    response.headers.update(PRIVATE_HEADERS)
    return service.save_annotation(user_id, document_id, data.message_id)


@router.delete("/annotations/{annotation_id}", status_code=204)
def delete_annotation(annotation_id: UUID, user_id: UserId, service: Annotations) -> Response:
    service.delete_annotation(user_id, annotation_id)
    return Response(status_code=204, headers=PRIVATE_HEADERS)
