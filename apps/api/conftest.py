import os
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import UUID, uuid4

TEST_DATABASE_URL = os.environ.get(
    "TEST_DATABASE_URL",
    "postgresql://postgres:postgres@localhost:54329/tutormonkey_test",
)
os.environ.update(
    {
        "ENVIRONMENT": "development",
        "NEON_AUTH_BASE_URL": "https://test-project.neonauth.example.com/neondb/auth",
        "DATABASE_URL": TEST_DATABASE_URL,
        "R2_ACCOUNT_ID": "test-account",
        "R2_ACCESS_KEY_ID": "test-key",
        "R2_SECRET_ACCESS_KEY": "test-secret",
        "R2_BUCKET_NAME": "test-bucket",
        "TRACING_ENABLED": "false",
    }
)

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ed25519
from fastapi.testclient import TestClient
from langfuse import Langfuse
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter
from pydantic import SecretStr
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session, sessionmaker

from app.core import auth, db, rate_limit, storage, tracing
from app.core.config import settings
from app.features.chat import rerank, rewrite, search, service
from app.main import app
from evals.loaders import golden as dataset
from tests.fakes import FakeChatProvider, FakeEmbedder, FakeLangfuseDatasets, FakeReranker

MIGRATIONS = Path(__file__).resolve().parents[2] / "supabase" / "migrations"

NEON_AUTH_SETUP = """
    create schema neon_auth;
    create table neon_auth."user" (id uuid primary key default gen_random_uuid(), email text, name text);
    create function public.copy_old_user() returns trigger language plpgsql as $$
    begin
        insert into neon_auth."user" (id, email) values (new.id, new.email);
        return new;
    end;
    $$;
    create trigger copy_old_user before insert on auth.users
        for each row execute function public.copy_old_user();
"""

SUPABASE_TEST_SETUP = """
    create schema auth;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb);
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin;
"""


@pytest.fixture(scope="session")
def database_engine():
    url = make_url(TEST_DATABASE_URL).set(drivername="postgresql+psycopg")
    if url.host not in ("localhost", "127.0.0.1") or url.database != "tutormonkey_test":
        pytest.fail("TEST_DATABASE_URL must point at a local database named tutormonkey_test.")

    admin_engine = create_engine(url.set(database="postgres"), isolation_level="AUTOCOMMIT")
    try:
        with admin_engine.connect() as connection:
            connection.execute(text("drop database if exists tutormonkey_test with (force)"))
            connection.execute(text("create database tutormonkey_test"))
            connection.execute(text("drop role if exists anon, authenticated, service_role"))
    except Exception as error:
        is_ci = os.environ.get("CI") == "true"
        if is_ci:
            pytest.fail(f"CI needs the test database: {error}")
        pytest.skip(f"No test database available: {error}")
    finally:
        admin_engine.dispose()

    engine = create_engine(url)
    with engine.begin() as connection:
        connection.exec_driver_sql(SUPABASE_TEST_SETUP)
        connection.exec_driver_sql(NEON_AUTH_SETUP)
        for migration in sorted(MIGRATIONS.glob("*.sql")):
            connection.exec_driver_sql(migration.read_text(encoding="utf-8"))
        connection.exec_driver_sql("alter database tutormonkey_test set search_path = public, extensions")
    engine.dispose()

    engine = create_engine(url)
    yield engine
    engine.dispose()


MIGRATION_DATABASE = "tutormonkey_migration_test"
AUTH_SETUP = """
    create schema auth;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb);
"""


