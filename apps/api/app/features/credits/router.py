from fastapi import APIRouter

from app.core.auth import CurrentUserId
from app.core.db import Db
from app.features.credits import service
from app.features.credits.schemas import CreditsOut

router = APIRouter(prefix="/credits", tags=["credits"])


@router.get("")
def get_credits(user_id: CurrentUserId, db: Db) -> CreditsOut:
    return service.get_credits(db, user_id)
