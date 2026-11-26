from datetime import UTC, datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, field_validator

from app.schemas.citation import Citation


class ConversationTitle(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, hide_input_in_errors=True)

    title: Annotated[str, Field(min_length=1, max_length=255, pattern=r"^[^\x00-\x1f\x7f]+$")]


class ConversationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True, hide_input_in_errors=True)

    id: UUID
    document_id: UUID
    title: str
    created_at: AwareDatetime
    updated_at: AwareDatetime

    @field_validator("created_at", "updated_at")
    @classmethod
    def as_utc(cls, value: datetime) -> datetime:
        return value.astimezone(UTC)


class MessageResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True, hide_input_in_errors=True)

    id: UUID
    role: Literal["user", "assistant"]
    content: str
    status: Literal["pending", "streaming", "completed", "failed", "cancelled"]
    created_at: AwareDatetime
    model: str | None = None
    citations: list[Citation] | None = None

    @field_validator("created_at")
    @classmethod
    def as_utc(cls, value: datetime) -> datetime:
        return value.astimezone(UTC)
