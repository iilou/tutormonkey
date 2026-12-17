import re
from dataclasses import dataclass
from difflib import SequenceMatcher
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.models import Chunk, Document

OVERLAP_SHARE = 0.5
QUOTE_PREVIEW_CHARACTERS = 60
WHITESPACE = re.compile(r"\s+")


class LabelError(Exception):
    pass


@dataclass(frozen=True)
class LabeledChunk:
    id: UUID
    page: int | None
    text: str


def resolve_grades(
    db: Session,
    user_id: UUID,
    rows: list[dict],
    embedding_model: str,
) -> dict[str, dict[UUID, int]]:
    documents = {span["document"] for row in rows for span in row["spans"]}
    chunks_by_document = load_chunks(db, user_id, documents, embedding_model)

    grades_by_question = {}
    unresolved = []
    for row in rows:
        grades: dict[UUID, int] = {}
        for span in row["spans"]:
            holding = chunks_holding(chunks_by_document.get(span["document"], []), span)
            if not holding:
                unresolved.append(describe_span(row["id"], span))
            for chunk in holding:
                grades[chunk.id] = max(grades.get(chunk.id, 0), span["grade"])
        grades_by_question[row["id"]] = grades

    if unresolved:
        listing = "\n".join(unresolved)
        raise LabelError(f"These spans aren't held by any chunk in the eval user's library:\n{listing}")
    return grades_by_question


def load_chunks(
    db: Session,
    user_id: UUID,
    documents: set[str],
    embedding_model: str,
) -> dict[str, list[LabeledChunk]]:
    query = (
        select(Document.title, Chunk.id, Chunk.location, Chunk.text)
        .join(Document, Document.id == Chunk.document_id)
        .where(
            Document.user_id == user_id,
            Document.title.in_(documents),
            Chunk.embedding_model == embedding_model,
        )
    )

    chunks_by_document: dict[str, list[LabeledChunk]] = {}
    for title, chunk_id, location, text in db.execute(query):
        chunk = LabeledChunk(id=chunk_id, page=location.get("page"), text=normalize(text))
        chunks_by_document.setdefault(title, []).append(chunk)
    return chunks_by_document


def chunks_holding(chunks: list[LabeledChunk], span: dict) -> list[LabeledChunk]:
    same_page = [chunk for chunk in chunks if chunk.page == span["page"]]
    return [chunk for chunk in same_page if holds_span(chunk.text, span["text"])]


def holds_span(chunk_text: str, span_text: str) -> bool:
    matcher = SequenceMatcher(None, span_text, chunk_text, autojunk=False)
    shared = matcher.find_longest_match(0, len(span_text), 0, len(chunk_text))
    return shared.size >= OVERLAP_SHARE * len(span_text)


def describe_span(question_id: str, span: dict) -> str:
    preview = span["quote"][:QUOTE_PREVIEW_CHARACTERS]
    return f"{question_id}  {span['document']} p.{span['page']}  {preview!r}"


def normalize(text: str) -> str:
    return WHITESPACE.sub(" ", text).strip().lower()
