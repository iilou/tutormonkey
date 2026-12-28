from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.models import Conversation, Document, Message, Note
from app.core.schemas import CitationOut
from app.features.notes.ai import NoteAi
from app.features.notes.citations import copy_message_citations, load_citations
from app.features.notes.schemas import (
    CreateNoteInput,
    NoteOut,
    SaveReplyInput,
    UpdateNoteInput,
)
from app.features.notes.titles import write_title

DELETED_DOCUMENT_MESSAGE = "The document you asked this in was deleted, so the reply can't be saved."
REPLY_NOT_FOUND_MESSAGE = "Only finished replies can be saved."


def list_notes(db: Session, user_id: UUID, document_id: UUID) -> list[NoteOut]:
    check_document_is_owned(db, user_id, document_id)
    query = select(Note).where(Note.document_id == document_id).order_by(Note.page, Note.created_at, Note.id)
    notes = list(db.scalars(query))
    citations_by_note = load_citations(db, user_id, [note.id for note in notes])
    return [to_note_out(note, citations_by_note) for note in notes]


def create_note(
    db: Session,
    ai: NoteAi,
    user_id: UUID,
    document_id: UUID,
    body: CreateNoteInput,
) -> NoteOut:
    check_document_is_owned(db, user_id, document_id)
    title = body.title or write_title(db, user_id, ai, body.content)
    note = Note(document_id=document_id, page=body.page, title=title, content=body.content)
    db.add(note)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=404, detail="Document not found.") from None
    return to_note_out(note, {})


def save_reply(
    db: Session,
    ai: NoteAi,
    user_id: UUID,
    message_id: UUID,
    body: SaveReplyInput,
) -> NoteOut:
    message = get_completed_reply(db, user_id, message_id)
    existing = find_saved_reply(db, message_id)
    if existing is not None:
        return with_citations(db, user_id, existing)

    document_id, page = place_reply(db, user_id, message, body)
    content = message.content
    title = write_title(db, user_id, ai, content)
    note = Note(document_id=document_id, message_id=message_id, page=page, title=title, content=content)
    try:
        db.add(note)
        db.flush()
        copy_message_citations(db, message_id, note.id)
        db.commit()
    except IntegrityError:
        db.rollback()
        note = find_saved_reply(db, message_id)
        if note is None:
            raise HTTPException(status_code=404, detail=REPLY_NOT_FOUND_MESSAGE) from None
    return with_citations(db, user_id, note)


def update_note(
    db: Session,
    ai: NoteAi,
    user_id: UUID,
    note_id: UUID,
    body: UpdateNoteInput,
) -> NoteOut:
    get_owned_note(db, user_id, note_id)
    title = body.title or write_title(db, user_id, ai, body.content)
    note = get_owned_note(db, user_id, note_id)
    note.title = title
    note.content = body.content
    db.commit()
    return with_citations(db, user_id, note)


def delete_note(db: Session, user_id: UUID, note_id: UUID) -> None:
    note = get_owned_note(db, user_id, note_id)
    db.delete(note)
    db.commit()


def place_reply(db: Session, user_id: UUID, message: Message, body: SaveReplyInput) -> tuple[UUID, int]:
    if message.page is None:
        check_document_is_owned(db, user_id, body.open_document_id)
        return body.open_document_id, body.open_page
    if message.document_id is None:
        raise HTTPException(status_code=409, detail=DELETED_DOCUMENT_MESSAGE)
    return message.document_id, message.page


def find_saved_reply(db: Session, message_id: UUID) -> Note | None:
    return db.scalar(select(Note).where(Note.message_id == message_id))


def get_completed_reply(db: Session, user_id: UUID, message_id: UUID) -> Message:
    query = (
        select(Message)
        .join(Conversation, Conversation.id == Message.conversation_id)
        .where(
            Message.id == message_id,
            Message.role == "assistant",
            Message.status == "completed",
            Conversation.user_id == user_id,
        )
    )
    message = db.scalar(query)
    if message is None or not message.content.strip():
        raise HTTPException(status_code=404, detail=REPLY_NOT_FOUND_MESSAGE)
    return message


def get_owned_note(db: Session, user_id: UUID, note_id: UUID) -> Note:
    query = (
        select(Note)
        .join(Document, Document.id == Note.document_id)
        .where(Note.id == note_id, Document.user_id == user_id)
    )
    note = db.scalar(query)
    if note is None:
        raise HTTPException(status_code=404, detail="Note not found.")
    return note


def check_document_is_owned(db: Session, user_id: UUID, document_id: UUID) -> None:
    document = db.get(Document, document_id)
    if document is None or document.user_id != user_id:
        raise HTTPException(status_code=404, detail="Document not found.")


def with_citations(db: Session, user_id: UUID, note: Note) -> NoteOut:
    return to_note_out(note, load_citations(db, user_id, [note.id]))


def to_note_out(note: Note, citations_by_note: dict[UUID, list[CitationOut]]) -> NoteOut:
    return NoteOut(
        id=note.id,
        document_id=note.document_id,
        message_id=note.message_id,
        page=note.page,
        title=note.title,
        content=note.content,
        citations=citations_by_note.get(note.id, []),
        created_at=note.created_at,
    )
