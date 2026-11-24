from datetime import UTC, datetime, timedelta
from uuid import uuid4

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from jwt.exceptions import PyJWKClientConnectionError

USER_ID = str(uuid4())


@pytest.mark.anyio
async def test_session_uses_only_verified_subject(client, sign_token) -> None:
    untrusted_id = str(uuid4())
    response = await client.get(
        "/auth/session",
        params={"user_id": untrusted_id},
        headers={"Authorization": f"Bearer {sign_token(USER_ID)}", "X-User-ID": untrusted_id},
    )
    assert response.status_code == 200
    assert response.json() == {"user_id": USER_ID}
    assert response.headers["Cache-Control"] == "private, no-store"


@pytest.mark.anyio
@pytest.mark.parametrize("case", [
    "missing", "malformed", "bad-signature", "unknown-key", "expired",
    "wrong-issuer", "wrong-audience", "wrong-role", "bad-subject", "no-subject",
    "symmetric-algorithm",
])
async def test_session_rejects_invalid_credentials(client, sign_token, case: str) -> None:
    claims = {
        "expired": {"exp": datetime.now(UTC) - timedelta(minutes=1)},
        "wrong-issuer": {"iss": "https://another-project.example/auth/v1"},
        "wrong-audience": {"aud": "another-audience"},
        "wrong-role": {"role": "service_role"},
        "bad-subject": {"sub": "not-a-uuid"},
        "no-subject": {"sub": None},
    }
    if case == "missing":
        token = None
    elif case == "malformed":
        token = "malformed"
    elif case == "bad-signature":
        token = sign_token(USER_ID, key=ec.generate_private_key(ec.SECP256R1()))
    elif case == "unknown-key":
        token = sign_token(USER_ID, kid="unknown-key")
    elif case == "symmetric-algorithm":
        token = jwt.encode({"sub": USER_ID}, b"x" * 32, algorithm="HS256", headers={"kid": "test-key"})
    else:
        token = sign_token(USER_ID, claims[case])
    headers = {"Authorization": f"Bearer {token}"} if token is not None else {}
    response = await client.get("/auth/session", headers=headers)
    assert response.status_code == 401
    assert response.headers["WWW-Authenticate"].startswith("Bearer")
    assert "user_id" not in response.json()


@pytest.mark.anyio
async def test_session_fails_closed_when_signing_keys_unavailable(
    api, client, sign_token, monkeypatch: pytest.MonkeyPatch,
) -> None:
    def fail_to_fetch():
        raise PyJWKClientConnectionError("Test outage")

    monkeypatch.setattr(api.state.token_verifier.jwks, "fetch_data", fail_to_fetch)
    response = await client.get(
        "/auth/session", headers={"Authorization": f"Bearer {sign_token(USER_ID)}"},
    )
    assert response.status_code == 503
    assert response.json() == {
        "code": "service_unavailable", "detail": "Authentication unavailable",
    }
