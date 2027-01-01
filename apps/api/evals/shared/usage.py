from decimal import Decimal
from typing import Self
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.models import AiUsage
from evals.shared.run_files import Record


class Usage(Record):
    cost_usd: Decimal = Decimal(0)
    input_tokens: int = 0
    output_tokens: int = 0

    def __sub__(self, earlier: Self) -> "Usage":
        return Usage(
            cost_usd=self.cost_usd - earlier.cost_usd,
            input_tokens=self.input_tokens - earlier.input_tokens,
            output_tokens=self.output_tokens - earlier.output_tokens,
        )


def read_usage(db: Session, user_id: UUID) -> Usage:
    columns = (AiUsage.cost, AiUsage.input_tokens, AiUsage.output_tokens)
    query = select(*(func.coalesce(func.sum(column), 0) for column in columns)).where(AiUsage.user_id == user_id)
    cost, input_tokens, output_tokens = db.execute(query).one()
    return Usage(cost_usd=cost, input_tokens=input_tokens, output_tokens=output_tokens)
