from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from io import BytesIO
from os import environ
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from uuid import uuid4

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from httpx import ASGITransport, AsyncClient
from jwt.algorithms import ECAlgorithm
from pydantic import ValidationError
from pypdf import PdfWriter
from sqlalchemy import text
from sqlalchemy.engine import Connection, make_url
from sqlalchemy.exc import IntegrityError, ProgrammingError
from sqlalchemy.orm import sessionmaker

from app.core.database import create_database_engine
from app.integrations.r2 import ObjectMissing, R2Storage, StorageUnavailable, UnexpectedObjectSize
from app.main import create_app
from app.models.document import Document
from app.schemas.document import PdfReadingPosition, TextReadingPosition

MIGRATION = (
    Path(__file__).resolve().parents[3]
    / "supabase/migrations/20261123000000_create_documents.sql"
)


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


@pytest.fixture
def database() -> Iterator[Connection]:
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

    engine = create_database_engine(database_url)
    try:
        with engine.connect() as connection:
            transaction = connection.begin()
            try:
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
                connection.exec_driver_sql(MIGRATION.read_text(encoding="utf-8"))
                yield connection
            finally:
                transaction.rollback()
    finally:
        engine.dispose()


def test_documents_migration_constraints_and_privileges(database: Connection) -> None:
    owner = uuid4()
    database.execute(text("insert into auth.users values (:id)"), {"id": owner})
    assert database.scalar(text("""
        select relrowsecurity from pg_class where oid = 'public.documents'::regclass
        """))
    for role in ("anon", "authenticated", "service_role"):
        for privilege in ("SELECT", "INSERT", "UPDATE", "DELETE"):
            assert not database.scalar(text(
                "select has_table_privilege(:role, 'public.documents', :privilege)"
            ), {"role": role, "privilege": privilege})
    with pytest.raises(ProgrammingError), database.begin_nested():
        database.exec_driver_sql("set local role authenticated")
        database.exec_driver_sql("select id from public.documents")

    insert_document = text("""
        insert into public.documents (user_id, title, file_type, file_size, storage_key)
        values (:owner, 'Example', 'pdf', :size, 'example-key')
        returning id, upload_status
        """)
    with pytest.raises(IntegrityError), database.begin_nested():
        database.execute(insert_document, {"owner": owner, "size": -1})
    with pytest.raises(IntegrityError), database.begin_nested():
        database.execute(insert_document, {"owner": uuid4(), "size": 0})

    document_id, status = database.execute(insert_document, {"owner": owner, "size": 0}).one()
    assert status == "pending"
    with pytest.raises(IntegrityError), database.begin_nested():
        database.execute(insert_document, {"owner": owner, "size": 0})
    with pytest.raises(IntegrityError), database.begin_nested():
        database.execute(text("update public.documents set upload_status = 'unknown'"))
    assert database.scalar(text("""
        update public.documents set updated_at = '2000-01-01Z'
        where id = :id returning updated_at = now()
        """), {"id": document_id})


@pytest.fixture
def document_api(
    database: Connection, monkeypatch: pytest.MonkeyPatch,
):
    issuer = "https://project.example/auth/v1"
    monkeypatch.setenv("SUPABASE_URL", issuer.removesuffix("/auth/v1"))
    monkeypatch.delenv("DATABASE_URL", raising=False)
    api = create_app()
    sessions = sessionmaker(bind=database, join_transaction_mode="create_savepoint")
    api.state.database_sessions = sessions
    key = ec.generate_private_key(ec.SECP256R1())
    public_key = ECAlgorithm.to_jwk(key.public_key(), as_dict=True)
    public_key.update(kid="test-key", alg="ES256", use="sig")
    monkeypatch.setattr(
        api.state.token_verifier.jwks, "fetch_data", lambda: {"keys": [public_key]},
    )

    def credentials(user_id) -> dict[str, str]:
        now = datetime.now(UTC)
        token = jwt.encode(
            {
                "iss": issuer, "sub": str(user_id), "aud": "authenticated",
                "role": "authenticated", "iat": now, "exp": now + timedelta(minutes=5),
            },
            key, algorithm="ES256", headers={"kid": "test-key"},
        )
        return {"Authorization": f"Bearer {token}"}

    return api, sessions, credentials


