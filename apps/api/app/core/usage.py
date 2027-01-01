from decimal import Decimal
from typing import Literal
from uuid import UUID

from sqlalchemy.orm import Session

from app.core.credits import CreditKind, charge_credit
from app.core.models import AiUsage

UsageKind = Literal["chat", "embedding", "rerank"]

CREDIT_KIND_FOR_USAGE: dict[UsageKind, CreditKind] = {
    "chat": "llm",
    "rerank": "llm",
    "embedding": "embedding",
}


def record_usage(
    db: Session,
    user_id: UUID,
    kind: UsageKind,
    model: str,
    input_tokens: int,
    output_tokens: int,
    cost: Decimal,
    credit: CreditKind | None = None,
) -> None:
    db.add(
        AiUsage(
            user_id=user_id,
            kind=kind,
            model=model,
            input_tokens=input_tokens,
            output_tokens=output_tokens,
            cost=cost,
        )
    )
    charge_credit(db, user_id, credit or CREDIT_KIND_FOR_USAGE[kind], cost)
