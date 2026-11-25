from uuid import uuid4

import pytest


@pytest.mark.anyio
async def test_models_require_auth_and_are_empty_until_providers_are_configured(client, credentials) -> None:
    assert (await client.get("/models")).status_code == 401
    response = await client.get("/models", headers=credentials(uuid4()))
    assert response.status_code == 200
    assert response.json() == []
    assert response.headers["Cache-Control"] == "private, no-store"
