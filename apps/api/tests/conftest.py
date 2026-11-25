from collections.abc import Iterator
from os import environ
from pathlib import Path
from uuid import uuid4

from datetime import UTC, datetime, timedelta

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from httpx import ASGITransport, AsyncClient
from jwt.algorithms import ECAlgorithm
from sqlalchemy.engine import Connection, Engine, URL, make_url
from sqlalchemy.orm import sessionmaker

from app.core.database import create_database_engine
from app.main import create_app

ISSUER = "https://project.example/auth/v1"
KEY_ID = "test-key"


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


@pytest.fixture
def signing_key():
    return ec.generate_private_key(ec.SECP256R1())


@pytest.fixture
def sign_token(signing_key):
    def sign(user_id, changes=None, *, key=signing_key, kid=KEY_ID):
        now = datetime.now(UTC)
        claims = {
            "sub": str(user_id), "iss": ISSUER, "aud": "authenticated",
            "role": "authenticated", "iat": now - timedelta(seconds=10),
            "exp": now + timedelta(minutes=5),
        }
        claims.update(changes or {})
        return jwt.encode(claims, key, algorithm="ES256", headers={"kid": kid})

    return sign


@pytest.fixture
def api(monkeypatch, signing_key):
    monkeypatch.setenv("SUPABASE_URL", ISSUER.removesuffix("/auth/v1"))
    monkeypatch.delenv("DATABASE_URL", raising=False)
    app = create_app()
    public_key = ECAlgorithm.to_jwk(signing_key.public_key(), as_dict=True)
    public_key.update(kid=KEY_ID, alg="ES256", use="sig")
    monkeypatch.setattr(
        app.state.token_verifier.jwks, "fetch_data", lambda: {"keys": [public_key]},
    )
    return app


@pytest.fixture
async def client(api):
    async with AsyncClient(transport=ASGITransport(app=api), base_url="http://test") as client:
        yield client


@pytest.fixture
def credentials(sign_token):
    def for_user(user_id):
        return {"Authorization": f"Bearer {sign_token(user_id)}"}

    return for_user


MIGRATIONS = Path(__file__).resolve().parents[3] / "supabase/migrations"


def require_test_database_url() -> URL:
    database_url = environ.get("TEST_DATABASE_URL")
    if not database_url:
        pytest.skip("Set TEST_DATABASE_URL to a disposable PostgreSQL database")

    url = make_url(database_url)
    if (
        url.host not in ("localhost", "127.0.0.1", "::1")
        or url.database != "tutormonkey_test"
        or url.query
    ):
        pytest.fail("TEST_DATABASE_URL must name a local tutormonkey_test database")
    return url


def install_test_schema(connection: Connection) -> None:
    # Reproduce Supabase's managed owner table and default API-role grants.
    connection.exec_driver_sql("""
        create schema auth;
        create table auth.users (id uuid primary key);
        create role anon nologin;
        create role authenticated nologin;
        create role service_role nologin bypassrls;
        alter default privileges grant all on tables
            to anon, authenticated, service_role;
        """)
    for migration in sorted(MIGRATIONS.glob("*.sql")):
        connection.exec_driver_sql(migration.read_text(encoding="utf-8"))


@pytest.fixture
def database() -> Iterator[Connection]:
    engine = create_database_engine(require_test_database_url().render_as_string(hide_password=False))
    try:
        with engine.connect() as connection:
            transaction = connection.begin()
            try:
                install_test_schema(connection)
                yield connection
            finally:
                transaction.rollback()
    finally:
        engine.dispose()


@pytest.fixture
def concurrency_database() -> Iterator[Engine]:
    url = require_test_database_url()
    name = f"tutormonkey_test_{uuid4().hex}"
    admin = create_database_engine(url.render_as_string(hide_password=False))
    engine = create_database_engine(url.set(database=name).render_as_string(hide_password=False))
    try:
        with admin.connect().execution_options(isolation_level="AUTOCOMMIT") as connection:
            connection.exec_driver_sql(f'create database "{name}"')
            installed = False
            try:
                with engine.begin() as setup:
                    install_test_schema(setup)
                installed = True
                yield engine
            finally:
                engine.dispose()
                connection.exec_driver_sql(f'drop database "{name}"')
                if installed:
                    connection.exec_driver_sql("drop role anon, authenticated, service_role")
    finally:
        admin.dispose()


@pytest.fixture
def document_api(api, database):
    sessions = sessionmaker(bind=database, join_transaction_mode="create_savepoint")
    api.state.database_sessions = sessions
    return sessions
