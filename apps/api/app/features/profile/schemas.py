from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, Field, StringConstraints

Username = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True,
        to_lower=True,
        pattern=r"^[A-Za-z0-9_]{3,24}$",
    ),
]


class UsernameRequest(BaseModel):
    username: Username


class AvatarUploadRequest(BaseModel):
    file_size: int = Field(ge=1)


class AvatarUploadResponse(BaseModel):
    upload_id: UUID
    upload_url: str
    headers: dict[str, str]


class AvatarRequest(BaseModel):
    upload_id: UUID


class ProfileOut(BaseModel):
    username: str | None
    avatar_url: str | None
