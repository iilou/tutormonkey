from collections import defaultdict
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import delete, func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.models import Course, CourseDocument, Document
from app.features.courses.schemas import CourseDocumentOut, CourseDocumentsRequest, CourseNameRequest, CourseOut


def list_courses(db: Session, user_id: UUID) -> list[CourseOut]:
    courses_query = select(Course).where(Course.user_id == user_id).order_by(func.lower(Course.name))
    courses = list(db.scalars(courses_query))
    documents_by_course = load_course_documents(db, [course.id for course in courses])
    return [build_course_out(course, documents_by_course[course.id]) for course in courses]


def create_course(db: Session, user_id: UUID, request: CourseNameRequest) -> CourseOut:
    course = Course(user_id=user_id, name=request.name)
    db.add(course)
    save_name(db, request.name)
    return course_out(db, course)


def rename_course(db: Session, user_id: UUID, course_id: UUID, request: CourseNameRequest) -> CourseOut:
    course = get_owned_course(db, user_id, course_id)
    course.name = request.name
    save_name(db, request.name)
    return course_out(db, course)


def delete_course(db: Session, user_id: UUID, course_id: UUID) -> None:
    course = get_owned_course(db, user_id, course_id)
    db.delete(course)
    db.commit()


def set_course_documents(
    db: Session,
    user_id: UUID,
    course_id: UUID,
    request: CourseDocumentsRequest,
) -> CourseOut:
    course = get_owned_course(db, user_id, course_id)
    document_ids = list(dict.fromkeys(request.document_ids))
    check_available_documents(db, user_id, document_ids)

    db.execute(delete(CourseDocument).where(CourseDocument.course_id == course.id))
    for document_id in document_ids:
        db.add(CourseDocument(course_id=course.id, document_id=document_id))
    db.execute(
        update(Document)
        .where(Document.user_id == user_id)
        .where(Document.current_course_id == course.id)
        .where(Document.id.not_in(document_ids))
        .values(current_course_id=None)
    )
    db.commit()
    return course_out(db, course)


def check_available_documents(db: Session, user_id: UUID, document_ids: list[UUID]) -> None:
    if not document_ids:
        return
    count_query = select(func.count(Document.id)).where(
        Document.id.in_(document_ids),
        Document.user_id == user_id,
        Document.upload_status == "available",
    )
    available_count = db.scalar(count_query)
    is_missing_documents = available_count != len(document_ids)
    if is_missing_documents:
        raise HTTPException(status_code=404, detail="Document not found.")


def get_owned_course(db: Session, user_id: UUID, course_id: UUID) -> Course:
    course = db.get(Course, course_id)
    if course is None or course.user_id != user_id:
        raise HTTPException(status_code=404, detail="Course not found.")
    return course


def course_out(db: Session, course: Course) -> CourseOut:
    documents_by_course = load_course_documents(db, [course.id])
    return build_course_out(course, documents_by_course[course.id])


def save_name(db: Session, name: str) -> None:
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail=f"You already have a course called {name}.") from None


def load_course_documents(db: Session, course_ids: list[UUID]) -> dict[UUID, list[CourseDocumentOut]]:
    query = (
        select(CourseDocument.course_id, Document.id, Document.display_name, Document.file_type)
        .join(Document, Document.id == CourseDocument.document_id)
        .where(CourseDocument.course_id.in_(course_ids))
        .order_by(func.lower(Document.display_name))
    )
    documents_by_course = defaultdict(list)
    for course_id, document_id, display_name, file_type in db.execute(query):
        document = CourseDocumentOut(id=document_id, display_name=display_name, file_type=file_type)
        documents_by_course[course_id].append(document)
    return documents_by_course


def build_course_out(course: Course, documents: list[CourseDocumentOut]) -> CourseOut:
    return CourseOut(id=course.id, name=course.name, created_at=course.created_at, documents=documents)
