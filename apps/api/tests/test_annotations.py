from uuid import uuid4

import pytest
from sqlalchemy import text

from app.models.conversation import Conversation, Message
from app.models.document import Document


@pytest.fixture
def annotation_workspace(database, document_api, credentials):
    owner, other = uuid4(), uuid4()
    database.execute(
        text("insert into auth.users values (:owner), (:other)"), {"owner": owner, "other": other},
    )
    with document_api.begin() as session:
        document = Document(
            user_id=owner, title="Notes", file_type="pdf", file_size=50,
            storage_key="private/notes", upload_status="available", reading_position={"page": 1},
        )
        another = Document(
            user_id=owner, title="Other reading", file_type="pdf", file_size=50,
            storage_key="private/other", upload_status="available",
        )
        session.add_all((document, another))
        session.flush()
        conversation = Conversation(document_id=document.id, title="Notes questions")
        session.add(conversation)
        session.flush()
        replies = [
            Message(
                conversation_id=conversation.id, role=role, status=status, content="Fixture answer",
                selected_context=context,
            )
            for role, status, context in (
                ("assistant", "completed", [
                    {"kind": "pdf", "page": 3, "text": "A private passage"},
                    {"kind": "pdf", "page": 3, "text": "Another passage"},
                ]),
                ("user", "completed", None),
                ("assistant", "cancelled", None),
                ("assistant", "completed", [{"kind": "pdf", "page": 0, "text": "Invalid location"}]),
                ("assistant", "completed", None),
            )
        ]
        session.add_all(replies)
        session.flush()
        result = (document.id, another.id, conversation.id, [reply.id for reply in replies])
    return (*result, credentials(owner), credentials(other))


@pytest.mark.anyio
async def test_annotation_snapshot_survives_message_edits_and_conversation_deletion(
    annotation_workspace, database, client,
) -> None:
    document, another, conversation, (message, user, cancelled, invalid, _), owner, other = annotation_workspace
    path = f"/documents/{document}/annotations"
    request = {"message_id": str(message)}
    assert (await client.get(path)).status_code == 401
    assert (await client.get(path, headers=other)).status_code == 404
    assert (await client.post(path, headers=other, json=request)).status_code == 404
    assert (await client.post(f"/documents/{another}/annotations", headers=owner, json=request)).status_code == 404
    assert (await client.get(path, headers=owner)).json() == []

    for bad_id in (user, cancelled, uuid4()):
        assert (await client.post(path, headers=owner, json={"message_id": str(bad_id)})).status_code == 404
    assert (await client.post(path, headers=owner, json={"message_id": str(invalid)})).status_code == 409
    assert (await client.post(path, headers=owner, json={**request, "content": "Spoofed"})).status_code == 422

    created = await client.post(path, headers=owner, json=request)
    assert created.status_code == 201
    assert created.headers["Cache-Control"] == "private, no-store"
    saved = created.json()
    assert saved["content"] == "Fixture answer"
    assert saved["sources"] == [{"kind": "pdf", "page": 3}]
    assert saved["message_id"] == str(message)
    assert "A private passage" not in created.text
    assert (await client.post(path, headers=owner, json=request)).json() == saved
    assert (await client.delete(f"/annotations/{saved['id']}", headers=other)).status_code == 404

    database.execute(text("""
        update public.messages set content = 'Changed message', selected_context = null where id = :id
        """), {"id": message})
    assert (await client.get(path, headers=owner)).json() == [saved]
    assert (await client.delete(f"/conversations/{conversation}", headers=owner)).status_code == 204
    result = await client.get(path, headers=owner)
    assert result.json() == [{**saved, "message_id": None}]
    document_response = await client.get(f"/documents/{document}", headers=owner)
    assert document_response.json()["reading_position"] == {"page": 1}

    assert (await client.delete(f"/annotations/{saved['id']}", headers=owner)).status_code == 204
    assert (await client.get(path, headers=owner)).json() == []


@pytest.mark.anyio
async def test_document_deletion_removes_saved_annotations(
    annotation_workspace, database, api, client,
) -> None:
    class Storage:
        def delete(self, _key: str) -> None:
            pass

    api.state.object_storage = Storage()
    document, _, _, messages, owner, _ = annotation_workspace
    path = f"/documents/{document}/annotations"
    saved = await client.post(path, headers=owner, json={"message_id": str(messages[-1])})
    assert saved.status_code == 201
    assert saved.json()["sources"] == []
    assert (await client.delete(f"/documents/{document}", headers=owner)).status_code == 204
    assert (await client.get(path, headers=owner)).status_code == 404
    assert database.scalar(text("select count(*) from public.annotations")) == 0
