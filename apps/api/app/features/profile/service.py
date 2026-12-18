import logging
from uuid import UUID, uuid4

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core import storage
from app.core.models import Profile
from app.core.profiles import ensure_profile
from app.features.profile.image_check import is_image
from app.features.profile.schemas import (
    AvatarRequest,
    AvatarUploadRequest,
    AvatarUploadResponse,
    ProfileOut,
    UsernameRequest,
)

AVATAR_MAX_BYTES = 2 * 1024 * 1024
AVATAR_URL_SECONDS = 3600
USERNAME_TAKEN = "That username is taken."

logger = logging.getLogger(__name__)


def get_profile(db: Session, user_id: UUID) -> ProfileOut:
    profile = get_own_profile(db, user_id)
    return profile_out(profile)


def update_username(db: Session, user_id: UUID, request: UsernameRequest) -> ProfileOut:
    profile = get_own_profile(db, user_id)
    if profile.username == request.username:
        return profile_out(profile)

    owner_query = select(Profile.user_id).where(Profile.username == request.username)
    is_taken = db.scalar(owner_query) is not None
    if is_taken:
        raise HTTPException(status_code=409, detail=USERNAME_TAKEN)

    profile.username = request.username
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail=USERNAME_TAKEN) from None
    return profile_out(profile)


def start_avatar_upload(user_id: UUID, request: AvatarUploadRequest) -> AvatarUploadResponse:
    is_too_large = request.file_size > AVATAR_MAX_BYTES
    if is_too_large:
        raise HTTPException(status_code=413, detail="Pictures can be at most 2 MB.")

    upload_id = uuid4()
    upload_url = storage.sign_upload_url(avatar_key(user_id, upload_id), request.file_size)
    return AvatarUploadResponse(upload_id=upload_id, upload_url=upload_url, headers=storage.UPLOAD_HEADERS)


def set_avatar(db: Session, user_id: UUID, request: AvatarRequest) -> ProfileOut:
    profile = get_own_profile(db, user_id)
    new_key = avatar_key(user_id, request.upload_id)
    if profile.avatar_key == new_key:
        return profile_out(profile)

    try:
        data = storage.read_file(new_key, max_bytes=AVATAR_MAX_BYTES)
    except storage.FileMissing:
        raise HTTPException(status_code=409, detail="The picture hasn't finished uploading. Try again.") from None

    is_valid_picture = len(data) <= AVATAR_MAX_BYTES and is_image(data)
    if not is_valid_picture:
        delete_quietly(new_key)
        raise HTTPException(status_code=422, detail="Choose a PNG, JPEG, WebP or GIF picture up to 2 MB.")

    old_key = profile.avatar_key
    profile.avatar_key = new_key
    db.commit()
    if old_key:
        delete_quietly(old_key)
    return profile_out(profile)


def remove_avatar(db: Session, user_id: UUID) -> ProfileOut:
    profile = get_own_profile(db, user_id)
    old_key = profile.avatar_key
    profile.avatar_key = None
    db.commit()
    if old_key:
        delete_quietly(old_key)
    return profile_out(profile)


def get_own_profile(db: Session, user_id: UUID) -> Profile:
    ensure_profile(db, user_id)
    db.commit()
    profile = db.get(Profile, user_id)
    if profile is None:
        raise HTTPException(status_code=404, detail="Profile not found.")
    return profile


def profile_out(profile: Profile) -> ProfileOut:
    avatar_url = None
    if profile.avatar_key:
        avatar_url = storage.sign_download_url(profile.avatar_key, expires_in=AVATAR_URL_SECONDS)
    return ProfileOut(username=profile.username, avatar_url=avatar_url)


def avatar_key(user_id: UUID, upload_id: UUID) -> str:
    return f"avatars/{user_id}/{upload_id}"


def delete_quietly(key: str) -> None:
    try:
        storage.delete_file(key)
    except storage.StorageError:
        logger.warning("Couldn't delete old avatar %s", key)
