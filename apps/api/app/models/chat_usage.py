from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import BigInteger, Date, DateTime, ForeignKey, Numeric, Text, text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class DailyUsage(Base):
    __tablename__ = "daily_usage"
    __table_args__ = {"schema": "public"}

    user_id: Mapped[UUID] = mapped_column(primary_key=True)
    usage_date: Mapped[date] = mapped_column(Date, primary_key=True)
    reserved_cost: Mapped[Decimal] = mapped_column(Numeric(24, 12), server_default=text("0"))
    spent_cost: Mapped[Decimal] = mapped_column(Numeric(24, 12), server_default=text("0"))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=text("now()"))


class AiRequest(Base):
    __tablename__ = "ai_requests"
    __table_args__ = {"schema": "public"}

    id: Mapped[UUID] = mapped_column(primary_key=True, server_default=text("gen_random_uuid()"))
    # auth.users is managed externally and has no mapped SQLAlchemy table.
    user_id: Mapped[UUID]
    message_id: Mapped[UUID | None] = mapped_column(ForeignKey("public.messages.id", ondelete="SET NULL"))
    idempotency_key: Mapped[UUID]
    usage_date: Mapped[date] = mapped_column(Date)
    provider: Mapped[str] = mapped_column(Text)
    model: Mapped[str] = mapped_column(Text)
    actual_model: Mapped[str | None] = mapped_column(Text)
    prompt_version: Mapped[str] = mapped_column(Text)
    input_usd_per_million: Mapped[Decimal] = mapped_column(Numeric(12, 6))
    output_usd_per_million: Mapped[Decimal] = mapped_column(Numeric(12, 6))
    input_tokens: Mapped[int | None] = mapped_column(BigInteger)
    output_tokens: Mapped[int | None] = mapped_column(BigInteger)
    reserved_cost: Mapped[Decimal] = mapped_column(Numeric(24, 12))
    charged_cost: Mapped[Decimal | None] = mapped_column(Numeric(24, 12))
    cost_basis: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
