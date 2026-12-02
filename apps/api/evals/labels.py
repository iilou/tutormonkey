import json
import re
from pathlib import Path
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.models import Chunk, Document
from app.features.chat.schemas import LibraryPassage

WHITESPACE = re.compile(r"\s+")
QUOTE_PREVIEW_CHARACTERS = 60


def read_golden(path: Path) -> list[dict]:
    lines = path.read_text(encoding="utf-8").splitlines()
    return [json.loads(line) for line in lines if line.strip()]


def covered_evidence(passage: LibraryPassage, evidence: list[dict]) -> set[int]:
    covered = set()
    for index, item in enumerate(evidence):
        is_same_document = passage.title == item["document"]
        if is_same_document and quote_is_in(item["quote"], passage.text):
            covered.add(index)
    return covered


def find_unresolved_evidence(
    db: Session,
    user_id: UUID,
    rows: list[dict],
    embedding_model: str,
) -> list[str]:
    texts_by_title = load_chunk_texts(db, user_id, rows, embedding_model)

    unresolved = []
    for row in rows:
        for item in row["evidence"]:
            quote = normalize(item["quote"])
            texts = texts_by_title.get(item["document"], [])
            is_resolved = bool(quote) and any(quote in text for text in texts)
            if not is_resolved:
                preview = item["quote"][:QUOTE_PREVIEW_CHARACTERS]
                unresolved.append(f"{row['id']}  {item['document']} p.{item['page']}  {preview!r}")
    return unresolved


def load_chunk_texts(
    db: Session,
    user_id: UUID,
    rows: list[dict],
    embedding_model: str,
) -> dict[str, list[str]]:
    titles = {item["document"] for row in rows for item in row["evidence"]}
    query = (
        select(Document.title, Chunk.text)
        .join(Document, Document.id == Chunk.document_id)
        .where(
            Document.user_id == user_id,
            Document.title.in_(titles),
            Chunk.embedding_model == embedding_model,
        )
    )

    texts_by_title: dict[str, list[str]] = {}
    for title, text in db.execute(query):
        texts_by_title.setdefault(title, []).append(normalize(text))
    return texts_by_title


def quote_is_in(quote: str, text: str) -> bool:
    normalized_quote = normalize(quote)
    if not normalized_quote:
        return False
    return normalized_quote in normalize(text)


def normalize(text: str) -> str:
    return WHITESPACE.sub(" ", text).strip().lower()
