import json
import logging

from sqlalchemy import select

from app.core.ai.embeddings.base import EmbeddingError
from app.core.models import Chunk, Message
from tests.fakes import FakeChatProvider, FakeEmbedder, vector_pointing_at
from tests.test_chat import ask, parse_events


def add_chunk(session, document_id, position: int, text: str, chunk_index: int = 0) -> Chunk:
    chunk = Chunk(
        document_id=document_id,
        chunk_index=chunk_index,
        text=text,
        embedding=vector_pointing_at(position),
        embedding_model=FakeEmbedder.model_name,
        location={"kind": "text", "start": 0, "end": len(text)},
    )
    session.add(chunk)
    session.commit()
    return chunk


def evidence_texts(provider: FakeChatProvider) -> list[str]:
    prompt = json.loads(provider.requests[0].messages[-1].content)
    return [passage["text"] for passage in prompt["library_evidence"]]


def test_chunks_over_the_evidence_budget_are_left_out_of_the_prompt(client, conversation, fake_ai, session):
    document_id = conversation["document"]["id"]
    add_chunk(session, document_id, 3, "a" * 4_000, chunk_index=0)
    add_chunk(session, document_id, 4, "b" * 4_000, chunk_index=1)
    provider = fake_ai(FakeChatProvider(["OK"]), FakeEmbedder(query_position=3))

    ask(client, conversation)

    assert evidence_texts(provider) == ["a" * 4_000]


def test_search_failure_sends_a_notice_and_logs_a_warning(client, conversation, fake_ai, caplog):
    class BrokenEmbedder(FakeEmbedder):
        def embed_query(self, text):
            raise EmbeddingError("down")

    fake_ai(FakeChatProvider(["OK"]), BrokenEmbedder())

    with caplog.at_level(logging.WARNING):
        response = ask(client, conversation)

    notices = [data["detail"] for event, data in parse_events(response.text) if event == "notice"]
    assert notices == ["Library search is unavailable right now. Answering from the reader context only."]
    assert "Query embedding failed: down" in caplog.text


def test_prompt_never_contains_another_users_chunks(
    client, conversation, fake_ai, session, create_user, upload_document
):
    add_chunk(session, conversation["document"]["id"], 3, "Mine.")
    _, other_headers = create_user()
    other_document = upload_document(other_headers, content=b"Theirs.")
    add_chunk(session, other_document["id"], 3, "Theirs.")
    provider = fake_ai(FakeChatProvider(["OK"]), FakeEmbedder(query_position=3))

    ask(client, conversation)

    assert evidence_texts(provider) == ["Mine."]


def test_reply_saves_the_prompt_version(client, conversation, fake_ai, session):
    fake_ai(FakeChatProvider(["OK"]))

    ask(client, conversation)

    reply = session.scalar(select(Message).where(Message.role == "assistant"))
    assert reply.prompt_version == "chat-v2"