@pytest.mark.anyio
async def test_document_metadata_requires_ownership(database: Connection, document_api) -> None:
    api, sessions, credentials = document_api
    owner, stranger = uuid4(), uuid4()
    database.execute(
        text("insert into auth.users values (:owner), (:stranger)"),
        {"owner": owner, "stranger": stranger},
    )
    with sessions.begin() as session:
        document = Document(
            user_id=owner, title="Example", file_type="pdf", file_size=42,
            storage_key="private/key", upload_status="available", reading_position={"page": 3},
        )
        deleting = Document(
            user_id=owner, title="Deleting", file_type="text", file_size=0,
            storage_key="private/deleting", upload_status="deleting",
        )
        session.add_all((document, deleting))
        session.flush()
        document_id, deleting_id = document.id, deleting.id

    transport = ASGITransport(app=api)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        owner_response = await client.get(f"/documents/{document_id}", headers=credentials(owner))
        other_response = await client.get(
            f"/documents/{document_id}",
            params={"user_id": str(owner)},
            headers={**credentials(stranger), "X-User-ID": str(owner)},
        )
        missing_response = await client.get(f"/documents/{uuid4()}", headers=credentials(owner))
        deleting_response = await client.get(f"/documents/{deleting_id}", headers=credentials(owner))
        invalid_response = await client.get("/documents/not-a-uuid", headers=credentials(owner))
        no_auth = await client.get(f"/documents/{document_id}")

    assert owner_response.status_code == 200
    result = owner_response.json()
    assert result["id"] == str(document_id)
    assert result["reading_position"] == {"page": 3}
    assert result["file_size"] == 42
    assert result["created_at"].endswith("Z")
    assert result["updated_at"].endswith("Z")
    assert not {"user_id", "storage_key"}.intersection(result)
    assert owner_response.headers["Cache-Control"] == "private, no-store"
    for response in (other_response, missing_response, deleting_response):
        assert response.status_code == 404
        assert response.json() == {"code": "not_found", "detail": "Document not found"}
    assert invalid_response.status_code == 422
    assert invalid_response.json() == {"code": "validation_error", "detail": "Invalid request"}
    assert no_auth.status_code == 401
    assert no_auth.headers["WWW-Authenticate"] == "Bearer"


class FakeStorage:
    def __init__(self) -> None:
        self.keys: dict[str, tuple[int, int]] = {}
        self.objects: dict[str, bytes] = {}
        self.reads = 0
        self.downloads: list[str] = []
        self.deletion_attempts: list[str] = []
        self.deletion_unavailable = False

    def sign_upload(self, key: str, size: int, lifetime: int) -> str:
        self.keys[key] = (size, lifetime)
        return "https://storage.example.test/presigned"

    def read_upload(self, key: str, expected_size: int) -> bytes:
        self.reads += 1
        if key not in self.objects:
            raise ObjectMissing()
        data = self.objects[key]
        if len(data) != expected_size:
            raise UnexpectedObjectSize()
        return data

    def sign_download(self, key: str) -> str:
        self.downloads.append(key)
        return "https://storage.example.test/signed-download"

    def delete(self, key: str) -> None:
        self.deletion_attempts.append(key)
        if self.deletion_unavailable:
            raise StorageUnavailable()
        self.objects.pop(key, None)


def pdf_bytes(*, encrypted: bool = False) -> bytes:
    output = BytesIO()
    writer = PdfWriter()
    writer.add_blank_page(width=595, height=842)
    if encrypted:
        writer.encrypt("fixture-password")
    writer.write(output)
    return output.getvalue()


