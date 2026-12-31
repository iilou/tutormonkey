import json

import pytest

from app.core.models import Chunk
from app.features.chat.prompt import NOT_SEARCHED_INSTRUCTIONS, SEARCHED_INSTRUCTIONS
from tests.fakes import FakeChatProvider, FakeEmbedder, vector_pointing_at
from tests.test_chat import ask, parse_events

DOCUMENT_NOTICE = "This document isn't indexed yet. Answering from the reader context only."
COURSE_NOTICE = "This course has no indexed documents yet. Answering from the reader context only."


@pytest.fixture
def add_chunk(session):
    def add(document: dict, text: str) -> None:
        chunk = Chunk(
            document_id=document["id"],
            chunk_index=0,
            text=text,
            embedding=vector_pointing_at(3),
            embedding_model=FakeEmbedder.model_name,
            location={"kind": "pdf", "page": 1},
        )
        session.add(chunk)
        session.commit()

    return add


@pytest.fixture
def two_documents(conversation, upload_document, add_chunk):
    other_document = upload_document(conversation["headers"])
    add_chunk(conversation["document"], "Open document: mitochondria make energy.")
    add_chunk(other_document, "Other document: mitochondria in plants.")
    return other_document


def evidence_texts(provider: FakeChatProvider) -> list[str]:
    prompt = json.loads(provider.requests[0].messages[-1].content)
    return [item["text"] for item in prompt["library_evidence"]]


def reply_scope(client, conversation) -> str | None:
    messages = client.get(f"/conversations/{conversation['id']}/messages", headers=conversation["headers"]).json()
    return messages[-1]["scope"]


def test_global_scope_searches_the_whole_library(client, conversation, two_documents, fake_ai):
    provider = fake_ai(FakeChatProvider(["OK"]), FakeEmbedder(query_position=3))

    ask(client, conversation, scope="global")

    assert sorted(evidence_texts(provider)) == [
        "Open document: mitochondria make energy.",
        "Other document: mitochondria in plants.",
    ]


def test_scope_defaults_to_global(client, conversation, two_documents, fake_ai):
    provider = fake_ai(FakeChatProvider(["OK"]), FakeEmbedder(query_position=3))

    ask(client, conversation)

    assert len(evidence_texts(provider)) == 2
    assert reply_scope(client, conversation) == "global"


def test_document_scope_only_searches_the_open_document(client, conversation, two_documents, fake_ai):
    provider = fake_ai(FakeChatProvider(["OK"]), FakeEmbedder(query_position=3))

    ask(client, conversation, scope="document")

    assert evidence_texts(provider) == ["Open document: mitochondria make energy."]
    assert reply_scope(client, conversation) == "document"


def test_course_scope_searches_every_document_in_the_open_documents_course(
    client, conversation, two_documents, upload_document, add_chunk, fake_ai
):
    provider = fake_ai(FakeChatProvider(["OK"]), FakeEmbedder(query_position=3))
    neighbour = upload_document(conversation["headers"], course_id=conversation["document"]["course_id"])
    add_chunk(neighbour, "Same course: mitochondria have two membranes.")

    ask(client, conversation, scope="course")

    assert sorted(evidence_texts(provider)) == [
        "Open document: mitochondria make energy.",
        "Same course: mitochondria have two membranes.",
    ]
    assert reply_scope(client, conversation) == "course"


def test_none_scope_skips_the_search(client, conversation, two_documents, fake_ai):
    embedder = FakeEmbedder(query_position=3)
    provider = fake_ai(FakeChatProvider(["OK"]), embedder)
    context = [{"kind": "pdf", "page": 1, "text": "mitochondria"}]

    response = ask(client, conversation, context=context, scope="none")

    assert response.status_code == 200
    prompt = json.loads(provider.requests[0].messages[-1].content)
    assert "library_evidence" not in prompt
    assert NOT_SEARCHED_INSTRUCTIONS in provider.requests[0].instructions
    assert SEARCHED_INSTRUCTIONS not in provider.requests[0].instructions
    assert prompt["reader_context"][0]["text"] == "mitochondria"
    assert embedder.queries == []
    assert reply_scope(client, conversation) == "none"


def test_a_search_without_results_is_told_apart_from_no_search(client, conversation, fake_ai):
    provider = fake_ai(FakeChatProvider(["OK"]))

    ask(client, conversation, scope="global")

    assert evidence_texts(provider) == []
    assert SEARCHED_INSTRUCTIONS in provider.requests[0].instructions
    assert NOT_SEARCHED_INSTRUCTIONS not in provider.requests[0].instructions


def test_unindexed_document_scope_sends_a_notice_and_still_replies(client, conversation, fake_ai):
    provider = fake_ai(FakeChatProvider(["OK"]))

    response = ask(client, conversation, scope="document")

    assert "library_evidence" not in json.loads(provider.requests[0].messages[-1].content)
    assert NOT_SEARCHED_INSTRUCTIONS in provider.requests[0].instructions
    assert SEARCHED_INSTRUCTIONS not in provider.requests[0].instructions

    events = parse_events(response.text)
    assert events[0] == ("notice", {"detail": DOCUMENT_NOTICE})
    assert events[-1][1]["status"] == "completed"


def test_course_without_indexed_documents_sends_a_notice(client, conversation, fake_ai):
    fake_ai(FakeChatProvider(["OK"]))

    response = ask(client, conversation, scope="course")

    events = parse_events(response.text)
    assert events[0] == ("notice", {"detail": COURSE_NOTICE})
    assert events[-1][1]["status"] == "completed"


def test_unknown_scope_is_rejected(client, conversation, fake_ai):
    fake_ai(FakeChatProvider(["OK"]))

    response = ask(client, conversation, scope="everything")

    assert response.status_code == 422
