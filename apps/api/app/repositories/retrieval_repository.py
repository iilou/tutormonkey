import json
from uuid import UUID

from pydantic import TypeAdapter
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.schemas.reader_context import ReaderSource
from app.schemas.retrieval import EvidencePassage

location_adapter = TypeAdapter(ReaderSource)
ACTIVE_INDEXES = """
    from public.documents as doc
    join public.document_indexes as idx
      on idx.id = doc.active_index_id and idx.document_id = doc.id and idx.status = 'ready'
"""
OWNED_AVAILABLE = "doc.user_id = :owner and doc.upload_status = 'available'"


class RetrievalRepository:
    def __init__(self, session: Session, owner: UUID) -> None:
        self.session = session
        self.owner = owner

    def embedding_models(self) -> set[str | None]:
        return set(self.session.scalars(text(f"""
            select distinct idx.embedding_model {ACTIVE_INDEXES} where {OWNED_AVAILABLE}
        """), {"owner": self.owner}))

    def lexical(self, query: str, limit: int) -> list[EvidencePassage]:
        return self._search(f"""
            with query as (
                select to_tsquery('english', string_agg(quote_literal(term), ' | ')) as value
                from unnest(tsvector_to_array(to_tsvector('english', :query))) as terms(term)
            )
            select doc.id, idx.id, chunk.id, doc.title, chunk.source_location, chunk.content,
                   ts_rank_cd(to_tsvector('english', chunk.content), query.value) as score
            {ACTIVE_INDEXES}
            join public.document_chunks as chunk on chunk.index_id = idx.id
            cross join query
            where {OWNED_AVAILABLE} and to_tsvector('english', chunk.content) @@ query.value
            order by score desc, doc.id, chunk.chunk_index limit :limit
        """, {"query": query, "limit": limit})

    def dense(self, model: str, vector: list[float], limit: int) -> list[EvidencePassage]:
        return self._search(f"""
            with compatible as materialized (
                select doc.id as document_id, idx.id as index_id, chunk.id as chunk_id, doc.title,
                       chunk.source_location, chunk.content, chunk.embedding, chunk.chunk_index
                {ACTIVE_INDEXES}
                join public.document_chunks as chunk on chunk.index_id = idx.id
                where {OWNED_AVAILABLE} and idx.embedding_model = :model
                  and extensions.vector_dims(chunk.embedding) = :dimensions
            ), ranked as (
                select *, 1 - (embedding operator(extensions.<=>) cast(:vector as extensions.vector)) as score
                from compatible
            )
            select document_id, index_id, chunk_id, title, source_location, content, score
            from ranked where score > 0
            order by score desc, document_id, chunk_index limit :limit
        """, {"model": model, "vector": json.dumps(vector), "dimensions": len(vector), "limit": limit})

    def _search(self, query: str, params: dict) -> list[EvidencePassage]:
        rows = self.session.execute(text(query), {**params, "owner": self.owner})
        return [
            EvidencePassage(document, index, chunk, title, location_adapter.validate_python(location), content, score)
            for document, index, chunk, title, location, content, score in rows
        ]
