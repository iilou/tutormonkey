from app.core.file_types import FileType
from app.core.schemas import MAX_PAGE_NUMBER, QuizRequest
from app.features.chat.understand import Understanding

NOT_INDEXED_NOTICE = "This document isn't indexed yet, so I can't quiz you on it. Try again when it's ready."
MAX_TOPIC_CHARACTERS = 200


def build_quiz_request(understanding: Understanding, question: str) -> QuizRequest:
    start, end = understanding.start_page, understanding.end_page
    if start is None:
        start = end
    if end is None:
        end = start
    topic = " ".join((understanding.topic or "").split())[:MAX_TOPIC_CHARACTERS]
    return QuizRequest(
        start_page=clamp_page(start),
        end_page=clamp_page(end),
        topic=topic or None,
        prompt=question,
    )


def clamp_page(page: int | None) -> int | None:
    if page is None:
        return None
    return max(0, min(page, MAX_PAGE_NUMBER))


def describe_quiz(request: QuizRequest, file_type: FileType) -> str:
    pages = describe_pages(request, file_type)
    if request.topic and pages:
        return f"Here's a quiz on {request.topic}, {pages}."
    return f"Here's a quiz on {request.topic or pages or 'the whole document'}."


def describe_pages(request: QuizRequest, file_type: FileType) -> str | None:
    if request.start_page is None:
        return None
    unit = "page"
    if file_type == "slides":
        unit = "slide"
    if request.start_page == request.end_page:
        return f"{unit} {request.start_page}"
    if request.end_page == MAX_PAGE_NUMBER:
        return f"{unit}s {request.start_page} to the end"
    return f"{unit}s {request.start_page}–{request.end_page}"
