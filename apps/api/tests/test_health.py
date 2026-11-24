import pytest
from httpx import ASGITransport, AsyncClient
from pydantic import ValidationError

from app.main import create_app


@pytest.mark.anyio
@pytest.mark.parametrize("anyio_backend", ["asyncio"])
async def test_health_with_docs_disabled(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("TUTORMONKEY_API_DOCS_ENABLED", "false")

    transport = ASGITransport(app=create_app())
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.get("/health")
        schema = await client.get("/openapi.json")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
    assert schema.status_code == 404


def test_invalid_configuration_prevents_startup(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("TUTORMONKEY_API_DOCS_ENABLED", "invalid")

    with pytest.raises(ValidationError, match="docs_enabled"):
        create_app()
