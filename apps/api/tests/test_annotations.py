from app.core.models import Citation, Message


def add_turn(session, conversation_id, status="completed", cited_document_ids=()) -> Message:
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
    )
    session.add(reply)
    session.flush()
    for position, document_id in enumerate(cited_document_ids):
        citation = Citation(
            message_id=reply.id,
            document_id=document_id,
            position=position,
            source_id=f"S{position + 1}",
            location={"kind": "text", "start": 0, "end": 3},
        )
        session.add(citation)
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
    conversation_id = make_conversation(client, headers, document)
    reply = add_turn(session, conversation_id, cited_document_ids=[other_document["id"]])
    client.post(f"/documents/{document['id']}/annotations", json={"message_id": str(reply.id)}, headers=headers)

    client.delete(f"/documents/{other_document['id']}", headers=headers)

    annotation = client.get(f"/documents/{document['id']}/annotations", headers=headers).json()[0]
    citation = annotation["citations"][0]
    assert citation["available"] is False
    assert citation["document_id"] is None
    assert citation["display_name"] is None


def test_annotation_citations_show_the_current_name(client, session, create_user, upload_document):
    _, headers = create_user()
    document = upload_document(headers)
    other_document = upload_document(headers, title="other.txt")
    conversation_id = make_conversation(client, headers, document)
    reply = add_turn(session, conversation_id, cited_document_ids=[other_document["id"], document["id"]])
    base = f"/documents/{document['id']}/annotations"
    client.post(base, json={"message_id": str(reply.id)}, headers=headers)

    client.patch(f"/documents/{other_document['id']}", json={"display_name": "Cell biology"}, headers=headers)
    client.delete(f"/conversations/{conversation_id}", headers=headers)

    citations = client.get(base, headers=headers).json()[0]["citations"]
    assert [citation["source_id"] for citation in citations] == ["S1", "S2"]
    assert [citation["display_name"] for citation in citations] == ["Cell biology", "notes.txt"]


def test_other_users_cannot_see_annotations(client, session, create_user, upload_document):
    _, owner_headers = create_user()
    _, stranger_headers = create_user()
    document = upload_document(owner_headers)

    response = client.get(f"/documents/{document['id']}/annotations", headers=stranger_headers)

    assert response.status_code == 404
