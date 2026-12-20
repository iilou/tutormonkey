from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest

from conftest import make_token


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


@pytest.mark.parametrize("claims", [{"exp": 0}, {"aud": "someone-else"}, {"role": "anon"}])
def test_token_with_bad_claims_is_rejected(client, signing_key, claims):
    token = make_token(signing_key, uuid4(), **claims)

    response = client.get("/documents", headers={"Authorization": f"Bearer {token}"})

    assert response.status_code == 401


@pytest.mark.parametrize(
    ("claim", "offset", "status_code"),
    [
        ("iat", timedelta(seconds=5), 200),
        ("iat", timedelta(minutes=5), 401),
        ("exp", -timedelta(seconds=5), 200),
        ("exp", -timedelta(minutes=5), 401),
    ],
)
def test_token_clock_skew_is_tolerated_only_briefly(client, create_user, signing_key, claim, offset, status_code):
    user_id, _ = create_user()
    token = make_token(signing_key, user_id, **{claim: datetime.now(UTC) + offset})

    response = client.get("/documents", headers={"Authorization": f"Bearer {token}"})

    assert response.status_code == status_code
