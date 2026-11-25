from datetime import UTC, datetime
from typing import Literal
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict, field_validator

TerminalStatus = Literal["completed", "failed", "cancelled", "interrupted"]
RequestStatus = Literal["reserved", "running", TerminalStatus]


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
