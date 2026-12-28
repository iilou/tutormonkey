from uuid import UUID

from sqlalchemy.orm import Session

from app.core.models import Note
from app.features.notes.citations import load_citations
from app.features.notes.page_links import load_page_links
from app.features.notes.schemas import NoteOut


def to_notes_out(db: Session, user_id: UUID, notes: list[Note]) -> list[NoteOut]:
    note_ids = [note.id for note in notes]
    citations_by_note = load_citations(db, user_id, note_ids)
    links_by_note = load_page_links(db, user_id, note_ids)
    return [
        NoteOut(
            id=note.id,
            course_id=note.course_id,
            message_id=note.message_id,
            parent_id=note.parent_id,
            title=note.title,
            content=note.content,
            citations=citations_by_note.get(note.id, []),
            page_links=links_by_note.get(note.id, []),
            created_at=note.created_at,
        )
        for note in notes
    ]


def to_note_out(db: Session, user_id: UUID, note: Note) -> NoteOut:
    return to_notes_out(db, user_id, [note])[0]