@pytest.mark.anyio
async def test_uploads_are_owner_scoped_and_only_valid_bytes_become_available(
    database: Connection, document_api,
) -> None:
    api, _, credentials = document_api
    storage = FakeStorage()
    api.state.object_storage = storage
    owner, stranger = uuid4(), uuid4()
    database.execute(
        text("insert into auth.users values (:owner), (:stranger)"),
        {"owner": owner, "stranger": stranger},
    )
    transport = ASGITransport(app=api)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        owner_headers = credentials(owner)
        other_headers = credentials(stranger)
        oversized = await client.post("/documents/uploads", headers=owner_headers, json={
            "title": "large.pdf", "file_size": api.state.settings.upload_max_bytes + 1,
        })
        assert oversized.status_code == 413
        assert storage.keys == {}

        async def authorize(title: str, size: int) -> tuple[str, str]:
            response = await client.post("/documents/uploads", headers=owner_headers, json={
                "title": title, "file_size": size,
            })
            assert response.status_code == 201
            assert response.headers["Cache-Control"] == "private, no-store"
            authorization = response.json()
            assert authorization["headers"]["If-None-Match"] == "*"
            document_id = authorization["document_id"]
            key = f"documents/{owner}/{document_id}"
            assert storage.keys[key] == (size, api.state.settings.upload_url_ttl_seconds)
            return document_id, key

        text_id, text_key = await authorize("notes.md", 5)
        assert (await client.post(f"/documents/{text_id}/complete", headers=other_headers)).status_code == 404
        content_path = f"/documents/{text_id}/content-url"
        assert (await client.get(content_path)).status_code == 401
        assert (await client.get(content_path, headers=other_headers)).status_code == 404
        assert (await client.get(content_path, headers=owner_headers)).status_code == 409
        assert storage.downloads == []
        assert storage.reads == 0
        assert (await client.get("/documents", headers=other_headers)).json() == []
        assert (await client.get("/documents")).status_code == 401
        assert (await client.get("/documents", headers=owner_headers)).json()[0]["upload_status"] == "pending"

        incomplete = await client.post(f"/documents/{text_id}/complete", headers=owner_headers)
        assert incomplete.status_code == 409
        assert "has not reached storage" in incomplete.json()["detail"]
        storage.objects[text_key] = b"Notes"
        completed = await client.post(f"/documents/{text_id}/complete", headers=owner_headers)
        assert completed.status_code == 200
        assert completed.json()["file_type"] == "text"
        assert completed.json()["upload_status"] == "available"
        content = await client.get(content_path, headers=owner_headers)
        assert content.status_code == 200
        assert content.json() == {"content_url": "https://storage.example.test/signed-download"}
        assert content.headers["Cache-Control"] == "private, no-store"
        assert (await client.get(content_path, headers=other_headers)).status_code == 404
        assert storage.downloads == [text_key]
        reads = storage.reads
        assert (await client.post(f"/documents/{text_id}/complete", headers=owner_headers)).json() == completed.json()
        assert storage.reads == reads

        pdf = pdf_bytes()
        pdf_id, pdf_key = await authorize("untitled", len(pdf))
        storage.objects[pdf_key] = pdf
        result = await client.post(f"/documents/{pdf_id}/complete", headers=owner_headers)
        assert result.status_code == 200
        assert result.json()["file_type"] == "pdf"

        for title, data, extra_size in (
            ("encrypted.pdf", pdf_bytes(encrypted=True), 0),
            ("broken.pdf", b"%PDF-invalid", 0),
            ("binary.dat", b"\x00\x01Readable", 0),
            ("wrong-size.txt", b"hello", 1),
        ):
            bad_id, key = await authorize(title, len(data) + extra_size)
            storage.objects[key] = data
            rejected = await client.post(f"/documents/{bad_id}/complete", headers=owner_headers)
            assert rejected.status_code == 422
            failed = await client.get(f"/documents/{bad_id}", headers=owner_headers)
            assert failed.json()["upload_status"] == "failed"
            assert (await client.post(f"/documents/{bad_id}/complete", headers=owner_headers)).status_code == 409

        listed = (await client.get("/documents", headers=owner_headers)).json()
        assert {doc["id"] for doc in listed if doc["upload_status"] == "available"} == {text_id, pdf_id}
        assert all("storage_key" not in doc and "upload_url" not in doc for doc in listed)
        assert (await client.get("/documents", headers=other_headers)).json() == []


def test_r2_put_signature_binds_size_type_and_single_write() -> None:
    r2 = R2Storage("0" * 32, "fixture-key", "fixture-secret", "fixture-bucket")
    encoded = r2.sign_upload("documents/example", 5, 300)
    parsed = urlsplit(encoded)
    query = parse_qs(parsed.query)
    assert query["X-Amz-Expires"] == ["300"]
    assert {"content-length", "content-type", "if-none-match"}.issubset(
        query["X-Amz-SignedHeaders"][0].split(";")
    )
    download_query = parse_qs(urlsplit(r2.sign_download("documents/example")).query)
    assert download_query["X-Amz-Expires"] == ["60"]


