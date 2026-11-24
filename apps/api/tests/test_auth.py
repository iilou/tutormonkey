from datetime import UTC, datetime, timedelta
from uuid import uuid4

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from httpx import ASGITransport, AsyncClient
from jwt.algorithms import ECAlgorithm
from jwt.exceptions import PyJWKClientConnectionError

from app.main import create_app

ISSUER = "https://project.example/auth/v1"
KEY_ID = "test-key"
USER_ID = str(uuid4())
PRIVATE_KEY = ec.generate_private_key(ec.SECP256R1())


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


@pytest.fixture
def api(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("SUPABASE_URL", "https://project.example")
    app = create_app()
    public_key = ECAlgorithm.to_jwk(PRIVATE_KEY.public_key(), as_dict=True)
    public_key.update(kid=KEY_ID, alg="ES256", use="sig")
    monkeypatch.setattr(
        app.state.token_verifier.jwks, "fetch_data", lambda: {"keys": [public_key]}
    )
    return app


def make_token(changes: dict | None = None, *, key=PRIVATE_KEY, kid=KEY_ID) -> str:
    now = datetime.now(UTC)
    claims = {
        "sub": USER_ID,
        "iss": ISSUER,
        "aud": "authenticated",
        "role": "authenticated",
        "iat": now - timedelta(seconds=10),
        "exp": now + timedelta(minutes=5),
    }
    claims.update(changes or {})
    return jwt.encode(claims, key, algorithm="ES256", headers={"kid": kid})


@pytest.mark.anyio
async def test_session_uses_only_verified_subject(api) -> None:
    transport = ASGITransport(app=api)
    untrusted_id = str(uuid4())
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.get(
            "/auth/session",
            params={"user_id": untrusted_id},
            headers={"Authorization": f"Bearer {make_token()}", "X-User-ID": untrusted_id},
        )
    assert response.status_code == 200
    assert response.json() == {"user_id": USER_ID}
    assert response.headers["Cache-Control"] == "private, no-store"


@pytest.mark.anyio
@pytest.mark.parametrize(
    "token",
    [
        None,
        "malformed",
        make_token(key=ec.generate_private_key(ec.SECP256R1())),
        make_token(kid="unknown-key"),
        make_token({"exp": datetime.now(UTC) - timedelta(minutes=1)}),
        make_token({"iss": "https://another-project.example/auth/v1"}),
        make_token({"aud": "another-audience"}),
        make_token({"role": "service_role"}),
        make_token({"sub": "not-a-uuid"}),
        make_token({"sub": None}),
        jwt.encode({"sub": USER_ID}, b"x" * 32, algorithm="HS256", headers={"kid": KEY_ID}),
    ],
    ids=[
        "missing", "malformed", "bad-signature", "unknown-key", "expired",
        "wrong-issuer", "wrong-audience", "wrong-role", "bad-subject", "no-subject",
        "symmetric-algorithm",
    ],
)
async def test_session_rejects_invalid_credentials(api, token: str | None) -> None:
    headers = {"Authorization": f"Bearer {token}"} if token is not None else {}
    transport = ASGITransport(app=api)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.get("/auth/session", headers=headers)
    assert response.status_code == 401
    assert response.headers["WWW-Authenticate"].startswith("Bearer")
    assert "user_id" not in response.json()


@pytest.mark.anyio
async def test_session_fails_closed_when_signing_keys_unavailable(
    api, monkeypatch: pytest.MonkeyPatch,
) -> None:
    def fail_to_fetch():
        raise PyJWKClientConnectionError("Test outage")

    monkeypatch.setattr(api.state.token_verifier.jwks, "fetch_data", fail_to_fetch)
    transport = ASGITransport(app=api)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.get(
            "/auth/session", headers={"Authorization": f"Bearer {make_token()}"},
        )
    assert response.status_code == 503
    assert response.json() == {
        "code": "service_unavailable", "detail": "Authentication unavailable",
    }
