from datetime import timedelta
from uuid import UUID, uuid4

import pytest
from sqlalchemy import func, select, update

from app.core import storage
from app.core.models import AiUsage, Chunk, Document
from app.features.indexing.chunking import CHUNK_SIZE, IndexingError, chunk_file, chunk_text_file
from app.features.indexing.claims import (
    claim_document,
    claim_next_document,
    mark_failed,
    mark_failed_if_stale,
    requeue_document,
    requeue_interrupted_documents,
    seconds_until_stale,
)
from app.features.indexing.service import index_document
from tests.decks import make_deck
from tests.fakes import FakeEmbedder


def test_short_text_is_one_chunk():
    chunks = chunk_text_file("  Hello world.  ")

    assert len(chunks) == 1
    assert chunks[0].text == "Hello world."
    assert chunks[0].location == {"kind": "text", "start": 2, "end": 14}


def test_long_text_is_split_into_overlapping_chunks():
    text = " ".join(f"word{index}" for index in range(1000))

    chunks = chunk_text_file(text)

    assert len(chunks) > 1
    assert all(len(chunk.text) <= CHUNK_SIZE for chunk in chunks)
    for chunk in chunks:
        location = chunk.location
        assert text[location["start"] : location["end"]] == chunk.text


def test_text_offsets_use_javascript_positions():
    text = "😀 " * 700 + "end"

    chunks = chunk_text_file(text)
    last = chunks[-1]

    javascript_string = text.encode("utf-16-le")
    start = last.location["start"] * 2
    end = last.location["end"] * 2
    assert javascript_string[start:end].decode("utf-16-le") == last.text


def test_empty_file_cannot_be_indexed():
    with pytest.raises(IndexingError):
        chunk_file(b"   \n  ", "text")


def add_document(
    session,
    user_id: UUID,
    storage_key: str,
    size: int,
    index_status: str = "queued",
    attempts: int = 0,
    updated_minutes_ago: int | None = None,
) -> Document:
    document = Document(
        user_id=user_id,
        title="notes.txt",
        display_name="notes.txt",
        file_type="text",
        file_size=size,
        storage_key=storage_key,
        upload_status="available",
        index_status=index_status,
        index_attempts=attempts,
    )
    session.add(document)
    session.commit()
    if updated_minutes_ago is not None:
        moved_to = func.now() - timedelta(minutes=updated_minutes_ago)
        session.execute(update(Document).where(Document.id == document.id).values(index_updated_at=moved_to))
        session.commit()
    return document


def test_index_document_saves_chunks(session, create_user, fake_storage):
    user_id, _ = create_user()
    fake_storage["key"] = b"Some text to index."
    add_document(session, user_id, "key", size=19)

    document = claim_next_document(session)
    index_document(session, document, FakeEmbedder())

    assert document.index_status == "ready"
    chunk_count = session.scalar(select(func.count()).select_from(Chunk).where(Chunk.document_id == document.id))
    assert chunk_count == 1
    usage = session.scalar(select(AiUsage).where(AiUsage.user_id == user_id))
    assert usage.kind == "embedding"


def test_chunks_are_embedded_in_large_batches(session, create_user, fake_storage):
    class CountingEmbedder(FakeEmbedder):
        def __init__(self) -> None:
            super().__init__()
            self.batch_sizes: list[int] = []

        def embed_documents(self, texts):
            self.batch_sizes.append(len(texts))
            return super().embed_documents(texts)

    user_id, _ = create_user()
    text = " ".join(f"word{index}" for index in range(30000)).encode()
    fake_storage["key"] = text
    document = add_document(session, user_id, "key", size=len(text))
    embedder = CountingEmbedder()

    index_document(session, document, embedder)

    assert len(embedder.batch_sizes) > 1
    assert all(size == 128 for size in embedder.batch_sizes[:-1])
    assert embedder.batch_sizes[-1] <= 128


def test_reindexing_replaces_old_chunks(session, create_user, fake_storage):
    user_id, _ = create_user()
    fake_storage["key"] = b"Some text to index."
    document = add_document(session, user_id, "key", size=19)

    index_document(session, document, FakeEmbedder())
    index_document(session, document, FakeEmbedder())

    chunk_count = session.scalar(select(func.count()).select_from(Chunk).where(Chunk.document_id == document.id))
    assert chunk_count == 1


def test_claim_takes_only_queued_documents(session, create_user):
    user_id, _ = create_user()
    add_document(session, user_id, "ready-key", size=1, index_status="ready")

    assert claim_next_document(session) is None


def test_claim_takes_a_queued_document_and_counts_the_attempt(session, create_user):
    user_id, _ = create_user()
    document = add_document(session, user_id, "key", size=1)

    claimed = claim_document(session, document.id)

    assert claimed.index_status == "processing"
    assert claimed.index_attempts == 1


