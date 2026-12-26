from collections.abc import Iterator
from contextlib import contextmanager
from uuid import UUID

from langfuse import get_client, propagate_attributes

from app.features.quizzes.passages import PageRange
from app.features.quizzes.writing import WritingResult, WritingTask


@contextmanager
def trace_quiz(name: str, user_id: UUID, conversation_id: UUID) -> Iterator[None]:
    with propagate_attributes(
        user_id=str(user_id),
        session_id=str(conversation_id),
        trace_name=name,
        tags=["quiz"],
    ):
        yield


def describe_writing(quiz_id: UUID, question_id: UUID, task: WritingTask, result: WritingResult) -> None:
    kind = None
    if result.draft is not None:
        kind = result.draft.kind
    describe_call(
        quiz_id,
        question_id,
        scope=describe_scope(task.pages),
        topic=task.topic,
        kind=kind,
        decisions=result.decisions,
    )


def describe_scope(pages: PageRange | None) -> str:
    if pages is None:
        return "whole document"
    return f"pages {pages.start}-{pages.end}"


def describe_call(quiz_id: UUID, question_id: UUID, **details) -> None:
    metadata = {"quiz_id": str(quiz_id), "question_id": str(question_id), **details}
    get_client().update_current_span(metadata=metadata)
