from uuid import UUID

from fastapi import APIRouter

from app.core.auth import CurrentUserId
from app.core.db import Db
from app.features.courses import service
from app.features.courses.schemas import CourseDocumentsRequest, CourseNameRequest, CourseOut

router = APIRouter(prefix="/courses", tags=["courses"])


@router.get("")
def list_courses(user_id: CurrentUserId, db: Db) -> list[CourseOut]:
    return service.list_courses(db, user_id)


@router.post("", status_code=201)
def create_course(request: CourseNameRequest, user_id: CurrentUserId, db: Db) -> CourseOut:
    return service.create_course(db, user_id, request)


@router.patch("/{course_id}")
def rename_course(course_id: UUID, request: CourseNameRequest, user_id: CurrentUserId, db: Db) -> CourseOut:
    return service.rename_course(db, user_id, course_id, request)


@router.delete("/{course_id}", status_code=204)
def delete_course(course_id: UUID, user_id: CurrentUserId, db: Db) -> None:
    service.delete_course(db, user_id, course_id)


@router.put("/{course_id}/documents")
def set_course_documents(
    course_id: UUID,
    request: CourseDocumentsRequest,
    user_id: CurrentUserId,
    db: Db,
) -> CourseOut:
    return service.set_course_documents(db, user_id, course_id, request)
