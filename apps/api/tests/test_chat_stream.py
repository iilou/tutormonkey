import asyncio
import json
from decimal import Decimal
from uuid import uuid4

import pytest
from sqlalchemy import func, select, text

from app.core.chat_models import FIRST_CHAT_MODEL
from app.integrations.chat_provider import ProviderFinished, ProviderUsage, TextDelta
from app.models.chat_usage import AiRequest
from app.models.conversation import Conversation, Message
from app.models.document import Document


class FixtureProvider:
    def __init__(self, terminal: ProviderFinished | None) -> None:
        self.terminal = terminal
        self.calls = []
        self.closed = asyncio.Event()

    async def stream(self, request):
        self.calls.append(request)
        try:
            yield TextDelta("A partial reply 👋")
            if self.terminal is None:
                await asyncio.Future()
            else:
                yield self.terminal
        finally:
            self.closed.set()


@pytest.fixture
def stream_workspace(document_api, api, credentials):
    owner, stranger = uuid4(), uuid4()
    with document_api.begin() as session:
        session.execute(text("insert into auth.users values (:owner), (:stranger)"), {
            "owner": owner, "stranger": stranger,
        })
        document = Document(user_id=owner, title="Notes", file_type="text", file_size=15,
                            storage_key="test/stream", upload_status="available")
        session.add(document)
        session.flush()
        conversation = Conversation(document_id=document.id, title="Chat")
        session.add(conversation)
        session.flush()
        path = f"/conversations/{conversation.id}/messages"
    api.state.settings = api.state.settings.model_copy(update={
        "chat_daily_user_limit_usd": Decimal("0.02304"),
        "chat_global_limit_usd": Decimal("1"),
    })
    headers = {**credentials(owner), "Idempotency-Key": str(uuid4())}
    body = {
        "model": FIRST_CHAT_MODEL.id, "question": "Explain",
        "current": {"kind": "text", "start": 0, "end": 4, "text": "This"},
    }
    return path, headers, credentials(stranger), body


def events(body: str) -> list[tuple[str, dict]]:
    return [
        (name.removeprefix("event: "), json.loads(data.removeprefix("data: ")))
        for name, data in (event.splitlines() for event in body.strip().split("\n\n"))
    ]


@pytest.mark.anyio
async def test_stream_persists_reply_usage_and_model_and_replays_without_dispatch(stream_workspace, api, client) -> None:
    path, headers, stranger, body = stream_workspace
    provider = api.state.chat_provider = FixtureProvider(ProviderFinished("completed", ProviderUsage(100, 20)))
    models = await client.get("/models", headers=headers)
    assert models.json() == [{"id": FIRST_CHAT_MODEL.id, "label": FIRST_CHAT_MODEL.label, "provider": "OpenAI"}]
    unavailable = await client.post(f"{path}/stream", headers=headers, json={**body, "model": "other"})
    assert unavailable.status_code == 422
    denied = await client.post(f"{path}/stream", headers={**headers, **stranger}, json=body)
    assert denied.status_code == 404
    assert not provider.calls
    response = await client.post(f"{path}/stream", headers=headers, json=body)
    assert response.status_code == 200
    assert response.headers["Content-Type"].startswith("text/event-stream")
    assert response.headers["Cache-Control"] == "private, no-store"
    start, delta, done = events(response.text)
    assert (start[0], start[1]["status"]) == ("start", "reserved")
    assert delta == ("delta", {"text": "A partial reply 👋"})
    assert (done[0], done[1]["status"]) == ("done", "completed")
    assert done[1]["id"] == start[1]["id"]
    duplicate = await client.post(f"{path}/stream", headers=headers, json=body)
    assert events(duplicate.text) == [("start", done[1]), done]
    blocked = await client.post(f"{path}/stream", headers={**headers, "Idempotency-Key": str(uuid4())}, json=body)
    assert blocked.status_code == 429
    assert blocked.json()["code"] == "quota_exceeded"
    assert len(provider.calls) == 1
    messages = (await client.get(path, headers=headers)).json()
    assert [(row["role"], row["content"], row["model"]) for row in messages] == [
        ("user", "Explain", None), ("assistant", "A partial reply 👋", FIRST_CHAT_MODEL.id),
    ]


@pytest.mark.anyio
async def test_provider_failure_preserves_partial_reply_and_returns_safe_error(stream_workspace, api, client) -> None:
    path, headers, _, body = stream_workspace
    api.state.chat_provider = FixtureProvider(ProviderFinished("timed_out"))
    response = await client.post(f"{path}/stream", headers=headers, json=body)
    _, _, error, done = events(response.text)
    assert error[0] == "error"
    assert error[1]["code"] == "provider_timeout"
    assert done[1]["status"] == "failed"
    assert (await client.get(path, headers=headers)).json()[-1]["content"] == "A partial reply 👋"


@pytest.mark.anyio
async def test_disconnect_closes_quiet_provider_and_settles_partial_reply(stream_workspace, api, document_api) -> None:
    path, headers, _, body = stream_workspace
    provider = api.state.chat_provider = FixtureProvider(None)
    disconnect = asyncio.Event()
    submitted = False

    async def receive():
        nonlocal submitted
        if not submitted:
            submitted = True
            return {"type": "http.request", "body": json.dumps(body).encode()}
        await disconnect.wait()
        return {"type": "http.disconnect"}

    async def send(message):
        if b"event: delta" in message.get("body", b""):
            disconnect.set()

    await asyncio.wait_for(api({
        "type": "http", "asgi": {"version": "3.0", "spec_version": "2.4"},
        "http_version": "1.1", "method": "POST", "scheme": "http",
        "path": f"{path}/stream", "query_string": b"",
        "headers": [(name.lower().encode(), value.encode()) for name, value in {
            **headers, "Content-Type": "application/json",
        }.items()],
    }, receive, send), timeout=5)
    assert provider.closed.is_set()
    with document_api() as session:
        request = session.scalar(select(AiRequest))
        assert request.status == "interrupted"
        assert request.cost_basis == "reserved_estimate"
        assert session.get(Message, request.message_id).content == "A partial reply 👋"
        assert session.scalar(select(func.count()).select_from(Message)) == 2
