from io import BytesIO
from uuid import uuid4

import pytest
from pypdf import PdfWriter
from sqlalchemy import text
from sqlalchemy.engine import Connection

from app.integrations.r2 import ObjectMissing, StorageUnavailable, UnexpectedObjectSize
from app.models.document import Document


@pytest.mark.anyio
async def test_document_metadata_requires_ownership(database: Connection, document_api, client, credentials) -> None:
    sessions = document_api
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
    database: Connection, document_api, api, client, credentials,
) -> None:
    storage = FakeStorage()
    api.state.object_storage = storage
    owner, stranger = uuid4(), uuid4()
    database.execute(
        text("insert into auth.users values (:owner), (:stranger)"),
        {"owner": owner, "stranger": stranger},
    )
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
    assert {
        (str(document_id), version, status, attempts)
        for document_id, version, status, attempts in database.execute(text("""
            select job.document_id, idx.version, job.status, job.attempts
            from public.ingestion_jobs as job
            join public.document_indexes as idx on idx.id = job.index_id
        """))
    } == {(text_id, 1, "pending", 0), (pdf_id, 1, "pending", 0)}


@pytest.mark.anyio
async def test_index_status_and_retry_remain_owner_scoped(database, document_api, api, client, credentials):
    api.state.object_storage = FakeStorage()
    owner, other = uuid4(), uuid4()
    database.execute(text("insert into auth.users values (:owner), (:other)"), {"owner": owner, "other": other})
    document = database.scalar(text("""
        insert into public.documents (user_id, title, file_type, file_size, storage_key, upload_status)
        values (:owner, 'Notes', 'text', 5, 'notes', 'available') returning id
    """), {"owner": owner})
    params = {"document": document}
    base = f"/documents/{document}"
    headers = credentials(owner)

    async def status():
        return (await client.get(base, headers=headers)).json()["indexing"]

    assert await status() == {
        "status": "pending", "active": False, "version": None, "error_code": None, "can_retry": False,
    }
    index = database.scalar(text("""
        insert into public.document_indexes (document_id, version, status)
        values (:document, 1, 'ready') returning id
    """), params)
    database.execute(text("""
        update public.documents set active_index_id = :index where id = :document
    """), {**params, "index": index})
    database.execute(text("""
        with replacement as (
            insert into public.document_indexes (document_id, version)
            values (:document, 2) returning id
        )
        insert into public.ingestion_jobs (document_id, index_id, status, lease_expires_at)
        select :document, id, 'processing', now() + interval '1 minute' from replacement
    """), params)
    assert await status() == {
        "status": "processing", "active": True, "version": 2, "error_code": None, "can_retry": False,
    }
    retry = f"{base}/index/retry"
    assert (await client.post(retry, headers=headers, json={"version": 2})).status_code == 409
    assert (await client.get(base, headers=credentials(other))).status_code == 404
    assert (await client.post(retry, headers=credentials(other), json={"version": 2})).status_code == 404
    assert (await client.post(retry, json={"version": 2})).status_code == 401
    database.execute(text("""
        update public.ingestion_jobs set status = 'failed', lease_expires_at = null,
            error_code = 'no_extractable_text' where document_id = :document
    """), params)
    assert (await status())["can_retry"] is False
    assert (await client.post(retry, headers=headers, json={"version": 2})).status_code == 409
    database.execute(text("""
        update public.ingestion_jobs set error_code = 'embedding_unavailable' where document_id = :document
    """), params)
    listing = (await client.get("/documents", headers=headers)).json()
    assert listing[0]["indexing"] == {
        "status": "failed", "active": True, "version": 2,
        "error_code": "embedding_unavailable", "can_retry": True,
    }
    assert (await client.get(f"{base}/content-url", headers=headers)).status_code == 200
    for _ in range(2):
        result = await client.post(retry, headers=headers, json={"version": 2})
        assert result.status_code == 200
        assert result.json() == {
            "status": "pending", "active": True, "version": 3, "error_code": None, "can_retry": False,
        }
    assert database.scalar(text("select active_index_id from public.documents where id = :document"), params) == index
    assert database.scalar(text("select count(*) from public.ingestion_jobs where document_id = :document"), params) == 2


@pytest.mark.anyio
async def test_positions_and_retry_safe_deletion_are_owner_scoped(
    database: Connection, document_api, api, client, credentials,
) -> None:
    sessions = document_api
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
    assert saved.status_code == 204
    assert not saved.content
    assert (await client.get(text_path, headers=requester)).json()["reading_position"] == {"offset": 7}
    saved_pdf = await client.patch(
        f"{pdf_path}/reading-position", headers=requester, json={"page": 2},
    )
    assert saved_pdf.status_code == 204
    assert (await client.get(pdf_path, headers=requester)).json()["reading_position"] == {"page": 2}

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
