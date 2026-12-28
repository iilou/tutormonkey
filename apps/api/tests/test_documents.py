from io import BytesIO
from uuid import UUID

import pytest
from botocore.exceptions import ClientError
from pypdf import PdfWriter
from sqlalchemy import text

from app.core import queue, storage
from app.features.documents import uploads
from app.features.documents.file_check import InvalidFile, check_file
from tests.pdfs import drop_page, text_stream
from tests.pdfs import make_pdf as pages_pdf


def make_pdf() -> bytes:
    writer = PdfWriter()
    writer.add_blank_page(width=200, height=200)
    output = BytesIO()
    writer.write(output)
    return output.getvalue()


@pytest.mark.parametrize("title", ["notes.txt", "notes.md", "essay.docx", "photo.png", "no-extension"])
def test_only_pdf_and_powerpoint_uploads_can_start(client, create_user, fake_storage, title):
    _, headers = create_user()

    response = client.post("/documents/uploads", json={"title": title, "file_size": 5}, headers=headers)

    assert response.status_code == 422
    assert response.json()["detail"] == "Upload a PDF or a PowerPoint (.pptx) file."
    assert client.get("/documents", headers=headers).json() == []


def test_a_text_file_renamed_to_pdf_is_refused(client, create_user, fake_storage):
    _, headers = create_user()
    content = b"Just some text."
    started = client.post("/documents/uploads", json={"title": "a.pdf", "file_size": len(content)}, headers=headers)
    storage_key = started.json()["upload_url"].removeprefix("https://upload.test/")
    fake_storage[storage_key] = content

    response = client.post(f"/documents/{started.json()['document_id']}/complete", headers=headers)

    assert response.status_code == 422
    assert response.json()["detail"] == "The file is not a readable PDF."


def test_upload_pdf(client, create_user, upload_document):
    _, headers = create_user()

    document = upload_document(headers, title="paper.pdf", content=make_pdf())

    assert document["upload_status"] == "available"
    assert document["file_type"] == "pdf"
    assert document["index_status"] == "queued"


@pytest.mark.parametrize(
    "damage",
    [
        lambda pdf: b"\r\n\r\n" + pdf,
        lambda pdf: pdf.replace(b"startxref\n", b"startxref\n9"),
        lambda pdf: drop_page(pdf, 1),
    ],
    ids=["bytes-before-header", "wrong-startxref", "damaged-page"],
)
def test_pdfs_other_readers_open_are_accepted(client, create_user, upload_document, damage):
    _, headers = create_user()

    document = upload_document(headers, content=damage(pages_pdf([text_stream("One"), text_stream("Two")])))

    assert document["upload_status"] == "available"


def test_a_pdf_that_needs_a_password_is_refused():
    writer = PdfWriter()
    writer.add_blank_page(width=200, height=200)
    writer.encrypt("secret", algorithm="RC4-128")
    output = BytesIO()
    writer.write(output)

    with pytest.raises(InvalidFile, match="Encrypted PDFs are not supported."):
        check_file(output.getvalue(), "locked.pdf")


def test_finishing_an_upload_twice_at_once_indexes_it_once(
    client, create_user, upload_document, fake_queue, session, monkeypatch
):
    _, headers = create_user()
    real_check = uploads.check_file

    def check_while_another_request_finishes(data, title):
        other_request = session.get_bind()
        other_request.execute(text("update documents set upload_status = 'available', index_status = 'processing'"))
        return real_check(data, title)

    monkeypatch.setattr(uploads, "check_file", check_while_another_request_finishes)

    document = upload_document(headers)

    assert (document["upload_status"], document["index_status"]) == ("available", "processing")
    assert fake_queue.sent == []


def test_a_storage_failure_still_deletes_the_document(client, create_user, upload_document, monkeypatch, caplog):
    _, headers = create_user()
    document = upload_document(headers)

    def broken_delete(key):
        raise storage.StorageError()

    monkeypatch.setattr(storage, "delete_file", broken_delete)

    response = client.delete(f"/documents/{document['id']}?confirm_emptied=true", headers=headers)

    assert response.status_code == 204
    assert client.get("/documents", headers=headers).json() == []
    assert document["id"] in caplog.text


def test_upload_too_large_is_rejected(client, create_user, fake_storage):
    _, headers = create_user()

    response = client.post("/documents/uploads", json={"title": "big.pdf", "file_size": 10**9}, headers=headers)

    assert response.status_code == 413


