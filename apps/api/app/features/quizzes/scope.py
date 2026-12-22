import re
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.models import Chunk
from app.features.quizzes.passages import PageRange

BARE_REQUEST = re.compile(r"\s*quiz me\s*[.!]*\s*", re.IGNORECASE)


def is_bare_request(prompt: str | None) -> bool:
    return prompt is None or BARE_REQUEST.fullmatch(prompt) is not None


def find_last_page(db: Session, document_id: UUID) -> int | None:
    page = Chunk.location["page"].as_integer()
    return db.scalar(select(func.max(page)).where(Chunk.document_id == document_id))


def check_pages(file_type: str, last_page: int | None, start: int, end: int) -> PageRange:
    if file_type != "pdf":
        raise HTTPException(status_code=422, detail="Page ranges only work for PDFs.")
    if start < 1 or start > end:
        raise HTTPException(status_code=422, detail="Enter a page range like 400–520.")
    if last_page is None:
        return PageRange(start, end)
    if start > last_page:
        raise HTTPException(status_code=422, detail=f"The text in this document ends on page {last_page}.")
    return PageRange(start, min(end, last_page))
