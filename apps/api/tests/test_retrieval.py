import logging
from decimal import Decimal
from uuid import UUID, uuid4

import pytest
from sqlalchemy import select, text

from app.core.ai.embeddings.base import EmbeddingError
from app.core.models import AiUsage, Chunk
from app.features.chat import retrieval
from app.features.chat.keyword_search import keyword_search
from app.features.chat.retrieval import (
    DENSE_CANDIDATES,
    FINAL_LIMIT,
    KEYWORD_CANDIDATES,
    RetrievalModels,
    fuse,
    retrieve,
)
from app.features.chat.schemas import LibraryPassage
from tests.fakes import FakeEmbedder, FakeReranker, vector_pointing_at


class BrokenEmbedder(FakeEmbedder):
    def embed_query(self, text):
        raise EmbeddingError("down")


@pytest.fixture
def library(session, create_user, upload_document, monkeypatch):
    user_id, headers = create_user()
    document = upload_document(headers, content=b"Botany notes.")
    chunk_index = 0

    def add(text: str, position: int, owner_document: dict | None = None) -> Chunk:
        nonlocal chunk_index
        chunk = Chunk(
            document_id=(owner_document or document)["id"],
            chunk_index=chunk_index,
            text=text,
            embedding=vector_pointing_at(position),
            embedding_model=FakeEmbedder.model_name,
            location={"kind": "text", "start": 0, "end": len(text)},
        )
        chunk_index += 1
        session.add(chunk)
        session.commit()
        return chunk

    def use(embedder: FakeEmbedder | None = None, reranker: FakeReranker | None = None) -> None:
        library["models"] = RetrievalModels(
            embedder=embedder or FakeEmbedder(query_position=3),
            reranker=reranker or FakeReranker(),
        )

    library = {
        "user_id": user_id,
        "headers": headers,
        "document": document,
        "add": add,
        "use": use,
        "upload": upload_document,
        "create_user": create_user,
    }
    use()
    return library


def run(session, library, query: str, strategy: str, limit: int = 6) -> tuple[list[str], str | None]:
    passages, notice = retrieve(session, library["user_id"], library["models"], query, strategy, limit)
    return [passage.text for passage in passages], notice


def make_passage(name: str) -> LibraryPassage:
    return LibraryPassage(chunk_id=uuid4(), score=0, document_id=uuid4(), display_name=name, location={}, text=name)


def test_bm25_finds_exact_rare_words_that_dense_misses(session, library):
    library["add"]("Orchids have zygomorphic flowers.", position=5)
    library["add"]("The mitochondria is the powerhouse of the cell.", position=3)

    keyword_texts, _ = run(session, library, "zygomorphic", "bm25")
    dense_texts, _ = run(session, library, "zygomorphic", "dense", limit=1)

    assert keyword_texts == ["Orchids have zygomorphic flowers."]
    assert dense_texts == ["The mitochondria is the powerhouse of the cell."]


def test_dense_breaks_distance_ties_by_chunk_id(session, library):
    chunks = [library["add"](f"Equally close chunk {number}.", position=3) for number in range(4)]

    passages, _ = retrieve(session, library["user_id"], library["models"], "anything", "dense", limit=4)

    expected_ids = sorted(chunk.id for chunk in chunks)
    assert [passage.chunk_id for passage in passages] == expected_ids


def test_bm25_matches_word_stems_and_any_word(session, library):
    library["add"]("She was running every morning.", position=5)
    library["add"]("Nothing relevant here.", position=6)

    texts, _ = run(session, library, "how often do they run outside?", "bm25")

    assert texts == ["She was running every morning."]


def test_bm25_with_only_stopwords_returns_nothing(session, library):
    library["add"]("The cell.", position=3)

    texts, _ = run(session, library, "what is this about?", "bm25")

    assert texts == []


def test_bm25_handles_quotes_and_symbols(session, library):
    library["add"]("O'Brien wrote about cells.", position=3)

    texts, _ = run(session, library, "O'Brien's & (cells) | !notes", "bm25")

    assert texts == ["O'Brien wrote about cells."]


def test_bm25_ranks_a_rare_word_above_a_common_repeated_word(session, library):
    for position in range(4):
        library["add"]("Flowers flowers flowers flowers bloom.", position=position)
    library["add"]("Orchids have zygomorphic petals.", position=5)

    texts, _ = run(session, library, "zygomorphic flowers", "bm25")

    assert texts[0] == "Orchids have zygomorphic petals."
    assert len(texts) == 5