def test_complete_before_file_arrives(client, create_user, fake_storage):
    _, headers = create_user()
    started = client.post("/documents/uploads", json={"title": "a.pdf", "file_size": 5}, headers=headers).json()

    response = client.post(f"/documents/{started['document_id']}/complete", headers=headers)

    assert response.status_code == 409
    document = client.get(f"/documents/{started['document_id']}", headers=headers).json()
    assert document["upload_status"] == "pending"


def test_an_invalid_file_is_removed(client, create_user, fake_storage):
    _, headers = create_user()
    content = b"not really a pdf"
    started = client.post("/documents/uploads", json={"title": "fake.pdf", "file_size": len(content)}, headers=headers)
    storage_key = started.json()["upload_url"].removeprefix("https://upload.test/")
    fake_storage[storage_key] = content

    response = client.post(f"/documents/{started.json()['document_id']}/complete", headers=headers)

    assert response.status_code == 422
    assert client.get(f"/documents/{started.json()['document_id']}", headers=headers).status_code == 404
    assert fake_storage == {}


def test_other_users_cannot_see_a_document(client, create_user, upload_document):
    _, owner_headers = create_user()
    _, stranger_headers = create_user()
    document = upload_document(owner_headers)

    assert client.get(f"/documents/{document['id']}", headers=stranger_headers).status_code == 404
    assert client.get(f"/documents/{document['id']}/content-url", headers=stranger_headers).status_code == 404
    assert client.delete(f"/documents/{document['id']}", headers=stranger_headers).status_code == 404
    assert client.get("/documents", headers=stranger_headers).json() == []


def test_rename_changes_only_the_display_name(client, create_user, upload_document):
    _, headers = create_user()
    document = upload_document(headers, title="notes.pdf")

    response = client.patch(f"/documents/{document['id']}", json={"display_name": "  Week 3  "}, headers=headers)

    assert response.status_code == 200
    assert response.json()["display_name"] == "Week 3"
    assert response.json()["title"] == "notes.pdf"
    listed = client.get("/documents", headers=headers).json()
    assert [item["display_name"] for item in listed] == ["Week 3"]


def test_new_documents_start_with_their_file_name(client, create_user, upload_document):
    _, headers = create_user()

    document = upload_document(headers, title="paper.pdf")

    assert document["display_name"] == "paper.pdf"


@pytest.mark.parametrize("display_name", ["", "   ", "a" * 256, "bad\nname", "tab\tname"])
def test_invalid_display_names_are_rejected(client, create_user, upload_document, display_name):
    _, headers = create_user()
    document = upload_document(headers)

    response = client.patch(f"/documents/{document['id']}", json={"display_name": display_name}, headers=headers)

    assert response.status_code == 422
    unchanged = client.get(f"/documents/{document['id']}", headers=headers).json()
    assert unchanged["display_name"] == "notes.pdf"


def test_renaming_a_pending_upload_keeps_the_file_type_check(client, create_user, fake_storage):
    _, headers = create_user()
    content = make_pdf()
    upload = {"title": "paper.pdf", "file_size": len(content)}
    started = client.post("/documents/uploads", json=upload, headers=headers).json()
    document_id = started["document_id"]
    fake_storage[started["upload_url"].removeprefix("https://upload.test/")] = content

    renamed = client.patch(f"/documents/{document_id}", json={"display_name": "notes.pdf"}, headers=headers)
    completed = client.post(f"/documents/{document_id}/complete", headers=headers)

    assert renamed.status_code == 200
    assert completed.json()["file_type"] == "pdf"
    assert completed.json()["display_name"] == "notes.pdf"


def test_other_users_cannot_rename_a_document(client, create_user, upload_document):
    _, owner_headers = create_user()
    _, stranger_headers = create_user()
    document = upload_document(owner_headers)

    rename = {"display_name": "Mine now"}
    response = client.patch(f"/documents/{document['id']}", json=rename, headers=stranger_headers)

    assert response.status_code == 404
    unchanged = client.get(f"/documents/{document['id']}", headers=owner_headers).json()
    assert unchanged["display_name"] == "notes.pdf"


def test_content_url(client, create_user, upload_document):
    _, headers = create_user()
    document = upload_document(headers)

    response = client.get(f"/documents/{document['id']}/content-url", headers=headers)

    assert response.status_code == 200
    assert response.json()["content_url"].startswith("https://download.test/documents/")


def test_completed_upload_sends_an_index_job(client, create_user, upload_document, fake_queue):
    _, headers = create_user()

    document = upload_document(headers)

    assert fake_queue.sent == [UUID(document["id"])]


