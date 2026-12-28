from uuid import UUID

from fastapi import APIRouter

from app.core.auth import CurrentUserId
from app.core.db import Db
from app.features.courses import service
from app.features.courses.schemas import (
    CourseCreateRequest,
    CourseDocumentsRequest,
    CourseOrderRequest,
    CourseOut,
    CourseUpdateRequest,
)

router = APIRouter(prefix="/courses", tags=["courses"])


@router.get("")
def list_courses(user_id: CurrentUserId, db: Db) -> list[CourseOut]:
    return service.list_courses(db, user_id)


@router.post("", status_code=201)
def create_course(request: CourseCreateRequest, user_id: CurrentUserId, db: Db) -> CourseOut:
    return service.create_course(db, user_id, request)


@router.patch("/{course_id}")
def update_course(course_id: UUID, request: CourseUpdateRequest, user_id: CurrentUserId, db: Db) -> CourseOut:
    return service.update_course(db, user_id, course_id, request)


@router.delete("/{course_id}", status_code=204)
def delete_course(course_id: UUID, user_id: CurrentUserId, db: Db, with_documents: bool = False) -> None:
    service.delete_course(db, user_id, course_id, with_documents)


@router.put("/{course_id}/documents")
def set_course_documents(
    course_id: UUID,
    request: CourseDocumentsRequest,
    user_id: CurrentUserId,
    db: Db,
) -> CourseOut:
    return service.set_course_documents(db, user_id, course_id, request)


@router.put("/{course_id}/documents/order")
def reorder_course_documents(
    course_id: UUID,
    request: CourseOrderRequest,
    user_id: CurrentUserId,
    db: Db,
) -> CourseOut:
    return service.reorder_course_documents(db, user_id, course_id, request)


@router.delete("/{course_id}/documents/{document_id}", status_code=204)
def remove_course_document(
    course_id: UUID,
    document_id: UUID,
    user_id: CurrentUserId,
    db: Db,
    confirm_emptied: bool = False,
) -> None:
    service.remove_course_document(db, user_id, course_id, document_id, confirm_emptied)
