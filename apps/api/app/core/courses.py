from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import and_, delete, exists, func, not_, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.core.models import Course, Document, Note

UNSORTED_NAME = "Unsorted"
UNSORTED_LOCKED_MESSAGE = "Unsorted can't be changed. Add its documents to another course instead."


def get_owned_course(db: Session, user_id: UUID, course_id: UUID) -> Course:
    course = db.get(Course, course_id)
    if course is None or course.user_id != user_id:
        raise HTTPException(status_code=404, detail="Course not found.")
    return course


def get_editable_course(db: Session, user_id: UUID, course_id: UUID) -> Course:
    course = get_owned_course(db, user_id, course_id)
    if course.is_unsorted:
        raise HTTPException(status_code=409, detail=UNSORTED_LOCKED_MESSAGE)
    return course


def lock_courses(db: Session, user_id: UUID) -> None:
    key = func.hashtextextended(f"courses:{user_id}", 0)
    db.execute(select(func.pg_advisory_xact_lock(key)))


def move_to_unsorted(db: Session, user_id: UUID, document_ids: list[UUID]) -> None:
    if not document_ids:
        return
    unsorted = get_or_create_unsorted(db, user_id)
    moved = update(Document).where(Document.user_id == user_id, Document.id.in_(document_ids))
    db.execute(moved.values(course_id=unsorted.id, course_position=None))


def get_or_create_unsorted(db: Session, user_id: UUID) -> Course:
    new_course = insert(Course).values(user_id=user_id, name=UNSORTED_NAME, is_unsorted=True)
    db.execute(new_course.on_conflict_do_nothing())
    return db.scalars(select(Course).where(Course.user_id == user_id, Course.is_unsorted)).one()


def find_emptied_courses(
    db: Session, user_id: UUID, leaving_ids: list[UUID], target_id: UUID | None = None
) -> list[Course]:
    leaves = exists().where(Document.course_id == Course.id, Document.id.in_(leaving_ids))
    stays = exists().where(Document.course_id == Course.id, Document.id.not_in(leaving_ids))
    has_notes = exists().where(Note.course_id == Course.id)
    loses_nothing = and_(Course.is_unsorted, ~has_notes)
    query = select(Course).where(Course.user_id == user_id, leaves, ~stays, not_(loses_nothing)).order_by(Course.name)
    if target_id is not None:
        query = query.where(Course.id != target_id)
    return list(db.scalars(query))


def check_emptying_is_confirmed(emptied: list[Course], is_confirmed: bool) -> None:
    if emptied and not is_confirmed:
        names = ", ".join(course.name for course in emptied)
        raise HTTPException(status_code=409, detail=f"This would leave no documents in {names}. Reload and try again.")


def delete_emptied_courses(db: Session, emptied: list[Course]) -> None:
    db.flush()
    for course in emptied:
        if course.is_unsorted:
            db.execute(delete(Note).where(Note.course_id == course.id))
        else:
            db.delete(course)
