from dataclasses import dataclass
from datetime import UTC, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.models import AiUsage, Profile
from app.core.profiles import ensure_profile

DAILY_CREDIT_USD = Decimal("0.20")
CREDIT_CAP_USD = DAILY_CREDIT_USD * 7

CreditKind = Literal["llm", "embedding"]

CREDIT_COLUMNS = {
    "llm": Profile.llm_credit,
    "embedding": Profile.embedding_credit,
}


@dataclass(frozen=True)
class CreditMessages:
    global_limit: str
    out_of_credit: str


CHAT_CREDIT_MESSAGES = CreditMessages(
    global_limit="TutorMonkey reached today's AI limit. It resets at midnight UTC.",
    out_of_credit="You're out of chat credit. It refills by $0.20 at midnight UTC.",
)


def find_credit_refusal(
    db: Session,
    user_id: UUID,
    kind: CreditKind,
    is_paid: bool,
    messages: CreditMessages,
) -> str | None:
    if not is_paid:
        return None
    if is_global_limit_reached(db):
        return messages.global_limit
    if not has_credit(db, user_id, kind):
        return messages.out_of_credit
    return None


def has_credit(db: Session, user_id: UUID, kind: CreditKind) -> bool:
    if not settings.personal_credits_enabled:
        return True
    ensure_profile(db, user_id)
    balance = db.scalar(select(CREDIT_COLUMNS[kind]).where(Profile.user_id == user_id))
    if balance is None:
        return False
    return balance >= 0


def charge_credit(db: Session, user_id: UUID, kind: CreditKind, cost: Decimal) -> None:
    if not settings.personal_credits_enabled:
        return
    column = CREDIT_COLUMNS[kind]
    db.execute(update(Profile).where(Profile.user_id == user_id).values({column: column - cost}))


def is_global_limit_reached(db: Session) -> bool:
    return spent_today_by_everyone(db) >= settings.global_daily_limit_usd


def spent_today_by_everyone(db: Session) -> Decimal:
    midnight = datetime.now(UTC).replace(hour=0, minute=0, second=0, microsecond=0)
    query = select(func.coalesce(func.sum(AiUsage.cost), 0)).where(AiUsage.created_at >= midnight)
    return db.scalar(query)
