from uuid import uuid4

import pytest
from fastapi import HTTPException

from app.core import rate_limit
from tests.fakes import FakeChatProvider
from tests.test_chat import ask


def test_chat_is_limited_per_user(client, conversation, fake_ai, test_settings, monkeypatch):
    fake_ai(FakeChatProvider(["OK"]))
    monkeypatch.setattr(test_settings, "chat_requests_per_minute", 2)

    assert ask(client, conversation).status_code == 200
    assert ask(client, conversation).status_code == 200
    blocked = ask(client, conversation)

    assert blocked.status_code == 429
    assert "Try again in" in blocked.json()["detail"]
    assert int(blocked.headers["Retry-After"]) >= 1


def test_uploads_are_limited_per_user(client, create_user, fake_storage, test_settings, monkeypatch):
    monkeypatch.setattr(test_settings, "uploads_per_hour", 1)
    _, headers = create_user()
    _, other_headers = create_user()
    upload = {"title": "notes.txt", "file_size": 10}

    assert client.post("/documents/uploads", json=upload, headers=headers).status_code == 201
    assert client.post("/documents/uploads", json=upload, headers=headers).status_code == 429
    assert client.post("/documents/uploads", json=upload, headers=other_headers).status_code == 201


def test_index_retries_are_limited(client, create_user, upload_document, test_settings, monkeypatch):
    monkeypatch.setattr(test_settings, "index_retries_per_hour", 1)
    _, headers = create_user()
    document = upload_document(headers)

    first = client.post(f"/documents/{document['id']}/index/retry", headers=headers)
    second = client.post(f"/documents/{document['id']}/index/retry", headers=headers)

    assert first.status_code != 429
    assert second.status_code == 429


def test_requests_count_again_once_the_window_passes(monkeypatch):
    user_id = uuid4()
    clock = [1000.0]
    monkeypatch.setattr(rate_limit.time, "monotonic", lambda: clock[0])

    rate_limit.check_rate("chat", user_id, limit=1, window_seconds=60)
    with pytest.raises(HTTPException) as blocked:
        rate_limit.check_rate("chat", user_id, limit=1, window_seconds=60)
    assert blocked.value.headers["Retry-After"] == "60"

    clock[0] += 61
    rate_limit.check_rate("chat", user_id, limit=1, window_seconds=60)
