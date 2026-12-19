from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.credits import CREDIT_CAP_USD
from app.core.models import Profile
from app.core.profiles import ensure_profile
from app.features.credits.schemas import CreditsOut


def get_credits(db: Session, user_id: UUID) -> CreditsOut:
    ensure_profile(db, user_id)
    db.commit()
    query = select(Profile.llm_credit, Profile.embedding_credit).where(Profile.user_id == user_id)
    row = db.execute(query).first()
    if row is None:
        raise HTTPException(status_code=404, detail="Profile not found.")
    return CreditsOut(
        chat=float(row.llm_credit),
        indexing=float(row.embedding_credit),
        cap=float(CREDIT_CAP_USD),
    )
