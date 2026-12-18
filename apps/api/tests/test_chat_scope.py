import json

import pytest

from app.core.models import Chunk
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
            location={"kind": "text", "start": 0, "end": len(text)},
        )
        session.add(chunk)
        session.commit()

    return add


@pytest.fixture
def two_documents(conversation, upload_document, add_chunk):
    other_document = upload_document(conversation["headers"], content=b"Garden notes.")
    add_chunk(conversation["document"], "Open document: mitochondria make energy.")
    add_chunk(other_document, "Other document: mitochondria in plants.")
    return other_document


def create_course(client, headers, document_ids: list[str]) -> str:
    course_id = client.post("/courses", json={"name": "Biology"}, headers=headers).json()["id"]
    client.put(f"/courses/{course_id}/documents", json={"document_ids": document_ids}, headers=headers)
    return course_id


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


def test_course_scope_only_searches_the_course_documents(client, conversation, two_documents, fake_ai):
    provider = fake_ai(FakeChatProvider(["OK"]), FakeEmbedder(query_position=3))
    course_id = create_course(client, conversation["headers"], [two_documents["id"]])

    ask(client, conversation, scope="course", course_id=course_id)

    assert evidence_texts(provider) == ["Other document: mitochondria in plants."]
    assert reply_scope(client, conversation) == "course"


def test_none_scope_skips_the_rewrite_and_the_search(client, conversation, two_documents, fake_ai):
    rewriter = FakeChatProvider(["rewritten query"])
    embedder = FakeEmbedder(query_position=3)
    provider = fake_ai(FakeChatProvider(["OK"]), embedder, rewriter)
    context = [{"kind": "text", "start": 4, "end": 16, "text": "mitochondria"}]

    response = ask(client, conversation, context=context, scope="none")

    assert response.status_code == 200
    assert evidence_texts(provider) == []
    prompt = json.loads(provider.requests[0].messages[-1].content)
    assert prompt["reader_context"][0]["text"] == "mitochondria"
    assert rewriter.requests == []
    assert embedder.queries == []
    assert reply_scope(client, conversation) == "none"


def test_unindexed_document_scope_sends_a_notice_and_still_replies(client, conversation, fake_ai):
    fake_ai(FakeChatProvider(["OK"]))

    response = ask(client, conversation, scope="document")

    events = parse_events(response.text)
    assert events[0] == ("notice", {"detail": DOCUMENT_NOTICE})
    assert events[-1][1]["status"] == "completed"


def test_course_without_indexed_documents_sends_a_notice(client, conversation, fake_ai):
    fake_ai(FakeChatProvider(["OK"]))
    course_id = create_course(client, conversation["headers"], [conversation["document"]["id"]])

    response = ask(client, conversation, scope="course", course_id=course_id)

    events = parse_events(response.text)
    assert events[0] == ("notice", {"detail": COURSE_NOTICE})
    assert events[-1][1]["status"] == "completed"


def test_chat_refuses_another_users_course(client, conversation, create_user, upload_document, fake_ai):
    fake_ai(FakeChatProvider(["OK"]))
    _, other_headers = create_user()
    other_document = upload_document(other_headers, content=b"Theirs.")
    other_course_id = create_course(client, other_headers, [other_document["id"]])

    response = ask(client, conversation, scope="course", course_id=other_course_id)

    assert response.status_code == 404
    assert response.json()["detail"] == "Course not found."


def test_course_scope_needs_a_course_id(client, conversation, fake_ai):
    fake_ai(FakeChatProvider(["OK"]))

    response = ask(client, conversation, scope="course")

    assert response.status_code == 422


@pytest.mark.parametrize("scope", ["global", "document", "none"])
def test_other_scopes_refuse_a_course_id(client, conversation, fake_ai, scope):
    fake_ai(FakeChatProvider(["OK"]))
    course_id = create_course(client, conversation["headers"], [])

    response = ask(client, conversation, scope=scope, course_id=course_id)

    assert response.status_code == 422


def test_unknown_scope_is_rejected(client, conversation, fake_ai):
    fake_ai(FakeChatProvider(["OK"]))

    response = ask(client, conversation, scope="everything")

    assert response.status_code == 422
