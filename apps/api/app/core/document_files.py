from uuid import UUID

from app.core import storage
from app.core.models import Document


def cover_path(user_id: UUID, document_id: UUID) -> str:
    return f"covers/{user_id}/{document_id}.webp"


def list_file_keys(document: Document) -> list[str]:
    return [document.storage_key, cover_path(document.user_id, document.id)]


def delete_files(keys: list[str]) -> None:
    for key in keys:
        storage.delete_quietly(key)
