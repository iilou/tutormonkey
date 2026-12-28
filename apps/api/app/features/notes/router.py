from uuid import UUID

from fastapi import APIRouter

from app.core.auth import CurrentUserId
from app.core.db import Db
from app.core.rate_limit import rate_limit
from app.features.notes import service
from app.features.notes.ai import NoteAiDependency
from app.features.notes.schemas import (
    CreateNoteInput,
    NoteOut,
    SaveReplyInput,
    UpdateNoteInput,
)

router = APIRouter(tags=["notes"])

limit_title_calls = rate_limit("note", "chat_requests_per_minute", window_seconds=60)


@router.get("/documents/{document_id}/notes")
def list_notes(document_id: UUID, user_id: CurrentUserId, db: Db) -> list[NoteOut]:
    return service.list_notes(db, user_id, document_id)


@router.post("/documents/{document_id}/notes", status_code=201, dependencies=[limit_title_calls])
def create_note(
    document_id: UUID,
    body: CreateNoteInput,
    user_id: CurrentUserId,
    db: Db,
    ai: NoteAiDependency,
) -> NoteOut:
    return service.create_note(db, ai, user_id, document_id, body)


@router.post("/messages/{message_id}/note", status_code=201, dependencies=[limit_title_calls])
def save_reply(
    message_id: UUID,
    body: SaveReplyInput,
    user_id: CurrentUserId,
    db: Db,
    ai: NoteAiDependency,
) -> NoteOut:
    return service.save_reply(db, ai, user_id, message_id, body)


@router.patch("/notes/{note_id}", dependencies=[limit_title_calls])
def update_note(
    note_id: UUID,
    body: UpdateNoteInput,
    user_id: CurrentUserId,
    db: Db,
    ai: NoteAiDependency,
) -> NoteOut:
    return service.update_note(db, ai, user_id, note_id, body)


@router.delete("/notes/{note_id}", status_code=204)
def delete_note(note_id: UUID, user_id: CurrentUserId, db: Db) -> None:
    service.delete_note(db, user_id, note_id)
