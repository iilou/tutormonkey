from uuid import UUID

from fastapi import APIRouter

from app.core.auth import CurrentUserId
from app.core.db import Db
from app.features.annotations import service
from app.features.annotations.schemas import AnnotationOut, SaveAnnotationInput

router = APIRouter(tags=["annotations"])


@router.get("/documents/{document_id}/annotations")
def list_annotations(document_id: UUID, user_id: CurrentUserId, db: Db) -> list[AnnotationOut]:
    return service.list_annotations(db, user_id, document_id)


@router.post("/documents/{document_id}/annotations", status_code=201)
def save_annotation(
    document_id: UUID,
    body: SaveAnnotationInput,
    user_id: CurrentUserId,
    db: Db,
) -> AnnotationOut:
    return service.save_annotation(db, user_id, document_id, body.message_id)


@router.delete("/annotations/{annotation_id}", status_code=204)
def delete_annotation(annotation_id: UUID, user_id: CurrentUserId, db: Db) -> None:
    service.delete_annotation(db, user_id, annotation_id)
