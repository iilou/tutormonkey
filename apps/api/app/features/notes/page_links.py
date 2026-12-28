from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.file_types import FILE_TYPES
from app.core.models import Document, NotePageLink
from app.core.schemas import Location, PdfLocation, SlideLocation
from app.features.notes.schemas import LinkPageInput, PageLinkOut

DOCUMENT_NOT_FOUND_MESSAGE = "Document not found."


def add_page_link(db: Session, user_id: UUID, note_id: UUID, body: LinkPageInput) -> None:
    owned = select(Document.file_type).where(Document.id == body.document_id, Document.user_id == user_id)
    file_type = db.scalar(owned)
    if file_type is None:
        raise HTTPException(status_code=404, detail=DOCUMENT_NOT_FOUND_MESSAGE)

    last_position = select(func.max(NotePageLink.position)).where(NotePageLink.note_id == note_id)
    new_link = insert(NotePageLink).values(
        note_id=note_id,
        document_id=body.document_id,
        location=to_location(file_type, body.page).model_dump(),
        position=func.coalesce(last_position.scalar_subquery(), -1) + 1,
    )
    try:
        db.execute(new_link.on_conflict_do_nothing())
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=404, detail=DOCUMENT_NOT_FOUND_MESSAGE) from None


def delete_page_link(db: Session, note_id: UUID, link_id: UUID) -> None:
    db.execute(delete(NotePageLink).where(NotePageLink.id == link_id, NotePageLink.note_id == note_id))
    db.commit()


def load_page_links(db: Session, user_id: UUID, note_ids: list[UUID]) -> dict[UUID, list[PageLinkOut]]:
    query = (
        select(NotePageLink, Document.display_name)
        .join(Document, (Document.id == NotePageLink.document_id) & (Document.user_id == user_id))
        .where(NotePageLink.note_id.in_(note_ids))
        .order_by(NotePageLink.position, NotePageLink.id)
    )
    links_by_note: dict[UUID, list[PageLinkOut]] = {}
    for link, display_name in db.execute(query):
        link_out = PageLinkOut(
            id=link.id, document_id=link.document_id, display_name=display_name, location=link.location
        )
        links_by_note.setdefault(link.note_id, []).append(link_out)
    return links_by_note


def to_location(file_type: str, page: int) -> Location:
    if FILE_TYPES[file_type].location_kind == "slide":
        return SlideLocation(slide=page)
    return PdfLocation(page=page)
