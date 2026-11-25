from datetime import UTC, datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, field_validator

from app.schemas.chat_prompt import ChatPromptInput

TerminalStatus = Literal["completed", "failed", "cancelled", "interrupted"]
RequestStatus = Literal["reserved", "running", TerminalStatus]


class ChatStreamInput(ChatPromptInput):
    model: Annotated[str, Field(min_length=1, max_length=128)]


class ChatRequestResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    message_id: UUID | None
    status: RequestStatus
    model: str
    created_at: AwareDatetime
    completed_at: AwareDatetime | None

    @field_validator("created_at", "completed_at")
    @classmethod
    def as_utc(cls, value: datetime | None) -> datetime | None:
        return value.astimezone(UTC) if value is not None else None
