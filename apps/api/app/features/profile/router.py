from fastapi import APIRouter

from app.core.auth import CurrentUserId
from app.core.db import Db
from app.core.rate_limit import rate_limit
from app.features.profile import service
from app.features.profile.schemas import (
    AvatarRequest,
    AvatarUploadRequest,
    AvatarUploadResponse,
    ProfileOut,
    UsernameRequest,
)

router = APIRouter(prefix="/profile", tags=["profile"])


@router.get("")
def get_profile(user_id: CurrentUserId, db: Db) -> ProfileOut:
    return service.get_profile(db, user_id)


@router.put("/username")
def update_username(request: UsernameRequest, user_id: CurrentUserId, db: Db) -> ProfileOut:
    return service.update_username(db, user_id, request)


@router.post(
    "/avatar/uploads",
    status_code=201,
    dependencies=[rate_limit("upload", "uploads_per_hour", window_seconds=3600)],
)
def start_avatar_upload(request: AvatarUploadRequest, user_id: CurrentUserId) -> AvatarUploadResponse:
    return service.start_avatar_upload(user_id, request)


@router.put("/avatar")
def set_avatar(request: AvatarRequest, user_id: CurrentUserId, db: Db) -> ProfileOut:
    return service.set_avatar(db, user_id, request)


@router.delete("/avatar")
def remove_avatar(user_id: CurrentUserId, db: Db) -> ProfileOut:
    return service.remove_avatar(db, user_id)
