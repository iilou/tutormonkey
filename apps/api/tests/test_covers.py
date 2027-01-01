from io import BytesIO

from PIL import Image
from sqlalchemy import text

from app.core import storage
from app.core.models import Document
from app.features.documents import cover_url
from app.features.indexing import cover
from app.features.indexing.claims import claim_next_document
from app.features.indexing.cover import COVER_WIDTH, render_first_page
from app.features.indexing.processing import process_document
from app.features.indexing.service import index_document
from tests.courses import add_course
from tests.decks import make_deck
from tests.fakes import FakeEmbedder, fake_indexing_ai
from tests.pdfs import make_pdf, text_stream


def add_document(session, user_id, file_type: str, data: bytes, fake_storage) -> Document:
    storage_key = f"documents/{user_id}/{file_type}"
    fake_storage[storage_key] = data
    document = Document(
        user_id=user_id,
        course_id=add_course(session, user_id),
        title=f"file.{file_type}",
        display_name=f"file.{file_type}",
        file_type=file_type,
        file_size=len(data),
        storage_key=storage_key,
        upload_status="available",
        index_status="queued",
    )
    session.add(document)
    session.commit()
    return document


def set_cover_key(session, document_id: str, cover_key: str) -> None:
    session.execute(text("update documents set cover_key = :key where id = :id"), {"key": cover_key, "id": document_id})
    session.commit()


def test_first_page_renders_as_a_small_webp():
    data = make_pdf([text_stream("Cover page"), text_stream("Second page")])

    image = Image.open(BytesIO(render_first_page(data)))

    assert image.format == "WEBP"
    assert image.width == COVER_WIDTH
    assert image.height > image.width


def test_indexing_a_pdf_saves_its_cover(session, create_user, fake_storage):
    user_id, _ = create_user()
    add_document(session, user_id, "pdf", make_pdf([text_stream("Deep learning")]), fake_storage)

    document = claim_next_document(session)
    index_document(session, document, fake_indexing_ai(FakeEmbedder()))

    assert document.index_status == "ready"
    assert document.cover_key == f"covers/{user_id}/{document.id}.webp"
    assert fake_storage[document.cover_key][8:12] == b"WEBP"


def test_slides_get_no_cover(session, create_user, fake_storage):
    user_id, _ = create_user()
    add_document(session, user_id, "slides", make_deck([("Hello", None)]), fake_storage)

    document = claim_next_document(session)
    index_document(session, document, fake_indexing_ai(FakeEmbedder()))

    assert document.index_status == "ready"
    assert document.cover_key is None


def test_a_cover_that_fails_does_not_fail_indexing(session, create_user, fake_storage, monkeypatch):
    def broken_render(data: bytes) -> bytes:
        raise RuntimeError("render failed")

    monkeypatch.setitem(cover.COVER_RENDERERS, "pdf", broken_render)
    user_id, _ = create_user()
    add_document(session, user_id, "pdf", make_pdf([text_stream("Deep learning")]), fake_storage)

    document = claim_next_document(session)
    index_document(session, document, fake_indexing_ai(FakeEmbedder()))

    assert document.index_status == "ready"
    assert document.cover_key is None


def test_documents_without_a_cover_have_no_cover_url(client, create_user, upload_document):
    _, headers = create_user()
    document = upload_document(headers)

    assert document["cover_url"] is None
    assert "cover_key" not in document


def test_owner_gets_a_signed_cover_url(client, create_user, upload_document, session):
    user_id, headers = create_user()
    document = upload_document(headers)
    set_cover_key(session, document["id"], f"covers/{user_id}/{document['id']}.webp")

    listed = client.get("/documents", headers=headers).json()
    fetched = client.get(f"/documents/{document['id']}", headers=headers).json()

    expected = f"https://download.test/covers/{user_id}/{document['id']}.webp"
    assert listed[0]["cover_url"] == expected
    assert fetched["cover_url"] == expected


def test_a_cover_url_stays_the_same_for_half_an_hour(monkeypatch):
    signed = []

    def sign(key, expires_in):
        signed.append((key, expires_in))
        return f"https://download.test/{key}?signature={len(signed)}"

    monkeypatch.setattr(storage, "sign_download_url", sign)
    cover_url.sign_once.cache_clear()
    urls = []
    for seconds in (1800 * 1000, 1800 * 1000 + 1799, 1800 * 1001):
        monkeypatch.setattr(cover_url.time, "time", lambda seconds=seconds: seconds)
        urls.append(cover_url.sign_cover_url("covers/a.webp"))
    cover_url.sign_once.cache_clear()

    assert urls[0] == urls[1]
    assert urls[1] != urls[2]
    assert signed == [("covers/a.webp", 3600)] * 2


def test_other_users_cannot_get_a_cover_url(client, create_user, upload_document, session):
    owner_id, owner_headers = create_user()
    _, stranger_headers = create_user()
    document = upload_document(owner_headers)
    set_cover_key(session, document["id"], f"covers/{owner_id}/{document['id']}.webp")

    assert client.get(f"/documents/{document['id']}", headers=stranger_headers).status_code == 404
    assert client.get("/documents", headers=stranger_headers).json() == []


def test_deleting_a_document_deletes_its_cover(client, create_user, upload_document, session, fake_storage):
    user_id, headers = create_user()
    document = upload_document(headers)
    cover_key = f"covers/{user_id}/{document['id']}.webp"
    fake_storage[cover_key] = b"cover"
    set_cover_key(session, document["id"], cover_key)

    response = client.delete(f"/documents/{document['id']}?confirm_emptied=true", headers=headers)

    assert response.status_code == 204
    assert fake_storage == {}


def test_a_cover_saved_while_its_document_is_deleted_is_removed(
    client, create_user, upload_document, session, fake_storage
):
    user_id, headers = create_user()
    document = upload_document(headers)
    fake_storage[f"covers/{user_id}/{document['id']}.webp"] = b"cover"

    client.delete(f"/documents/{document['id']}?confirm_emptied=true", headers=headers)

    assert fake_storage == {}


def test_a_document_deleted_during_embedding_leaves_no_files(session, create_user, fake_storage):
    class DeletingEmbedder(FakeEmbedder):
        def embed_documents(self, texts):
            session.execute(text("delete from documents where id = :id"), {"id": document_id})
            session.commit()
            return super().embed_documents(texts)

    user_id, _ = create_user()
    document_id = add_document(session, user_id, "pdf", make_pdf([text_stream("Deep learning")]), fake_storage).id
    fake_storage_before = set(fake_storage)

    process_document(session, claim_next_document(session), fake_indexing_ai(DeletingEmbedder()))

    assert set(fake_storage) == fake_storage_before
    assert session.get(Document, document_id) is None
