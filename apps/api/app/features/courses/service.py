from collections import defaultdict
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import case, exists, func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.courses import (
    check_emptying_is_confirmed,
    delete_emptied_courses,
    find_emptied_courses,
    get_editable_course,
    get_owned_course,
    lock_courses,
    move_to_unsorted,
)
from app.core.document_files import delete_files, list_file_keys
from app.core.models import Course, Document, Note
from app.features.courses.schemas import (
    CourseCreateRequest,
    CourseDocumentOut,
    CourseDocumentsRequest,
    CourseOrderRequest,
    CourseOut,
    CourseUpdateRequest,
)


def list_courses(db: Session, user_id: UUID) -> list[CourseOut]:
    has_documents = exists().where(Document.course_id == Course.id)
    courses_query = (
        select(Course)
        .where(Course.user_id == user_id, or_(~Course.is_unsorted, has_documents))
        .order_by(Course.is_unsorted, func.lower(Course.name))
    )
    courses = list(db.scalars(courses_query))
    return build_courses_out(db, courses)


def create_course(db: Session, user_id: UUID, request: CourseCreateRequest) -> CourseOut:
    lock_courses(db, user_id)
    document_ids = list(dict.fromkeys(request.document_ids))
    check_available_documents(db, user_id, document_ids)
    course = Course(user_id=user_id, name=request.name)
    db.add(course)
    flush_name(db, request.name)
    move_into_course(db, user_id, course, document_ids, request.confirm_emptied)
    db.commit()
    return course_out(db, course)


def update_course(db: Session, user_id: UUID, course_id: UUID, request: CourseUpdateRequest) -> CourseOut:
    lock_courses(db, user_id)
    course = get_editable_course(db, user_id, course_id)
    if request.name is not None:
        course.name = request.name
    if request.description is not None:
        course.description = request.description
    flush_name(db, course.name)
    db.commit()
    return course_out(db, course)


def delete_course(db: Session, user_id: UUID, course_id: UUID, with_documents: bool) -> None:
    lock_courses(db, user_id)
    course = get_editable_course(db, user_id, course_id)
    documents = list(db.scalars(select(Document).where(Document.course_id == course.id)))
    file_keys: list[str] = []
    if with_documents:
        for document in documents:
            file_keys.extend(list_file_keys(document))
            db.delete(document)
    else:
        move_to_unsorted(db, user_id, [document.id for document in documents])
    delete_emptied_courses(db, [course])
    db.commit()
    delete_files(file_keys)


def set_course_documents(
    db: Session,
    user_id: UUID,
    course_id: UUID,
    request: CourseDocumentsRequest,
) -> CourseOut:
    lock_courses(db, user_id)
    course = get_editable_course(db, user_id, course_id)
    document_ids = list(dict.fromkeys(request.document_ids))
    check_available_documents(db, user_id, document_ids)

    unlisted_query = select(Document.id).where(
        Document.course_id == course.id,
        Document.upload_status == "available",
        Document.id.not_in(document_ids),
    )
    move_to_unsorted(db, user_id, list(db.scalars(unlisted_query)))
    move_into_course(db, user_id, course, document_ids, request.confirm_emptied)
    db.commit()
    return course_out(db, course)


def move_into_course(
    db: Session, user_id: UUID, course: Course, document_ids: list[UUID], confirm_emptied: bool
) -> None:
    emptied = find_emptied_courses(db, user_id, document_ids, target_id=course.id)
    check_emptying_is_confirmed(emptied, confirm_emptied)
    chosen = update(Document).where(Document.user_id == user_id, Document.id.in_(document_ids))
    db.execute(chosen.values(course_id=course.id, course_position=position_in(document_ids)))
    delete_emptied_courses(db, emptied)


def reorder_course_documents(
    db: Session,
    user_id: UUID,
    course_id: UUID,
    request: CourseOrderRequest,
) -> CourseOut:
    lock_courses(db, user_id)
    course = get_owned_course(db, user_id, course_id)
    document_ids = list(dict.fromkeys(request.document_ids))
    if not document_ids:
        return course_out(db, course)

    members_query = select(func.count(Document.id)).where(
        Document.course_id == course.id,
        Document.id.in_(document_ids),
    )
    has_other_documents = db.scalar(members_query) != len(document_ids)
    if has_other_documents:
        raise HTTPException(status_code=409, detail="This course has changed. Try again.")

    members = update(Document).where(Document.course_id == course.id)
    db.execute(members.values(course_position=position_in(document_ids)))
    db.commit()
    return course_out(db, course)


def remove_course_document(
    db: Session, user_id: UUID, course_id: UUID, document_id: UUID, confirm_emptied: bool
) -> None:
    lock_courses(db, user_id)
    course = get_editable_course(db, user_id, course_id)
    is_member = db.scalar(select(exists().where(Document.id == document_id, Document.course_id == course.id)))
    if not is_member:
        return
    emptied = find_emptied_courses(db, user_id, [document_id])
    check_emptying_is_confirmed(emptied, confirm_emptied)
    move_to_unsorted(db, user_id, [document_id])
    delete_emptied_courses(db, emptied)
    db.commit()


def position_in(document_ids: list[UUID]):
    positions = {document_id: position for position, document_id in enumerate(document_ids)}
    return case(positions, value=Document.id, else_=None)


def check_available_documents(db: Session, user_id: UUID, document_ids: list[UUID]) -> None:
    count_query = select(func.count(Document.id)).where(
        Document.id.in_(document_ids),
        Document.user_id == user_id,
        Document.upload_status == "available",
    )
    available_count = db.scalar(count_query)
    is_missing_documents = available_count != len(document_ids)
    if is_missing_documents:
        raise HTTPException(status_code=404, detail="Document not found.")


def course_out(db: Session, course: Course) -> CourseOut:
    return build_courses_out(db, [course])[0]


def flush_name(db: Session, name: str) -> None:
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail=f"You already have a course called {name}.") from None


def load_course_documents(db: Session, course_ids: list[UUID]) -> dict[UUID, list[CourseDocumentOut]]:
    query = (
        select(Document.course_id, Document.id, Document.display_name, Document.file_type)
        .where(Document.course_id.in_(course_ids), Document.upload_status == "available")
        .order_by(Document.course_position.nulls_last(), Document.created_at, Document.id)
    )
    documents_by_course = defaultdict(list)
    for course_id, document_id, display_name, file_type in db.execute(query):
        document = CourseDocumentOut(id=document_id, display_name=display_name, file_type=file_type)
        documents_by_course[course_id].append(document)
    return documents_by_course


def count_notes(db: Session, course_ids: list[UUID]) -> dict[UUID, int]:
    query = select(Note.course_id, func.count(Note.id)).where(Note.course_id.in_(course_ids)).group_by(Note.course_id)
    return {course_id: count for course_id, count in db.execute(query)}


def build_courses_out(db: Session, courses: list[Course]) -> list[CourseOut]:
    course_ids = [course.id for course in courses]
    documents_by_course = load_course_documents(db, course_ids)
    note_counts = count_notes(db, course_ids)
    return [
        CourseOut(
            id=course.id,
            name=course.name,
            description=course.description,
            is_unsorted=course.is_unsorted,
            note_count=note_counts.get(course.id, 0),
            created_at=course.created_at,
            documents=documents_by_course[course.id],
        )
        for course in courses
    ]
