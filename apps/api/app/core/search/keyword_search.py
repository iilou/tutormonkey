from uuid import UUID

from langfuse import get_client, observe
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.core.search.dense_search import describe_results
from app.core.search.passages import LibraryPassage

TEXT_SEARCH_CONFIG = "english"
TERM_SATURATION = 1.2
LENGTH_NORMALIZATION = 0.75

BM25_TEMPLATE = """
    with user_chunks as (
        select chunks.id, chunks.search_vector
        from chunks
        join documents on documents.id = chunks.document_id
        where documents.user_id = :user_id {scope_filter}
    ),
    corpus as (
        select count(*) as chunk_count, avg(length(search_vector)) as average_length
        from user_chunks
    ),
    terms as (
        select
            query_terms.lexeme,
            ln(1 + (corpus.chunk_count - count(user_chunks.id) + 0.5) / (count(user_chunks.id) + 0.5)) as idf
        from unnest(cast(:lexemes as text[]), cast(:term_queries as text[])) as query_terms(lexeme, term_query)
        cross join corpus
        left join user_chunks on user_chunks.search_vector @@ to_tsquery('simple', query_terms.term_query)
        group by query_terms.lexeme, corpus.chunk_count
    ),
    matches as (
        select
            user_chunks.id,
            terms.idf,
            cardinality(entry.positions) as term_frequency,
            length(user_chunks.search_vector) as chunk_length
        from user_chunks
        cross join lateral unnest(user_chunks.search_vector) as entry
        join terms on terms.lexeme = entry.lexeme
        where user_chunks.search_vector @@ to_tsquery('simple', :any_term_query)
    ),
    scores as (
        select
            matches.id,
            sum(
                matches.idf * matches.term_frequency * (:k1 + 1)
                / (matches.term_frequency + :k1 * (1 - :b + :b * matches.chunk_length / corpus.average_length))
            ) as score
        from matches
        cross join corpus
        group by matches.id
    )
    select chunks.id, chunks.document_id, chunks.location, chunks.text, documents.display_name, scores.score
    from scores
    join chunks on chunks.id = scores.id
    join documents on documents.id = chunks.document_id
    order by scores.score desc, chunks.id
    limit :limit
"""
SCOPE_FILTER = "and documents.id = any(cast(:document_ids as uuid[]))"
BM25_QUERY = text(BM25_TEMPLATE.format(scope_filter=""))
SCOPED_BM25_QUERY = text(BM25_TEMPLATE.format(scope_filter=SCOPE_FILTER))


@observe(name="keyword-search", as_type="retriever", capture_input=False, capture_output=False)
def keyword_search(
    db: Session,
    user_id: UUID,
    query: str,
    limit: int,
    document_ids: list[UUID] | None = None,
) -> list[LibraryPassage]:
    langfuse = get_client()
    langfuse.update_current_span(input={"query": query, "limit": limit})

    lexemes = query_lexemes(db, query)
    if not lexemes:
        langfuse.update_current_span(output={"results": []})
        return []

    term_queries = [quote_lexeme(lexeme) for lexeme in lexemes]
    parameters = {
        "user_id": user_id,
        "lexemes": lexemes,
        "term_queries": term_queries,
        "any_term_query": " | ".join(term_queries),
        "k1": TERM_SATURATION,
        "b": LENGTH_NORMALIZATION,
        "limit": limit,
    }
    search_query = BM25_QUERY
    if document_ids is not None:
        search_query = SCOPED_BM25_QUERY
        parameters["document_ids"] = document_ids

    passages = []
    for row in db.execute(search_query, parameters):
        passage = LibraryPassage(
            chunk_id=row.id,
            score=row.score,
            document_id=row.document_id,
            display_name=row.display_name,
            location=row.location,
            text=row.text,
        )
        passages.append(passage)

    langfuse.update_current_span(output={"results": describe_results(passages)})
    return passages


def query_lexemes(db: Session, query: str) -> list[str]:
    words = func.tsvector_to_array(func.to_tsvector(TEXT_SEARCH_CONFIG, query))
    return db.scalar(select(words)) or []


def quote_lexeme(lexeme: str) -> str:
    escaped = lexeme.replace("'", "''")
    return f"'{escaped}'"
