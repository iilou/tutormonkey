from uuid import UUID, uuid4

from sqlalchemy.orm import Session

from app.core.models import Course


def add_course(session: Session, user_id: UUID, name: str | None = None) -> UUID:
    course = Course(user_id=user_id, name=name or f"Course {uuid4()}")
    session.add(course)
    session.flush()
    return course.id