@pytest.fixture
def schema_before(database_engine):
    url = make_url(TEST_DATABASE_URL).set(drivername="postgresql+psycopg")
    admin_engine = create_engine(url.set(database="postgres"), isolation_level="AUTOCOMMIT")
    engines = []

    def build(first_new_migration: str):
        with admin_engine.connect() as connection:
            connection.execute(text(f"drop database if exists {MIGRATION_DATABASE} with (force)"))
            connection.execute(text(f"create database {MIGRATION_DATABASE}"))

        engine = create_engine(url.set(database=MIGRATION_DATABASE))
        engines.append(engine)
        migrations = sorted(MIGRATIONS.glob("*.sql"))
        old_migrations = [migration for migration in migrations if migration.name < first_new_migration]
        new_migrations = [migration for migration in migrations if migration.name >= first_new_migration]
        with engine.begin() as connection:
            connection.exec_driver_sql("set search_path = public, extensions")
            connection.exec_driver_sql(AUTH_SETUP)
            connection.exec_driver_sql(NEON_AUTH_SETUP)
            for migration in old_migrations:
                connection.exec_driver_sql(migration.read_text(encoding="utf-8"))
        return engine, new_migrations

    yield build

    for engine in engines:
        engine.dispose()
    with admin_engine.connect() as connection:
        connection.execute(text(f"drop database if exists {MIGRATION_DATABASE} with (force)"))
    admin_engine.dispose()


@pytest.fixture
def session(database_engine, monkeypatch) -> Iterator[Session]:
    connection = database_engine.connect()
    transaction = connection.begin()
    test_sessions = sessionmaker(bind=connection, join_transaction_mode="create_savepoint")
    monkeypatch.setattr(db, "SessionLocal", test_sessions)

    with test_sessions() as test_session:
        yield test_session

    transaction.rollback()
    connection.close()


@pytest.fixture(scope="session")
def span_exporter() -> InMemorySpanExporter:
    return InMemorySpanExporter()


@pytest.fixture(scope="session", autouse=True)
def langfuse_client(span_exporter) -> Langfuse:
    return Langfuse(
        public_key="pk-lf-test",
        secret_key="sk-lf-test",
        base_url="http://127.0.0.1:9",
        span_exporter=span_exporter,
        tracer_provider=TracerProvider(),
    )


@pytest.fixture(autouse=True)
def test_settings(monkeypatch, tmp_path, langfuse_client):
    monkeypatch.setattr(tracing, "start_tracing", lambda: langfuse_client)
    monkeypatch.setattr(settings, "environment", "development")
    monkeypatch.setattr(settings, "openai_api_key", None)
    monkeypatch.setattr(settings, "anthropic_api_key", None)
    monkeypatch.setattr(settings, "voyage_api_key", None)
    monkeypatch.setattr(settings, "openrouter_api_key", None)
    monkeypatch.setattr(settings, "global_daily_limit_usd", 0)
    monkeypatch.setattr(settings, "personal_credits_enabled", True)
    monkeypatch.setattr(settings, "embedding_provider", "voyage")
    monkeypatch.setattr(settings, "rerank_provider", "voyage")
    monkeypatch.setattr(settings, "library_search_enabled", True)
    monkeypatch.setattr(settings, "upload_max_bytes", 1024 * 1024)
    rate_limit.forget_recent_requests()
    return settings


@pytest.fixture
def client(session) -> TestClient:
    return TestClient(app)


@pytest.fixture
def signing_key(monkeypatch):
    private_key = ed25519.Ed25519PrivateKey.generate()
    public_key = jwt.PyJWK.from_dict(
        {**jwt.algorithms.OKPAlgorithm.to_jwk(private_key.public_key(), as_dict=True), "alg": "EdDSA"}
    )
    monkeypatch.setattr(auth.signing_keys, "get_signing_key_from_jwt", lambda token: public_key)
    return private_key


def make_token(private_key, user_id: UUID, **changes) -> str:
    now = datetime.now(UTC)
    claims = {
        "sub": str(user_id),
        "iss": auth.ISSUER,
        "aud": auth.ISSUER,
        "role": "authenticated",
        "iat": now - timedelta(seconds=10),
        "exp": now + timedelta(minutes=5),
        **changes,
    }
    return jwt.encode(claims, private_key, algorithm="EdDSA", headers={"kid": "test"})


