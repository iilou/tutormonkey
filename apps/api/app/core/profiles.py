from uuid import UUID

from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.core.models import Profile


def ensure_profile(db: Session, user_id: UUID) -> None:
    statement = insert(Profile).values(user_id=user_id).on_conflict_do_nothing(index_elements=[Profile.user_id])
    db.execute(statement)