def test_bm25_word_rarity_only_counts_the_users_own_chunks(session, library):
    library["add"]("Orchids have zygomorphic petals.", position=3)
    library["add"]("Roses have red petals.", position=4)
    before = keyword_scores(session, library, "zygomorphic petals")

    _, other_headers = library["create_user"]()
    other_document = library["upload"](other_headers, content=b"Theirs.")
    for position in range(5):
        library["add"]("Zygomorphic zygomorphic petals.", position=position, owner_document=other_document)
    after = keyword_scores(session, library, "zygomorphic petals")

    assert after == before
    assert [text for text, _ in after] == ["Orchids have zygomorphic petals.", "Roses have red petals."]


def keyword_scores(session, library, query: str, document_ids=None) -> list[tuple[str, float]]:
    passages = keyword_search(session, library["user_id"], query, 10, document_ids)
    return [(passage.text, passage.score) for passage in passages]


@pytest.mark.parametrize("strategy", ["bm25", "dense", "hybrid", "dense_rerank", "hybrid_rerank"])
def test_document_ids_limit_every_strategy_to_those_documents(session, library, strategy):
    library["add"]("Botany mentions zygomorphic orchids.", position=3)
    other_document = library["upload"](library["headers"], content=b"Garden notes.")
    library["add"]("Garden notes mention zygomorphic orchids too.", position=3, owner_document=other_document)
    scope = [UUID(other_document["id"])]

    passages, _ = retrieve(
        session,
        library["user_id"],
        library["models"],
        "zygomorphic",
        strategy,
        6,
        document_ids=scope,
    )

    assert [passage.text for passage in passages] == ["Garden notes mention zygomorphic orchids too."]


@pytest.mark.parametrize("strategy", ["bm25", "dense", "hybrid", "dense_rerank", "hybrid_rerank"])
def test_another_users_document_ids_find_nothing(session, library, strategy):
    _, other_headers = library["create_user"]()
    other_document = library["upload"](other_headers, content=b"Theirs.")
    library["add"]("Theirs mentions zygomorphic orchids.", position=3, owner_document=other_document)
    scope = [UUID(other_document["id"])]

    passages, _ = retrieve(
        session,
        library["user_id"],
        library["models"],
        "zygomorphic",
        strategy,
        6,
        document_ids=scope,
    )

    assert passages == []


def test_bm25_word_rarity_only_counts_chunks_in_scope(session, library):
    library["add"]("Orchids have zygomorphic petals.", position=3)
    library["add"]("Roses have red petals.", position=4)
    scope = [UUID(library["document"]["id"])]
    before = keyword_scores(session, library, "zygomorphic petals", scope)

    other_document = library["upload"](library["headers"], content=b"Other notes.")
    for position in range(5):
        library["add"]("Zygomorphic zygomorphic petals.", position=position, owner_document=other_document)
    after = keyword_scores(session, library, "zygomorphic petals", scope)

    assert after == before


def test_hybrid_contains_keyword_only_and_dense_only_hits(session, library):
    library["add"]("Orchids have zygomorphic flowers.", position=5)
    library["add"]("The mitochondria is the powerhouse of the cell.", position=3)

    texts, _ = run(session, library, "zygomorphic", "hybrid", limit=2)

    assert texts == ["Orchids have zygomorphic flowers.", "The mitochondria is the powerhouse of the cell."]


def test_fuse_orders_by_reciprocal_rank():
    first, second, third = make_passage("first"), make_passage("second"), make_passage("third")

    fused = fuse([[first, second], [third, second]], limit=3)

    assert [passage.text for passage in fused] == ["second", "first", "third"]
    assert fused[0].score == pytest.approx(1 / 62 + 1 / 62)


def test_hybrid_rerank_follows_the_reranker(session, library):
    library["add"]("Orchids have zygomorphic flowers.", position=5)
    library["add"]("The mitochondria is the powerhouse of the cell.", position=3)
    reranker = FakeReranker(reverse=True)
    library["use"](reranker=reranker)

    texts, _ = run(session, library, "zygomorphic", "hybrid_rerank", limit=1)

    assert texts == ["The mitochondria is the powerhouse of the cell."]
    assert reranker.calls[0][0] == "zygomorphic"
    assert len(reranker.calls[0][1]) == 2


def test_hybrid_rerank_reranks_the_candidates_from_each_retriever_and_returns_the_final_limit(session, library):
    for number in range(max(KEYWORD_CANDIDATES, DENSE_CANDIDATES) + 5):
        library["add"](f"Zygomorphic orchid note {number}.", position=5)
        library["add"](f"Cell biology note {number}.", position=3)
    reranker = FakeReranker()
    library["use"](reranker=reranker)

    passages, notice = retrieve(session, library["user_id"], library["models"], "zygomorphic", "hybrid_rerank")

    reranked_texts = reranker.calls[0][1]
    keyword_hits = [text for text in reranked_texts if text.startswith("Zygomorphic")]
    dense_hits = [text for text in reranked_texts if text.startswith("Cell")]
    assert len(keyword_hits) == KEYWORD_CANDIDATES
    assert len(dense_hits) == DENSE_CANDIDATES
    assert len(passages) == FINAL_LIMIT
    assert notice is None


