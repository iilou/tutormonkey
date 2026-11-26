from datetime import datetime
from uuid import UUID

from sqlalchemy import DateTime, ForeignKey, Text, func, text
from sqlalchemy.dialects.postgresql import ARRAY, JSONB, UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class Annotation(Base):
    __tablename__ = "annotations"
    __table_args__ = {"schema": "public"}

    id: Mapped[UUID] = mapped_column(primary_key=True, server_default=text("gen_random_uuid()"))
    document_id: Mapped[UUID] = mapped_column(ForeignKey("public.documents.id", ondelete="CASCADE"))
    message_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("public.messages.id", ondelete="SET NULL"), unique=True,
    )
    content: Mapped[str] = mapped_column(Text)
    sources: Mapped[list[dict[str, str | int]]] = mapped_column(JSONB)
    citations: Mapped[list | None] = mapped_column(JSONB(none_as_null=True))
    evidence_document_ids: Mapped[list[UUID]] = mapped_column(ARRAY(PG_UUID), server_default=text("'{}'"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
