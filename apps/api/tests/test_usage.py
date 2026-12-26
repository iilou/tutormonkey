import pytest
from sqlalchemy import select, text

from app.core.models import AiUsage, Chunk
from app.core.search import dense_search
from app.features.chat import reply_events
from tests.fakes import FakeChatProvider, FakeEmbedder, understands, vector_pointing_at
from tests.test_chat import ask


def add_chunk(session, conversation) -> None:
    chunk = Chunk(
        document_id=conversation["document"]["id"],
        chunk_index=0,
        text="The mitochondria is the powerhouse of the cell.",
        embedding=vector_pointing_at(3),
        embedding_model=FakeEmbedder.model_name,
        location={"kind": "pdf", "page": 1},
    )
    session.add(chunk)
    session.commit()


def usage_kinds(session, conversation) -> list[str]:
    query = select(AiUsage.kind).where(AiUsage.user_id == conversation["user_id"])
    return sorted(session.scalars(query).all())


def test_every_model_call_is_saved_when_the_chat_model_fails(client, conversation, fake_ai, session):
    add_chunk(session, conversation)
    fake_ai(FakeChatProvider(["Half"], fail_with="The model is busy."), FakeEmbedder(query_position=3))

    ask(client, conversation)

    assert usage_kinds(session, conversation) == ["chat", "chat", "embedding", "rerank"]


def test_usage_survives_a_vector_search_error(client, conversation, fake_ai, session, monkeypatch):
    add_chunk(session, conversation)
    fake_ai(FakeChatProvider(["OK"]), FakeEmbedder(query_position=3), understands("mitochondria"))

    def broken_vector_search(db, user_id, query_vector, embedding_model, limit, document_ids):
        db.execute(text("select missing_column from chunks"))

    monkeypatch.setattr(dense_search, "find_closest_chunks", broken_vector_search)

    ask(client, conversation)

    assert usage_kinds(session, conversation) == ["chat", "chat", "embedding", "rerank"]


def test_usage_is_saved_when_the_reply_breaks_before_the_model(client, conversation, fake_ai, session, monkeypatch):
    add_chunk(session, conversation)
    fake_ai(FakeChatProvider(["OK"]), FakeEmbedder(query_position=3))

    def broken_prompt(*arguments, **options):
        raise RuntimeError("The prompt couldn't be built.")

    monkeypatch.setattr(reply_events, "build_prompt", broken_prompt)

    with pytest.raises(RuntimeError, match="The prompt couldn't be built."):
        ask(client, conversation)

    assert usage_kinds(session, conversation) == ["chat", "embedding", "rerank"]