@pytest.mark.anyio
async def test_positions_and_retry_safe_deletion_are_owner_scoped(
    database: Connection, document_api,
) -> None:
    api, sessions, credentials = document_api
    storage = FakeStorage()
    api.state.object_storage = storage
    owner, stranger = uuid4(), uuid4()
    database.execute(
        text("insert into auth.users values (:owner), (:stranger)"),
        {"owner": owner, "stranger": stranger},
    )
    store_key = "private/text"
    storage.objects[store_key] = b"some readable text"
    with sessions.begin() as session:
        pdf = Document(user_id=owner, title="PDF", file_type="pdf", file_size=99,
                       storage_key="private/pdf", upload_status="available")
        plain = Document(user_id=owner, title="Text", file_type="text", file_size=18,
                         storage_key=store_key, upload_status="available")
        pending = Document(user_id=owner, title="Pending", file_type="text", file_size=5,
                           storage_key="private/pending", upload_status="pending")
        session.add_all((pdf, plain, pending))
        session.flush()
        pdf_path = f"/documents/{pdf.id}"
        text_path = f"/documents/{plain.id}"
        pending_path = f"/documents/{pending.id}"

    transport = ASGITransport(app=api)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        requester = credentials(owner)
        other = {**credentials(stranger), "X-User-ID": str(owner)}
        patch = f"{text_path}/reading-position"
        assert (await client.patch(patch, headers=other, json={"offset": 2})).status_code == 404
        assert (await client.delete(text_path, headers=other)).status_code == 404
        assert (await client.delete(text_path)).status_code == 401
        assert storage.deletion_attempts == []
        for payload in ({"offset": True}, {"offset": 19}, {"page": 1}, {"offset": 2, "page": 1}):
            assert (await client.patch(patch, headers=requester, json=payload)).status_code == 422
        assert (await client.patch(
            f"{pending_path}/reading-position", headers=requester, json={"offset": 2},
        )).status_code == 409
        saved = await client.patch(patch, headers=requester, json={"offset": 7})
        assert saved.json()["reading_position"] == {"offset": 7}
        assert (await client.get(text_path, headers=requester)).json()["reading_position"] == {"offset": 7}
        saved_pdf = await client.patch(
            f"{pdf_path}/reading-position", headers=requester, json={"page": 2},
        )
        assert saved_pdf.json()["reading_position"] == {"page": 2}

        storage.deletion_unavailable = True
        assert (await client.get(f"{text_path}/content-url", headers=requester)).status_code == 200
        assert (await client.delete(text_path, headers=requester)).status_code == 503
        assert (await client.get(text_path, headers=requester)).status_code == 404
        assert (await client.get(f"{text_path}/content-url", headers=requester)).status_code == 404
        assert (await client.patch(patch, headers=requester, json={"offset": 2})).status_code == 404
        assert [doc["title"] for doc in (await client.get("/documents/deletions", headers=requester)).json()] == ["Text"]
        assert (await client.get("/documents/deletions", headers=other)).json() == []
        assert (await client.delete(text_path, headers=other)).status_code == 404

        storage.deletion_unavailable = False
        deleted = await client.delete(text_path, headers=requester)
        assert deleted.status_code == 204
        assert storage.deletion_attempts == [store_key, store_key]
        assert store_key not in storage.objects
        assert (await client.get("/documents/deletions", headers=requester)).json() == []
        assert (await client.delete(text_path, headers=requester)).status_code == 404
        assert (await client.post(f"{text_path}/complete", headers=requester)).status_code == 404


@pytest.mark.parametrize("model, value", [
    (PdfReadingPosition, {"page": 0}),
    (PdfReadingPosition, {"page": True}),
    (TextReadingPosition, {"offset": -1}),
    (TextReadingPosition, {"offset": "1"}),
])
def test_reading_position_requires_integer_coordinates(model, value) -> None:
    with pytest.raises(ValidationError):
        model.model_validate(value)
