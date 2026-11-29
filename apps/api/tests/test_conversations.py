from uuid import uuid4

from app.core.models import Message


def test_create_list_rename_and_delete(client, create_user, upload_document):
    _, headers = create_user()
    document = upload_document(headers)
    base = f"/documents/{document['id']}/conversations"

    created = client.post(base, json={"title": "First chat"}, headers=headers)
    assert created.status_code == 201
    conversation_id = created.json()["id"]

    assert [item["title"] for item in client.get(base, headers=headers).json()] == ["First chat"]

    renamed = client.patch(f"/conversations/{conversation_id}", json={"title": "Renamed"}, headers=headers)
    assert renamed.json()["title"] == "Renamed"

    assert client.delete(f"/conversations/{conversation_id}", headers=headers).status_code == 204
    assert client.get(base, headers=headers).json() == []


def test_other_users_cannot_use_a_conversation(client, create_user, upload_document):
    _, owner_headers = create_user()
    _, stranger_headers = create_user()
    document = upload_document(owner_headers)
    conversation = client.post(
        f"/documents/{document['id']}/conversations", json={"title": "Mine"}, headers=owner_headers
    ).json()

    assert client.get(f"/documents/{document['id']}/conversations", headers=stranger_headers).status_code == 404
    assert client.get(f"/conversations/{conversation['id']}/messages", headers=stranger_headers).status_code == 404
    assert client.delete(f"/conversations/{conversation['id']}", headers=stranger_headers).status_code == 404


def test_messages_mark_citations_to_deleted_documents(client, session, create_user, upload_document):
    _, headers = create_user()
    document = upload_document(headers)
    conversation = client.post(
        f"/documents/{document['id']}/conversations", json={"title": "Chat"}, headers=headers
    ).json()
    citations = [
        {
            "source_id": "S1",
            "document_id": document["id"],
            "title": "notes.txt",
            "location": {"kind": "pdf", "page": 1},
        },
        {"source_id": "S2", "document_id": str(uuid4()), "title": "gone.pdf", "location": {"kind": "pdf", "page": 2}},
    ]
    session.add(Message(conversation_id=conversation["id"], role="user", content="Q?", status="completed"))
    session.add(
        Message(
            conversation_id=conversation["id"],
            role="assistant",
            content="A [[S1]] [[S2]]",
            status="completed",
            citations=citations,
        )
    )
    session.commit()

    messages = client.get(f"/conversations/{conversation['id']}/messages", headers=headers).json()

    assert [message["role"] for message in messages] == ["user", "assistant"]
    available = [citation["available"] for citation in messages[1]["citations"]]
    assert available == [True, False]
