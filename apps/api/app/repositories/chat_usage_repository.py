from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import Select, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.core.chat_models import ChatModel
from app.models.chat_usage import AiRequest, DailyUsage
from app.models.conversation import Conversation, Message
from app.models.document import Document
from app.repositories.document_repository import available_to

ACTIVE_STATUSES = ("reserved", "running")
# Shared by every transaction that changes balances, including recovery.
USAGE_LOCK_NAMESPACE = 0x54555452


class ChatUsageRepository:
    def __init__(self, session: Session) -> None:
        self.session = session

    def find_retry(self, user_id: UUID, key: UUID) -> tuple[AiRequest, UUID | None] | None:
        row = self.session.execute(
            select(AiRequest, Message.conversation_id)
            .outerjoin(Message, Message.id == AiRequest.message_id)
            .where(AiRequest.user_id == user_id, AiRequest.idempotency_key == key)
        ).one_or_none()
        return (row[0], row[1]) if row is not None else None

    def insert_reservation(
        self, user_id: UUID, key: UUID, model: ChatModel, *, prompt_version: str,
        reserved_cost: Decimal, now: datetime, expires_at: datetime,
    ) -> AiRequest | None:
        return self.session.scalar(
            insert(AiRequest).values(
                user_id=user_id,
                idempotency_key=key,
                usage_date=now.date(),
                provider=model.provider,
                model=model.id,
                prompt_version=prompt_version,
                input_usd_per_million=model.input_usd_per_million,
                output_usd_per_million=model.output_usd_per_million,
                reserved_cost=reserved_cost,
                status="reserved",
                created_at=now,
                expires_at=expires_at,
            ).on_conflict_do_nothing(
                index_elements=[AiRequest.user_id, AiRequest.idempotency_key],
            ).returning(AiRequest)
        )

    def _with_document(self) -> Select[tuple[AiRequest]]:
        return (
            select(AiRequest)
            .select_from(AiRequest)
            .join(Message, Message.id == AiRequest.message_id)
            .join(Conversation, Conversation.id == Message.conversation_id)
            .join(Document, Document.id == Conversation.document_id)
        )

    def find_visible(self, user_id: UUID, request_id: UUID) -> AiRequest | None:
        return self.session.scalar(self._with_document().where(
            AiRequest.id == request_id, AiRequest.user_id == user_id, available_to(user_id),
        ))

    def lock_related_document(self, request_id: UUID) -> bool:
        return self.session.scalar(
            self._with_document()
            .with_only_columns(Document.id)
            .where(
                AiRequest.id == request_id, Document.user_id == AiRequest.user_id,
                Document.upload_status == "available",
            )
            .with_for_update(of=Document)
        ) is not None

    def lock_request(self, request_id: UUID) -> AiRequest | None:
        return self.session.scalar(select(AiRequest).where(AiRequest.id == request_id).with_for_update())

    def expired_requests(self, now: datetime, limit: int) -> list[UUID]:
        return list(self.session.scalars(
            select(AiRequest.id)
            .where(AiRequest.status.in_(ACTIVE_STATUSES), AiRequest.expires_at <= now)
            .order_by(AiRequest.expires_at, AiRequest.id)
            .limit(limit)
        ))

    def lock_balances(self) -> None:
        self.session.execute(select(func.pg_advisory_xact_lock(USAGE_LOCK_NAMESPACE, 1)))

    def get_daily_usage(self, user_id: UUID, usage_date: date) -> DailyUsage | None:
        return self.session.get(DailyUsage, (user_id, usage_date))

    def add_daily_usage(self, user_id: UUID, usage_date: date, now: datetime) -> DailyUsage:
        balance = DailyUsage(
            user_id=user_id, usage_date=usage_date, reserved_cost=Decimal(0),
            spent_cost=Decimal(0), updated_at=now,
        )
        self.session.add(balance)
        return balance

    def global_committed_cost(self) -> Decimal:
        return self.session.scalar(select(
            func.sum(DailyUsage.reserved_cost + DailyUsage.spent_cost),
        )) or Decimal(0)