def test_claim_takes_a_stale_processing_document(session, create_user):
    user_id, _ = create_user()
    document = add_document(session, user_id, "key", size=1, index_status="processing", updated_minutes_ago=6)

    assert claim_document(session, document.id) is not None


def test_claim_does_not_count_a_busy_document(session, create_user):
    user_id, _ = create_user()
    document = add_document(
        session,
        user_id,
        "key",
        size=1,
        index_status="processing",
        attempts=1,
        updated_minutes_ago=1,
    )

    assert claim_document(session, document.id) is None
    session.refresh(document)
    assert document.index_attempts == 1
    assert 230 <= seconds_until_stale(session, document.id) <= 240


@pytest.mark.parametrize("status", ["ready", "failed"])
def test_claim_skips_finished_documents(session, create_user, status):
    user_id, _ = create_user()
    document = add_document(session, user_id, "key", size=1, index_status=status)

    assert claim_document(session, document.id) is None
    assert seconds_until_stale(session, document.id) is None


def test_claim_of_a_missing_document_returns_none(session):
    assert claim_document(session, uuid4()) is None
    assert seconds_until_stale(session, uuid4()) is None


def test_requeue_puts_a_processing_document_back(session, create_user):
    user_id, _ = create_user()
    document = add_document(session, user_id, "key", size=1, index_status="processing")

    requeue_document(session, document.id)

    session.refresh(document)
    assert document.index_status == "queued"


def test_mark_failed_if_stale_leaves_fresh_documents_alone(session, create_user):
    user_id, _ = create_user()
    fresh = add_document(session, user_id, "fresh", size=1, index_status="processing", updated_minutes_ago=1)
    stale = add_document(session, user_id, "stale", size=1, index_status="queued", updated_minutes_ago=6)

    mark_failed_if_stale(session, fresh.id, "Gave up.")
    mark_failed_if_stale(session, stale.id, "Gave up.")

    session.refresh(fresh)
    session.refresh(stale)
    assert fresh.index_status == "processing"
    assert stale.index_status == "failed"
    assert stale.index_error == "Gave up."


def test_missing_file_is_an_indexing_error(session, create_user, fake_storage):
    user_id, _ = create_user()
    document = add_document(session, user_id, "missing-key", size=1)

    with pytest.raises(IndexingError, match="The stored file is missing. Upload the file again."):
        index_document(session, document, FakeEmbedder())


def test_other_storage_errors_are_not_indexing_errors(session, create_user, monkeypatch):
    def broken_read(key: str, max_bytes: int) -> bytes:
        raise storage.StorageError()

    monkeypatch.setattr(storage, "read_file", broken_read)
    user_id, _ = create_user()
    document = add_document(session, user_id, "key", size=1)

    with pytest.raises(storage.StorageError):
        index_document(session, document, FakeEmbedder())


def test_mark_failed_keeps_the_error_message(session, create_user):
    user_id, _ = create_user()
    document = add_document(session, user_id, "key", size=1, index_status="processing")

    mark_failed(session, document.id, "Something went wrong.")

    session.refresh(document)
    assert document.index_status == "failed"
    assert document.index_error == "Something went wrong."


def test_interrupted_documents_are_queued_again(session, create_user):
    user_id, _ = create_user()
    document = add_document(session, user_id, "key", size=1, index_status="processing")

    requeue_interrupted_documents(session)

    session.refresh(document)
    assert document.index_status == "queued"


def test_slide_chunks_point_at_their_slide():
    deck = make_deck([("One", None), ("Two", "Explain two")])

    chunks = chunk_file(deck, "slides")

    assert [chunk.location for chunk in chunks] == [{"kind": "slide", "slide": 1}, {"kind": "slide", "slide": 2}]
    assert chunks[1].text == "Two\n\nNotes:\nExplain two"


def test_slides_without_text_are_skipped():
    deck = make_deck([("A", None), ("", None), ("C", None)])

    chunks = chunk_file(deck, "slides")

    assert [chunk.location["slide"] for chunk in chunks] == [1, 3]


def test_hidden_slides_are_indexed():
    deck = make_deck([("Shown", None), ("Hidden", None)], hidden=frozenset({2}))

    chunks = chunk_file(deck, "slides")

    assert [chunk.text for chunk in chunks] == ["Shown", "Hidden"]


def test_deck_without_text_indexes_to_ready(session, create_user, fake_storage):
    class FailingEmbedder(FakeEmbedder):
        def embed_documents(self, texts):
            raise AssertionError("nothing should be embedded")

    user_id, _ = create_user()
    deck = make_deck([("", None)])
    fake_storage["key"] = deck
    document = add_document(session, user_id, "key", size=len(deck))
    document.file_type = "slides"
    session.commit()

    index_document(session, document, FailingEmbedder())

    assert document.index_status == "ready"
    chunk_count = session.scalar(select(func.count()).select_from(Chunk).where(Chunk.document_id == document.id))
    assert chunk_count == 0
