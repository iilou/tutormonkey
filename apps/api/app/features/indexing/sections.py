import logging
from collections.abc import Callable
from functools import cache

import pypdfium2 as pdfium
from sqlalchemy import delete
from sqlalchemy.orm import Session

from app.core.file_types import FileType
from app.core.models import Document, DocumentSection
from app.features.indexing.chunking import read_page_text
from app.features.indexing.outline import TocStatus, judge_outline, read_outline
from app.features.indexing.section_ranges import SectionDraft, build_sections, pages_in_order

logger = logging.getLogger("indexing")


def replace_sections(db: Session, document: Document, data: bytes) -> int:
    db.execute(delete(DocumentSection).where(DocumentSection.document_id == document.id))
    try:
        with db.begin_nested():
            status, drafts = outline_sections(data)
            insert_sections(db, document, drafts)
    except Exception:
        logger.exception("Storing the outline of document %s failed.", document.id)
        status = "error"
        drafts = []

    document.toc_status = status
    return len(drafts)


def insert_sections(db: Session, document: Document, drafts: list[SectionDraft]) -> None:
    ids_by_position = {}
    for draft in drafts:
        parent_id = None
        if draft.parent_position is not None:
            parent_id = ids_by_position[draft.parent_position]
        section = DocumentSection(
            document_id=document.id,
            parent_id=parent_id,
            level=draft.level,
            title=draft.title,
            start_page=draft.start_page,
            end_page=draft.end_page,
            position=draft.position,
        )
        db.add(section)
        db.flush()
        ids_by_position[draft.position] = section.id


def outline_sections(data: bytes) -> tuple[TocStatus, list[SectionDraft]]:
    pdf = pdfium.PdfDocument(data)
    try:
        page_count = len(pdf)
        entries = read_outline(pdf)

        @cache
        def read_page(page_number: int) -> str:
            return read_page_text(pdf, page_number)

        status = judge_outline(entries, read_page, page_count)
        if status != "accepted":
            return status, []
        if not pages_in_order(entries):
            return "rejected", []
        return status, build_sections(entries, page_count)
    finally:
        pdf.close()


SECTION_BUILDERS: dict[FileType, Callable[[Session, Document, bytes], int] | None] = {
    "pdf": replace_sections,
    "slides": None,
    "text": None,
}
