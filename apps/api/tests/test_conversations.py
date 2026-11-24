from uuid import UUID, uuid4

import pytest
from sqlalchemy import text

from app.integrations.r2 import StorageUnavailable
from app.models.conversation import Message
from app.models.document import Document


@pytest.fixture
def workspace(database, document_api, credentials):
    owner, stranger = uuid4(), uuid4()
    database.execute(
        text("insert into auth.users values (:owner), (:stranger)"),
        {"owner": owner, "stranger": stranger},
    )
    with document_api.begin() as session:
        documents = [
            Document(
                user_id=owner, title=title, file_type="text", file_size=5,
                storage_key=f"private/{title}", upload_status=status,
            )
            for title, status in (
                ("Notes", "available"), ("Other notes", "available"), ("Pending", "pending"),
            )
        ]
        session.add_all(documents)
        session.flush()
        document, other_document, pending = [f"/documents/{row.id}" for row in documents]
    requester = credentials(owner)
    other = {**credentials(stranger), "X-User-ID": str(owner)}
    return document, other_document, pending, requester, other


def add_messages(sessions, conversation_id: str) -> None:
    with sessions.begin() as session:
        # Reverse UUID order to ensure history follows insertion even when timestamps tie.
        session.add(Message(
            id=UUID(int=2), conversation_id=UUID(conversation_id),
            role="user", content="What does this say?", status="completed",
        ))
        session.flush()
        session.add(Message(
            id=UUID(int=1), conversation_id=UUID(conversation_id),
            role="assistant", content="An interrupted answer", status="cancelled",
        ))


@pytest.mark.anyio
async def test_conversation_lifecycle_and_history(workspace, database, document_api, client) -> None:
    document, other_document, _, owner, _ = workspace
    collection = f"{document}/conversations"
    empty = await client.get(collection, headers=owner)
    assert empty.status_code == 200
    assert empty.json() == []

    first = await client.post(collection, headers=owner, json={"title": "  Example  "})
    second = await client.post(collection, headers=owner, json={"title": "Another topic"})
    assert first.status_code == second.status_code == 201
    assert first.headers["Cache-Control"] == "private, no-store"
    created = first.json()
    assert created["title"] == "Example"
    assert created["document_id"] == document.rsplit("/", 1)[1]
    assert created["created_at"].endswith("Z")
    assert second.json()["id"] != created["id"]
    assert (await client.get(f"{other_document}/conversations", headers=owner)).json() == []

    conversation = f"/conversations/{created['id']}"
    messages = f"{conversation}/messages"
    empty_history = await client.get(messages, headers=owner)
    assert empty_history.status_code == 200
    assert empty_history.json() == []
    add_messages(document_api, created["id"])

    # Ensure a later rename advances the timestamp even with a transaction-scoped fixture clock.
    database.execute(
        text("update public.conversations set updated_at = '2000-01-01Z' where id = :id"),
        {"id": created["id"]},
    )
    renamed = await client.patch(conversation, headers=owner, json={"title": "Renamed"})
    assert renamed.status_code == 200
    assert renamed.json() == {**created, "title": "Renamed"}
    listed = await client.get(collection, headers=owner)
    assert {row["id"]: row for row in listed.json()} == {
        created["id"]: renamed.json(), second.json()["id"]: second.json(),
    }
    history = await client.get(messages, headers=owner)
    assert history.status_code == 200
    assert history.headers["Cache-Control"] == "private, no-store"
    assert [(row["role"], row["content"], row["status"]) for row in history.json()] == [
        ("user", "What does this say?", "completed"),
        ("assistant", "An interrupted answer", "cancelled"),
    ]
    assert (await client.get(messages, headers=owner)).json() == history.json()

    deleted = await client.delete(conversation, headers=owner)
    assert deleted.status_code == 204
    assert not deleted.content
    assert (await client.delete(conversation, headers=owner)).status_code == 404
    assert (await client.get(messages, headers=owner)).status_code == 404
    assert (await client.get(collection, headers=owner)).json() == [second.json()]
    assert database.scalar(text("select count(*) from public.messages")) == 0


@pytest.mark.anyio
async def test_conversation_endpoints_enforce_ownership_and_validate_titles(
    workspace, document_api, client,
) -> None:
    document, _, pending, owner, other = workspace
    collection = f"{document}/conversations"
    created = await client.post(collection, headers=owner, json={"title": "Private conversation"})
    assert created.status_code == 201
    conversation_id = created.json()["id"]
    add_messages(document_api, conversation_id)
    conversation = f"/conversations/{conversation_id}"
    messages = f"{conversation}/messages"
    for method, path, payload in (
        ("GET", collection, {}),
        ("POST", collection, {"json": {"title": "Unauthorized"}}),
        ("GET", messages, {}),
        ("PATCH", conversation, {"json": {"title": "Unauthorized"}}),
        ("DELETE", conversation, {}),
    ):
        assert (await client.request(method, path, **payload)).status_code == 401
        unauthorized = await client.request(method, path, headers=other, **payload)
        assert unauthorized.status_code == 404
        assert unauthorized.headers["Cache-Control"] == "private, no-store"
        assert "Private" not in unauthorized.text

    for invalid in ("   ", "bad\nname", "x" * 256):
        payload = {"title": invalid}
        assert (await client.post(collection, headers=owner, json=payload)).status_code == 422
        assert (await client.patch(conversation, headers=owner, json=payload)).status_code == 422
    injected = await client.post(collection, headers=owner, json={
        "title": "Invalid", "user_id": str(uuid4()),
    })
    assert injected.status_code == 422
    assert (await client.get(f"{pending}/conversations", headers=owner)).status_code == 404
    assert (await client.post(
        f"{pending}/conversations", headers=owner, json={"title": "Too early"},
    )).status_code == 404
    assert (await client.get(collection, headers=owner)).json() == [created.json()]
    assert len((await client.get(messages, headers=owner)).json()) == 2


@pytest.mark.anyio
async def test_document_deletion_hides_conversations_during_retry_then_cascades(
    workspace, database, document_api, api, client,
) -> None:
    class Storage:
        unavailable = True

        def delete(self, _key: str) -> None:
            if self.unavailable:
                raise StorageUnavailable()

    api.state.object_storage = storage = Storage()
    document, _, _, owner, _ = workspace
    collection = f"{document}/conversations"
    created = await client.post(collection, headers=owner, json={"title": "Notes question"})
    assert created.status_code == 201
    conversation_id = created.json()["id"]
    add_messages(document_api, conversation_id)
    conversation = f"/conversations/{conversation_id}"

    assert (await client.delete(document, headers=owner)).status_code == 503
    assert (await client.get(collection, headers=owner)).status_code == 404
    assert (await client.get(f"{conversation}/messages", headers=owner)).status_code == 404
    assert (await client.post(collection, headers=owner, json={"title": "Late"})).status_code == 404
    assert (await client.patch(conversation, headers=owner, json={"title": "Late"})).status_code == 404
    assert (await client.delete(conversation, headers=owner)).status_code == 404
    assert database.scalar(text("select count(*) from public.messages")) == 2

    storage.unavailable = False
    assert (await client.delete(document, headers=owner)).status_code == 204
    assert database.scalar(text("select count(*) from public.conversations")) == 0
    assert database.scalar(text("select count(*) from public.messages")) == 0