@pytest.fixture
def create_user(session, signing_key):
    def create() -> tuple[UUID, dict]:
        user_id = uuid4()
        session.execute(text('insert into neon_auth."user" (id) values (:id)'), {"id": user_id})
        session.execute(text("insert into profiles (user_id) values (:id)"), {"id": user_id})
        session.commit()
        headers = {"Authorization": f"Bearer {make_token(signing_key, user_id)}"}
        return user_id, headers

    return create


@pytest.fixture
def fake_storage(monkeypatch) -> dict[str, bytes]:
    files: dict[str, bytes] = {}

    def read_file(key: str, max_bytes: int) -> bytes:
        if key not in files:
            raise storage.FileMissing()
        return files[key][: max_bytes + 1]

    monkeypatch.setattr(storage, "sign_upload_url", lambda key, size: f"https://upload.test/{key}")
    monkeypatch.setattr(storage, "sign_download_url", lambda key, expires_in=60: f"https://download.test/{key}")
    monkeypatch.setattr(storage, "read_file", read_file)
    monkeypatch.setattr(storage, "delete_file", lambda key: files.pop(key, None))
    return files


@pytest.fixture
def upload_document(client, fake_storage):
    def upload(headers: dict, title: str = "notes.txt", content: bytes = b"Hello reader.") -> dict:
        started = client.post("/documents/uploads", json={"title": title, "file_size": len(content)}, headers=headers)
        assert started.status_code == 201, started.text
        document_id = started.json()["document_id"]
        storage_key = started.json()["upload_url"].removeprefix("https://upload.test/")
        fake_storage[storage_key] = content

        completed = client.post(f"/documents/{document_id}/complete", headers=headers)
        assert completed.status_code == 200, completed.text
        return completed.json()

    return upload


@pytest.fixture
def fake_ai(monkeypatch):
    def use(
        provider: FakeChatProvider,
        embedder: FakeEmbedder | None = None,
        rewriter: FakeChatProvider | None = None,
        reranker: FakeReranker | None = None,
    ) -> FakeChatProvider:
        rewrite_provider = rewriter or FakeChatProvider(["rewritten query"])
        monkeypatch.setattr(service, "get_chat_provider", lambda model: provider)
        monkeypatch.setattr(rewrite, "get_chat_provider", lambda model: rewrite_provider)
        monkeypatch.setattr(search, "get_embedder", lambda: embedder or FakeEmbedder())
        monkeypatch.setattr(rerank, "get_reranker", lambda: reranker or FakeReranker())
        return provider

    return use


@pytest.fixture
def hosted_dataset(monkeypatch, test_settings) -> FakeLangfuseDatasets:
    monkeypatch.setattr(test_settings, "langfuse_public_key", "pk-lf-test")
    monkeypatch.setattr(test_settings, "langfuse_secret_key", SecretStr("sk-lf-test"))
    langfuse = FakeLangfuseDatasets(exists=False)
    real_sync = dataset.sync_dataset

    def sync_to_fake(client, golden_file: str, rows: list[dict]):
        return real_sync(langfuse, golden_file, rows)

    monkeypatch.setattr(dataset, "sync_dataset", sync_to_fake)
    return langfuse


@pytest.fixture
def spans(langfuse_client, span_exporter):
    langfuse_client.flush()
    span_exporter.clear()

    def finished() -> list:
        langfuse_client.flush()
        return list(span_exporter.get_finished_spans())

    return finished


@pytest.fixture
def conversation(client, create_user, upload_document):
    user_id, headers = create_user()
    document = upload_document(headers, content=b"The mitochondria is the powerhouse of the cell.")
    created = client.post("/conversations", json={"title": "Chat"}, headers=headers)
    return {"id": created.json()["id"], "document": document, "headers": headers, "user_id": user_id}
