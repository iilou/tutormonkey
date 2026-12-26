from uuid import UUID

from fastapi import APIRouter

from app.core.auth import CurrentUserId
from app.core.db import Db
from app.core.rate_limit import rate_limit
from app.features.annotations import service
from app.features.annotations.ai import AnnotationAiDependency
from app.features.annotations.schemas import (
    AnnotationOut,
    CreateAnnotationInput,
    SaveReplyInput,
    UpdateAnnotationInput,
)

router = APIRouter(tags=["annotations"])

limit_title_calls = rate_limit("annotation", "chat_requests_per_minute", window_seconds=60)


@router.get("/documents/{document_id}/annotations")
def list_annotations(document_id: UUID, user_id: CurrentUserId, db: Db) -> list[AnnotationOut]:
    return service.list_annotations(db, user_id, document_id)


@router.post("/documents/{document_id}/annotations", status_code=201, dependencies=[limit_title_calls])
def create_annotation(
    document_id: UUID,
    body: CreateAnnotationInput,
    user_id: CurrentUserId,
    db: Db,
    ai: AnnotationAiDependency,
) -> AnnotationOut:
    return service.create_annotation(db, ai, user_id, document_id, body)


@router.post("/messages/{message_id}/annotation", status_code=201, dependencies=[limit_title_calls])
def save_reply(
    message_id: UUID,
    body: SaveReplyInput,
    user_id: CurrentUserId,
    db: Db,
    ai: AnnotationAiDependency,
) -> AnnotationOut:
    return service.save_reply(db, ai, user_id, message_id, body)


@router.patch("/annotations/{annotation_id}", dependencies=[limit_title_calls])
def update_annotation(
    annotation_id: UUID,
    body: UpdateAnnotationInput,
    user_id: CurrentUserId,
    db: Db,
    ai: AnnotationAiDependency,
) -> AnnotationOut:
    return service.update_annotation(db, ai, user_id, annotation_id, body)


@router.delete("/annotations/{annotation_id}", status_code=204)
def delete_annotation(annotation_id: UUID, user_id: CurrentUserId, db: Db) -> None:
    service.delete_annotation(db, user_id, annotation_id)
