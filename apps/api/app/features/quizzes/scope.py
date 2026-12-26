from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.models import Chunk, Document
from app.core.schemas import QuizRequest
from app.features.quizzes.passages import PAGE_NUMBER, PageRange


def resolve_pages(db: Session, document: Document, request: QuizRequest) -> PageRange | None:
    if request.start_page is None or request.end_page is None:
        return None
    last_page = find_last_page(db, document.id)
    return check_pages(document.file_type, last_page, request.start_page, request.end_page)


def find_last_page(db: Session, document_id: UUID) -> int | None:
    return db.scalar(select(func.max(PAGE_NUMBER)).where(Chunk.document_id == document_id))


def check_pages(file_type: str, last_page: int | None, start: int, end: int) -> PageRange:
    unit = "page"
    if file_type == "slides":
        unit = "slide"
    if start < 1 or start > end:
        raise HTTPException(status_code=422, detail=f"Ask for a {unit} range like {unit}s 4–12.")
    if last_page is None:
        return PageRange(start, end)
    if start > last_page:
        raise HTTPException(status_code=422, detail=f"The text in this document ends on {unit} {last_page}.")
    return PageRange(start, min(end, last_page))
