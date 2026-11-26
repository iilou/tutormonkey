from collections.abc import Callable
from datetime import UTC, datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import Settings
from app.integrations.ollama_embeddings import EmbeddingUnavailable
from app.models.chat_usage import AiRequest
from app.repositories.chat_usage_repository import ChatUsageRepository


class RetrievalBudgetExceeded(EmbeddingUnavailable):
    pass


def charge_query(
    sessions: sessionmaker[Session], settings: Settings, request_id: UUID, maximum: Decimal,
) -> Callable[[Decimal], None]:
    with sessions.begin() as session:
        usage = ChatUsageRepository(session)
        usage.lock_balances()
        request = session.get(AiRequest, request_id)
        now = datetime.now(UTC)
        if request is None or request.status != "reserved" or request.expires_at <= now:
            raise RetrievalBudgetExceeded()
        owner, day = request.user_id, request.usage_date
        balance = usage.get_daily_usage(owner, day)
        if balance is None or (
            balance.spent_cost + balance.reserved_cost + maximum > settings.chat_daily_user_limit_usd
            or usage.global_committed_cost() + maximum > settings.chat_global_limit_usd
        ):
            raise RetrievalBudgetExceeded()
        balance.spent_cost += maximum
        balance.updated_at = now

    def reconcile(actual: Decimal) -> None:
        with sessions.begin() as session:
            usage = ChatUsageRepository(session)
            usage.lock_balances()
            balance = usage.get_daily_usage(owner, day)
            balance.spent_cost += actual - maximum
            balance.updated_at = datetime.now(UTC)

    return reconcile


def charge_ingestion(
    sessions: sessionmaker[Session], limit: Decimal, maximum: Decimal,
) -> Callable[[Decimal], None]:
    day = datetime.now(UTC).date()
    if maximum > limit:
        raise RetrievalBudgetExceeded()
    with sessions.begin() as session:
        charged = session.scalar(text("""
            insert into public.ingestion_usage (usage_date, committed_cost)
            values (:day, :cost)
            on conflict (usage_date) do update
            set committed_cost = ingestion_usage.committed_cost + excluded.committed_cost
            where ingestion_usage.committed_cost + excluded.committed_cost <= :limit
            returning committed_cost
        """), {"day": day, "cost": maximum, "limit": limit})
        if charged is None:
            raise RetrievalBudgetExceeded()

    def reconcile(actual: Decimal) -> None:
        with sessions.begin() as session:
            session.execute(text("""
                update public.ingestion_usage set committed_cost = committed_cost + :delta
                where usage_date = :day
            """), {"day": day, "delta": actual - maximum})

    return reconcile