def test_dense_rerank_reranks_dense_candidates(session, library):
    library["add"]("Orchids have zygomorphic flowers.", position=5)
    library["add"]("The mitochondria is the powerhouse of the cell.", position=3)
    reranker = FakeReranker(reverse=True)
    library["use"](reranker=reranker)

    texts, _ = run(session, library, "zygomorphic", "dense_rerank", limit=1)

    assert texts == ["Orchids have zygomorphic flowers."]
    assert reranker.calls[0][1] == [
        "The mitochondria is the powerhouse of the cell.",
        "Orchids have zygomorphic flowers.",
    ]


def test_rerank_usage_is_recorded(session, library):
    library["add"]("The cell.", position=3)

    run(session, library, "cell", "hybrid_rerank")

    usage = session.scalar(select(AiUsage).where(AiUsage.kind == "rerank"))
    assert usage.model == "fake-reranker"
    assert usage.input_tokens == 7


def test_rerank_failure_falls_back_to_hybrid_order(session, library, caplog):
    library["add"]("Orchids have zygomorphic flowers.", position=5)
    library["add"]("The mitochondria is the powerhouse of the cell.", position=3)
    library["use"](reranker=FakeReranker(fail=True))

    with caplog.at_level(logging.WARNING):
        texts, notice = run(session, library, "zygomorphic", "hybrid_rerank")

    assert texts == ["Orchids have zygomorphic flowers.", "The mitochondria is the powerhouse of the cell."]
    assert "Reranking failed: Reranker is down." in caplog.text
    assert notice is None


def test_paid_reranker_over_the_daily_cap_is_skipped(session, library, test_settings, monkeypatch, caplog):
    library["add"]("The cell.", position=3)
    reranker = FakeReranker(usd_per_million_tokens=Decimal("0.02"))
    library["use"](reranker=reranker)
    monkeypatch.setattr(test_settings, "global_daily_limit_usd", Decimal(0))

    with caplog.at_level(logging.WARNING):
        texts, _ = run(session, library, "cell", "hybrid_rerank")

    assert texts == ["The cell."]
    assert reranker.calls == []
    assert "Reranking is paused" in caplog.text


def test_hybrid_keeps_keyword_results_when_dense_fails(session, library, caplog):
    library["add"]("Orchids have zygomorphic flowers.", position=5)
    library["use"](embedder=BrokenEmbedder())

    with caplog.at_level(logging.WARNING):
        texts, notice = run(session, library, "zygomorphic", "hybrid")

    assert texts == ["Orchids have zygomorphic flowers."]
    assert notice is None
    assert "Hybrid search continued without one retriever" in caplog.text


def test_hybrid_returns_the_notice_when_nothing_is_found_and_dense_fails(session, library):
    library["use"](embedder=BrokenEmbedder())

    texts, notice = run(session, library, "zygomorphic", "hybrid")

    assert texts == []
    assert notice == "Library search is unavailable right now. Answering from the reader context only."


@pytest.mark.parametrize("strategy", ["bm25", "dense", "hybrid", "dense_rerank", "hybrid_rerank"])
def test_no_strategy_returns_another_users_chunks(session, library, strategy):
    library["add"]("Mine mentions zygomorphic orchids.", position=3)
    _, other_headers = library["create_user"]()
    other_document = library["upload"](other_headers, content=b"Theirs.")
    library["add"]("Theirs mentions zygomorphic orchids too.", position=3, owner_document=other_document)

    texts, _ = run(session, library, "zygomorphic", strategy)

    assert texts == ["Mine mentions zygomorphic orchids."]


def test_hybrid_keeps_dense_results_when_keyword_search_breaks(session, library, monkeypatch, caplog):
    library["add"]("The mitochondria is the powerhouse of the cell.", position=3)

    def broken_keyword_search(db, user_id, query, limit, document_ids):
        db.execute(text("select missing_column from chunks"))

    monkeypatch.setattr(retrieval, "keyword_search", broken_keyword_search)

    with caplog.at_level(logging.WARNING):
        texts, notice = run(session, library, "cell", "hybrid_rerank")

    assert texts == ["The mitochondria is the powerhouse of the cell."]
    assert notice is None
    assert "keyword search failed:" in caplog.text
