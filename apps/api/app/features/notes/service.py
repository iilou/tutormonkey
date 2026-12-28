from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.courses import get_owned_course
from app.core.models import Course, Note
from app.core.small_model import SmallModelAi
from app.features.notes.outputs import to_note_out, to_notes_out
from app.features.notes.page_links import add_page_link, delete_page_link
from app.features.notes.schemas import CreateNoteInput, LinkPageInput, NoteOut, PlaceNoteInput, UpdateNoteInput
from app.features.notes.titles import write_title
from app.features.notes.tree import NoteTree, add_to_tree, load_notes, lock_tree, move_in_tree, save_order


def list_notes(db: Session, user_id: UUID, course_id: UUID) -> list[NoteOut]:
    get_owned_course(db, user_id, course_id)
    notes = load_notes(db, course_id)
    notes_by_id = {note.id: note for note in notes}
    in_reading_order = [notes_by_id[note_id] for note_id in NoteTree(notes).reading_order()]
    return to_notes_out(db, user_id, in_reading_order)


def create_note(
    db: Session,
    ai: SmallModelAi,
    user_id: UUID,
    course_id: UUID,
    body: CreateNoteInput,
) -> NoteOut:
    get_owned_course(db, user_id, course_id)
    title = body.title or write_title(db, user_id, ai, body.content)
    tree = lock_tree(db, course_id)
    note = Note(course_id=course_id, parent_id=body.parent_id, title=title, content=body.content)
    add_to_tree(db, tree, note, body.after_id)
    db.commit()
    return to_note_out(db, user_id, note)


def update_note(
    db: Session,
    ai: SmallModelAi,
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
    return to_note_out(db, user_id, note)


def place_note(db: Session, user_id: UUID, note_id: UUID, body: PlaceNoteInput) -> NoteOut:
    tree = lock_tree(db, get_owned_note(db, user_id, note_id).course_id)
    note = get_owned_note(db, user_id, note_id)
    move_in_tree(db, tree, note, body.parent_id, body.before_id)
    db.commit()
    return to_note_out(db, user_id, note)


def delete_note(db: Session, user_id: UUID, note_id: UUID) -> None:
    tree = lock_tree(db, get_owned_note(db, user_id, note_id).course_id)
    note = get_owned_note(db, user_id, note_id)
    siblings = [sibling_id for sibling_id in tree.siblings_in(note.parent_id) if sibling_id != note.id]
    db.delete(note)
    db.flush()
    save_order(db, siblings)
    db.commit()


def link_page(db: Session, user_id: UUID, note_id: UUID, body: LinkPageInput) -> NoteOut:
    note = get_owned_note(db, user_id, note_id)
    add_page_link(db, user_id, note_id, body)
    return to_note_out(db, user_id, note)


def unlink_page(db: Session, user_id: UUID, note_id: UUID, link_id: UUID) -> None:
    get_owned_note(db, user_id, note_id)
    delete_page_link(db, note_id, link_id)


def get_owned_note(db: Session, user_id: UUID, note_id: UUID) -> Note:
    query = select(Note).join(Course, Course.id == Note.course_id).where(Note.id == note_id, Course.user_id == user_id)
    note = db.scalar(query)
    if note is None:
        raise HTTPException(status_code=404, detail="Note not found.")
    return note
