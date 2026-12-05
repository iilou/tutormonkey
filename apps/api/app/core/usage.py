from datetime import UTC, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from langfuse import get_client, observe
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.models import AiUsage

UsageKind = Literal["chat", "embedding", "rerank"]


@observe(name="budget-check", capture_input=False, capture_output=False)
def spent_today(db: Session, kind: UsageKind, user_id: UUID | None = None) -> Decimal:
    langfuse = get_client()
    langfuse.update_current_span(input={"kind": kind})

    midnight = datetime.now(UTC).replace(hour=0, minute=0, second=0, microsecond=0)
    query = select(func.coalesce(func.sum(AiUsage.cost), 0)).where(
        AiUsage.kind == kind,
        AiUsage.created_at >= midnight,
    )
    if user_id is not None:
        query = query.where(AiUsage.user_id == user_id)
    spent = db.scalar(query)

    langfuse.update_current_span(output={"spent_usd": float(spent)})
    return spent


def record_usage(
    db: Session,
    user_id: UUID,
    kind: UsageKind,
    model: str,
    input_tokens: int,
    output_tokens: int,
    cost: Decimal,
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
