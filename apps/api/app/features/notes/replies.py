from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.models import Conversation, Document, Message, Note
from app.core.small_model import SmallModelAi
from app.features.notes.citations import copy_message_citations
from app.features.notes.outputs import to_note_out
from app.features.notes.placement import choose_placement, find_open_parent
from app.features.notes.schemas import NoteOut, SaveReplyInput
from app.features.notes.tree import add_to_tree, lock_tree

REPLY_NOT_FOUND_MESSAGE = "Only finished replies can be saved."


def save_reply(
    db: Session,
    ai: SmallModelAi,
    user_id: UUID,
    message_id: UUID,
    body: SaveReplyInput,
) -> NoteOut:
    message = get_completed_reply(db, user_id, message_id)
    existing = find_saved_reply(db, message_id)
    if existing is not None:
        return to_note_out(db, user_id, existing)

    content = message.content
    placement = choose_placement(db, user_id, ai, message, find_open_course(db, user_id, body.open_document_id))
    course_id = find_open_course(db, user_id, body.open_document_id)
    tree = lock_tree(db, course_id)
    note = Note(
        course_id=course_id,
        message_id=message_id,
        parent_id=find_open_parent(tree, placement.parent_id),
        title=placement.title,
        content=content,
    )
    try:
        add_to_tree(db, tree, note)
        copy_message_citations(db, message_id, note.id)
        db.commit()
    except IntegrityError:
        db.rollback()
        note = find_saved_reply(db, message_id)
        if note is None:
            raise HTTPException(status_code=404, detail=REPLY_NOT_FOUND_MESSAGE) from None
    return to_note_out(db, user_id, note)


def find_open_course(db: Session, user_id: UUID, open_document_id: UUID) -> UUID:
    query = select(Document.course_id).where(Document.id == open_document_id, Document.user_id == user_id)
    course_id = db.scalar(query)
    if course_id is None:
        raise HTTPException(status_code=404, detail="Document not found.")
    return course_id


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