def test_upload_still_succeeds_when_the_send_fails(client, create_user, upload_document, monkeypatch, test_settings):
    monkeypatch.setattr(test_settings, "indexing_queue_url", "https://sqs.test/q")
    monkeypatch.setattr(queue, "client", FailingQueueClient())
    _, headers = create_user()

    document = upload_document(headers)

    assert document["index_status"] == "queued"


@pytest.mark.parametrize("status", ["queued", "processing"])
def test_documents_being_indexed_cannot_be_reindexed(client, create_user, upload_document, session, status):
    _, headers = create_user()
    document = upload_document(headers)
    set_index_status(session, document["id"], status)
    move_index_updated_at(session, document["id"], minutes_ago=1)

    response = client.post(f"/documents/{document['id']}/index/retry", headers=headers)

    assert response.status_code == 409


@pytest.mark.parametrize("status", ["queued", "processing"])
def test_stuck_documents_can_be_reindexed(client, create_user, upload_document, session, fake_queue, status):
    _, headers = create_user()
    document = upload_document(headers)
    set_index_status(session, document["id"], status)
    move_index_updated_at(session, document["id"], minutes_ago=6)

    response = client.post(f"/documents/{document['id']}/index/retry", headers=headers)

    assert response.status_code == 200
    assert response.json()["index_status"] == "queued"
    assert fake_queue.sent[-1] == UUID(document["id"])


def test_retrying_a_stuck_queued_document_restarts_its_clock(client, create_user, upload_document, session, fake_queue):
    _, headers = create_user()
    document = upload_document(headers)
    move_index_updated_at(session, document["id"], minutes_ago=6)

    client.post(f"/documents/{document['id']}/index/retry", headers=headers)

    is_fresh = session.scalar(
        text("select index_updated_at = now() from documents where id = :id"),
        {"id": document["id"]},
    )
    assert is_fresh is True
    second_retry = client.post(f"/documents/{document['id']}/index/retry", headers=headers)
    assert second_retry.status_code == 409


def test_reindexing_resets_attempts(client, create_user, upload_document, session, fake_queue):
    _, headers = create_user()
    document = upload_document(headers)
    set_index_status(session, document["id"], "failed")
    session.execute(text("update documents set index_attempts = 3 where id = :id"), {"id": document["id"]})
    session.commit()

    response = client.post(f"/documents/{document['id']}/index/retry", headers=headers)

    assert response.status_code == 200
    attempts = session.scalar(text("select index_attempts from documents where id = :id"), {"id": document["id"]})
    assert attempts == 0


@pytest.mark.parametrize("status", ["ready", "failed"])
def test_ready_and_failed_documents_can_be_reindexed(client, create_user, upload_document, session, status):
    _, headers = create_user()
    document = upload_document(headers)
    set_index_status(session, document["id"], status)

    response = client.post(f"/documents/{document['id']}/index/retry", headers=headers)

    assert response.status_code == 200
    assert response.json()["index_status"] == "queued"
    assert response.json()["index_error"] is None


def test_other_users_cannot_reindex_a_document(client, create_user, upload_document, session, fake_queue):
    _, owner_headers = create_user()
    _, stranger_headers = create_user()
    document = upload_document(owner_headers)
    set_index_status(session, document["id"], "ready")

    response = client.post(f"/documents/{document['id']}/index/retry", headers=stranger_headers)

    assert response.status_code == 404
    assert fake_queue.sent == [UUID(document["id"])]
    owner_view = client.get(f"/documents/{document['id']}", headers=owner_headers).json()
    assert owner_view["index_status"] == "ready"


def set_index_status(session, document_id: str, status: str) -> None:
    session.execute(
        text("update documents set index_status = :status, index_error = 'x' where id = :id"),
        {"status": status, "id": document_id},
    )
    session.commit()


def move_index_updated_at(session, document_id: str, minutes_ago: int) -> None:
    session.execute(
        text("update documents set index_updated_at = now() - make_interval(mins => :minutes) where id = :id"),
        {"minutes": minutes_ago, "id": document_id},
    )
    session.commit()


class FailingQueueClient:
    def send_message(self, **arguments) -> dict:
        raise ClientError({"Error": {"Code": "InternalError"}}, "SendMessage")


def test_delete_document_removes_file_and_row(client, create_user, upload_document, fake_storage):
    _, headers = create_user()
    document = upload_document(headers)
    client.post("/conversations", json={"title": "Chat"}, headers=headers)

    response = client.delete(f"/documents/{document['id']}?confirm_emptied=true", headers=headers)

    assert response.status_code == 204
    assert fake_storage == {}
    assert client.get(f"/documents/{document['id']}", headers=headers).status_code == 404
