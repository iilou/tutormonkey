from app.core.models import Message
from tests.decks import make_deck
from tests.fakes import FakeChatProvider
from tests.test_chat import ask


def upload_deck(upload_document, headers) -> dict:
    return upload_document(headers, title="Lecture.pptx", content=make_deck([("One", None), ("Two", None)]))


def make_deck_conversation(client, create_user, upload_document) -> dict:
    user_id, headers = create_user()
    document = upload_deck(upload_document, headers)
    created = client.post("/conversations", json={"title": "Chat"}, headers=headers)
    return {"id": created.json()["id"], "document": document, "headers": headers, "user_id": user_id}


def test_chat_accepts_slide_passages_on_a_deck(client, create_user, upload_document, fake_ai):
    provider = fake_ai(FakeChatProvider(["OK"]))
    conversation = make_deck_conversation(client, create_user, upload_document)
    context = [{"kind": "slide", "slide": 2, "text": "Use cases"}]

    response = ask(client, conversation, context=context)

    assert response.status_code == 200
    assert provider.requests


def test_chat_rejects_slide_passages_on_a_text_file(client, conversation, fake_ai):
    fake_ai(FakeChatProvider(["OK"]))

    response = ask(client, conversation, context=[{"kind": "slide", "slide": 1, "text": "wrong"}])

    assert response.status_code == 422
    assert response.json()["detail"] == "The selected text doesn't match this document."


def test_chat_rejects_page_passages_on_a_deck(client, create_user, upload_document, fake_ai):
    fake_ai(FakeChatProvider(["OK"]))
    conversation = make_deck_conversation(client, create_user, upload_document)

    response = ask(client, conversation, context=[{"kind": "pdf", "page": 1, "text": "wrong"}])

    assert response.status_code == 422


def test_annotation_keeps_slide_sources(client, session, create_user, upload_document):
    _, headers = create_user()
    document = upload_deck(upload_document, headers)
    conversation_id = client.post("/conversations", json={"title": "Chat"}, headers=headers).json()["id"]
    passage = {"kind": "slide", "slide": 2, "text": "Use cases", "document_id": document["id"]}
    session.add(Message(conversation_id=conversation_id, role="user", content="Q?", status="completed"))
    reply = Message(
        conversation_id=conversation_id,
        role="assistant",
        content="An answer.",
        status="completed",
        reader_context=[passage],
    )
    session.add(reply)
    session.commit()

    saved = client.post(f"/documents/{document['id']}/annotations", json={"message_id": str(reply.id)}, headers=headers)

    assert saved.status_code == 201
    assert saved.json()["sources"] == [{"kind": "slide", "slide": 2}]
