from uuid import UUID

from fastapi import APIRouter

from app.core.auth import CurrentUserId
from app.core.db import Db
from app.core.rate_limit import rate_limit
from app.core.small_model import SmallModelDependency
from app.features.notes import replies, service
from app.features.notes.schemas import (
    CreateNoteInput,
    LinkPageInput,
    NoteOut,
    PlaceNoteInput,
    SaveReplyInput,
    UpdateNoteInput,
)

router = APIRouter(tags=["notes"])

limit_title_calls = rate_limit("note", "chat_requests_per_minute", window_seconds=60)


@router.get("/courses/{course_id}/notes")
def list_notes(course_id: UUID, user_id: CurrentUserId, db: Db) -> list[NoteOut]:
    return service.list_notes(db, user_id, course_id)


@router.post("/courses/{course_id}/notes", status_code=201, dependencies=[limit_title_calls])
def create_note(
    course_id: UUID,
    body: CreateNoteInput,
    user_id: CurrentUserId,
    db: Db,
    ai: SmallModelDependency,
) -> NoteOut:
    return service.create_note(db, ai, user_id, course_id, body)


@router.post("/messages/{message_id}/note", status_code=201, dependencies=[limit_title_calls])
def save_reply(
    message_id: UUID,
    body: SaveReplyInput,
    user_id: CurrentUserId,
    db: Db,
    ai: SmallModelDependency,
) -> NoteOut:
    return replies.save_reply(db, ai, user_id, message_id, body)


@router.patch("/notes/{note_id}", dependencies=[limit_title_calls])
def update_note(
    note_id: UUID,
    body: UpdateNoteInput,
    user_id: CurrentUserId,
    db: Db,
    ai: SmallModelDependency,
) -> NoteOut:
    return service.update_note(db, ai, user_id, note_id, body)


@router.put("/notes/{note_id}/place")
def place_note(note_id: UUID, body: PlaceNoteInput, user_id: CurrentUserId, db: Db) -> NoteOut:
    return service.place_note(db, user_id, note_id, body)


@router.delete("/notes/{note_id}", status_code=204)
def delete_note(note_id: UUID, user_id: CurrentUserId, db: Db) -> None:
    service.delete_note(db, user_id, note_id)


@router.post("/notes/{note_id}/page-links", status_code=201)
def link_page(note_id: UUID, body: LinkPageInput, user_id: CurrentUserId, db: Db) -> NoteOut:
    return service.link_page(db, user_id, note_id, body)


@router.delete("/notes/{note_id}/page-links/{link_id}", status_code=204)
def unlink_page(note_id: UUID, link_id: UUID, user_id: CurrentUserId, db: Db) -> None:
    service.unlink_page(db, user_id, note_id, link_id)
