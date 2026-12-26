from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.models import Chunk
from app.core.search.passages import LibraryPassage
from app.core.search.retrieval import Strategy, retrieve
from app.features.quizzes.ai import QuizAi
from app.features.quizzes.passages import PageRange, list_spots

MAX_MATCHES = 15
MAX_CANDIDATES = 50
SEARCH_FAILED = "This document couldn't be searched right now. Try again."


def find_topic_chunks(
    db: Session,
    ai: QuizAi,
    user_id: UUID,
    document_id: UUID,
    pages: PageRange | None,
    topic: str,
) -> list[int]:
    strategy: Strategy = "hybrid_rerank"
    if not settings.library_search_enabled:
        strategy = "bm25"
    limit = MAX_MATCHES
    if pages is not None:
        limit = MAX_CANDIDATES
    passages, notice = retrieve(
        db,
        user_id,
        ai.retrieval,
        topic,
        strategy,
        limit=limit,
        document_ids=[document_id],
    )
    if not passages and notice:
        raise HTTPException(status_code=503, detail=SEARCH_FAILED)

    in_scope = [spot.chunk_index for spot in list_spots(db, document_id, pages)]
    matches = [index for index in find_chunk_indexes(db, passages) if index in in_scope]
    db.commit()
    if pages is not None and not matches:
        return in_scope[:MAX_MATCHES]
    return matches[:MAX_MATCHES]


def find_chunk_indexes(db: Session, passages: list[LibraryPassage]) -> list[int]:
    chunk_ids = [passage.chunk_id for passage in passages]
    query = select(Chunk.id, Chunk.chunk_index).where(Chunk.id.in_(chunk_ids))
    indexes = {chunk_id: index for chunk_id, index in db.execute(query)}
    return [indexes[chunk_id] for chunk_id in chunk_ids if chunk_id in indexes]
