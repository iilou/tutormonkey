from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.models import Chunk, Document
from app.features.chat.query_log import QueryTrace, traced
from app.features.chat.schemas import LibraryPassage

TEXT_SEARCH_CONFIG = "english"
STEMMED_QUERY_CONFIG = "simple"
LENGTH_NORMALIZATION = 1


@traced("keyword")
def keyword_search(
    trace: QueryTrace,
    db: Session,
    user_id: UUID,
    query: str,
    limit: int,
) -> list[LibraryPassage]:
    search_query = any_word_query(db, query)
    if search_query is None:
        return []

    rank = func.ts_rank_cd(Chunk.search_vector, search_query, LENGTH_NORMALIZATION).label("rank")
    statement = (
        select(Chunk, Document.title, rank)
        .join(Document, Document.id == Chunk.document_id)
        .where(Document.user_id == user_id, Chunk.search_vector.op("@@")(search_query))
        .order_by(rank.desc(), Chunk.id)
        .limit(limit)
    )

    passages = []
    for chunk, title, chunk_rank in db.execute(statement):
        passage = LibraryPassage(
            chunk_id=chunk.id,
            score=chunk_rank,
            document_id=chunk.document_id,
            title=title,
            location=chunk.location,
            text=chunk.text,
        )
        passages.append(passage)
    return passages


def any_word_query(db: Session, query: str):
    words = func.tsvector_to_array(func.to_tsvector(TEXT_SEARCH_CONFIG, query))
    lexemes = db.scalar(select(words))
    if not lexemes:
        return None
    quoted = [quote_lexeme(lexeme) for lexeme in lexemes]
    return func.to_tsquery(STEMMED_QUERY_CONFIG, " | ".join(quoted))


def quote_lexeme(lexeme: str) -> str:
    escaped = lexeme.replace("'", "''")
    return f"'{escaped}'"
