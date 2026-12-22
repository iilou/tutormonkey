import re
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.ai.chat.models import ChatModel
from app.core.models import Chunk, Document
from app.features.quizzes.ai import QuizAi
from app.features.quizzes.model_calls import ask_model
from app.features.quizzes.passages import PageRange
from app.features.quizzes.prompt import build_scope_request
from app.features.quizzes.replies import ScopeReply

UNSUPPORTED_SCOPE_MESSAGE = "I can quiz the whole document or a page range, like pages 400–520."

BARE_REQUEST = re.compile(r"\s*quiz me\s*[.!]*\s*", re.IGNORECASE)


def resolve_pages(
    db: Session,
    ai: QuizAi,
    user_id: UUID,
    model: ChatModel,
    document: Document,
    prompt: str | None,
) -> PageRange | None:
    if is_bare_request(prompt):
        return None
    document_id, file_type = document.id, document.file_type
    request = build_scope_request(model, prompt)
    reply = ask_model(db, ai, user_id, request, ScopeReply)
    if reply is not None and reply.kind == "whole_document":
        return None
    is_range = reply is not None and reply.kind == "page_range"
    if not is_range or reply.start_page is None or reply.end_page is None:
        raise HTTPException(status_code=422, detail=UNSUPPORTED_SCOPE_MESSAGE)
    last_page = find_last_page(db, document_id)
    return check_pages(file_type, last_page, reply.start_page, reply.end_page)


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
