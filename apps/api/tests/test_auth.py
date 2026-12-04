from datetime import UTC, datetime, timedelta
from uuid import uuid4

from tests.conftest import make_token


def test_health_needs_no_sign_in(client):
    response = client.get("/health")

    assert response.status_code == 200
    assert response.headers["Cache-Control"] == "private, no-store"


def test_missing_token_is_rejected(client):
    response = client.get("/documents")

    assert response.status_code == 401


def test_valid_token_is_accepted(client, create_user):
    _, headers = create_user()

    response = client.get("/documents", headers=headers)

    assert response.status_code == 200
    assert response.json() == []


def test_expired_token_is_rejected(client, signing_key):
    token = make_token(signing_key, uuid4(), exp=0)

    response = client.get("/documents", headers={"Authorization": f"Bearer {token}"})

    assert response.status_code == 401


def test_token_for_wrong_audience_is_rejected(client, signing_key):
    token = make_token(signing_key, uuid4(), aud="someone-else")

    response = client.get("/documents", headers={"Authorization": f"Bearer {token}"})

    assert response.status_code == 401


def test_anonymous_role_is_rejected(client, signing_key):
    token = make_token(signing_key, uuid4(), role="anon")

    response = client.get("/documents", headers={"Authorization": f"Bearer {token}"})

    assert response.status_code == 401


def test_token_issued_slightly_in_the_future_is_accepted(client, create_user, signing_key):
    user_id, _ = create_user()
    issued_at = datetime.now(UTC) + timedelta(seconds=5)
    token = make_token(signing_key, user_id, iat=issued_at)

    response = client.get("/documents", headers={"Authorization": f"Bearer {token}"})

    assert response.status_code == 200


def test_token_issued_far_in_the_future_is_rejected(client, create_user, signing_key):
    user_id, _ = create_user()
    issued_at = datetime.now(UTC) + timedelta(minutes=5)
    token = make_token(signing_key, user_id, iat=issued_at)

    response = client.get("/documents", headers={"Authorization": f"Bearer {token}"})

    assert response.status_code == 401


def test_token_that_just_expired_is_accepted(client, create_user, signing_key):
    user_id, _ = create_user()
    expired_at = datetime.now(UTC) - timedelta(seconds=5)
    token = make_token(signing_key, user_id, exp=expired_at)

    response = client.get("/documents", headers={"Authorization": f"Bearer {token}"})

    assert response.status_code == 200


def test_token_that_expired_minutes_ago_is_rejected(client, create_user, signing_key):
    user_id, _ = create_user()
    expired_at = datetime.now(UTC) - timedelta(minutes=5)
    token = make_token(signing_key, user_id, exp=expired_at)

    response = client.get("/documents", headers={"Authorization": f"Bearer {token}"})

    assert response.status_code == 401
