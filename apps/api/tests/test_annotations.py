from app.core.models import Message


def add_turn(session, conversation_id, status="completed", citations=None) -> Message:
    context = [
        {"kind": "text", "start": 0, "end": 5, "text": "Hello"},
        {"kind": "text", "start": 0, "end": 5, "text": "Hello"},
    ]
    session.add(Message(conversation_id=conversation_id, role="user", content="Q?", status="completed"))
    reply = Message(
        conversation_id=conversation_id,
        role="assistant",
        content="An answer.",
        status=status,
        reader_context=context,
        citations=citations or [],
    )
    session.add(reply)
    session.commit()
    return reply


def make_conversation(client, headers, document):
    response = client.post(f"/documents/{document['id']}/conversations", json={"title": "Chat"}, headers=headers)
    return response.json()["id"]


def test_save_list_and_delete(client, session, create_user, upload_document):
    _, headers = create_user()
    document = upload_document(headers)
    reply = add_turn(session, make_conversation(client, headers, document))
    base = f"/documents/{document['id']}/annotations"

    saved = client.post(base, json={"message_id": str(reply.id)}, headers=headers)
    saved_again = client.post(base, json={"message_id": str(reply.id)}, headers=headers)

    assert saved.status_code == 201
    assert saved.json()["content"] == "An answer."
    assert saved.json()["sources"] == [{"kind": "text", "start": 0, "end": 5}]
    assert saved_again.json()["id"] == saved.json()["id"]
    assert len(client.get(base, headers=headers).json()) == 1

    assert client.delete(f"/annotations/{saved.json()['id']}", headers=headers).status_code == 204
    assert client.get(base, headers=headers).json() == []


def test_failed_replies_cannot_be_saved(client, session, create_user, upload_document):
    _, headers = create_user()
    document = upload_document(headers)
    reply = add_turn(session, make_conversation(client, headers, document), status="failed")

    response = client.post(
        f"/documents/{document['id']}/annotations", json={"message_id": str(reply.id)}, headers=headers
    )

    assert response.status_code == 404


def test_annotation_survives_conversation_deletion(client, session, create_user, upload_document):
    _, headers = create_user()
    document = upload_document(headers)
    conversation_id = make_conversation(client, headers, document)
    reply = add_turn(session, conversation_id)
    client.post(f"/documents/{document['id']}/annotations", json={"message_id": str(reply.id)}, headers=headers)

    client.delete(f"/conversations/{conversation_id}", headers=headers)

    annotations = client.get(f"/documents/{document['id']}/annotations", headers=headers).json()
    assert len(annotations) == 1
    assert annotations[0]["message_id"] is None


def test_citations_to_deleted_documents_are_marked(client, session, create_user, upload_document):
    _, headers = create_user()
    document = upload_document(headers)
    other_document = upload_document(headers, title="other.txt")
    citations = [
        {
            "source_id": "S1",
            "document_id": other_document["id"],
            "title": "other.txt",
            "location": {"kind": "text", "start": 0, "end": 3},
        },
    ]
    reply = add_turn(session, make_conversation(client, headers, document), citations=citations)
    client.post(f"/documents/{document['id']}/annotations", json={"message_id": str(reply.id)}, headers=headers)

    client.delete(f"/documents/{other_document['id']}", headers=headers)

    annotation = client.get(f"/documents/{document['id']}/annotations", headers=headers).json()[0]
    assert annotation["citations"][0]["available"] is False


def test_other_users_cannot_see_annotations(client, session, create_user, upload_document):
    _, owner_headers = create_user()
    _, stranger_headers = create_user()
    document = upload_document(owner_headers)

    response = client.get(f"/documents/{document['id']}/annotations", headers=stranger_headers)

    assert response.status_code == 404
