import zipfile
from io import BytesIO

from app.features.documents import file_check
from tests.decks import make_deck


def start_and_complete(client, headers: dict, title: str, content: bytes, fake_storage):
    started = client.post("/documents/uploads", json={"title": title, "file_size": len(content)}, headers=headers)
    assert started.status_code == 201, started.text
    storage_key = started.json()["upload_url"].removeprefix("https://upload.test/")
    fake_storage[storage_key] = content
    return client.post(f"/documents/{started.json()['document_id']}/complete", headers=headers)


def make_zip(files: dict[str, bytes]) -> bytes:
    output = BytesIO()
    with zipfile.ZipFile(output, "w") as archive:
        for name, content in files.items():
            archive.writestr(name, content)
    return output.getvalue()


def test_upload_pptx(client, create_user, upload_document):
    _, headers = create_user()

    document = upload_document(headers, title="Lecture.pptx", content=make_deck([("Hello", None)]))

    assert document["file_type"] == "slides"
    assert document["index_status"] == "queued"


def test_uppercase_extension_is_a_deck(client, create_user, upload_document):
    _, headers = create_user()

    document = upload_document(headers, title="DECK.PPTX", content=make_deck([("Hello", None)]))

    assert document["file_type"] == "slides"


def test_ppt_is_rejected_at_start(client, create_user, fake_storage):
    _, headers = create_user()

    response = client.post("/documents/uploads", json={"title": "old.ppt", "file_size": 100}, headers=headers)

    assert response.status_code == 422
    assert response.json()["detail"] == "Save it as .pptx and upload again."
    assert client.get("/documents", headers=headers).json() == []


def test_text_named_pptx_is_rejected(client, create_user, fake_storage):
    _, headers = create_user()

    response = start_and_complete(client, headers, "notes.pptx", b"just text", fake_storage)

    assert response.status_code == 422
    assert response.json()["detail"] == "The file is not a readable PowerPoint file."


def test_zip_that_is_not_a_deck_is_rejected(client, create_user, fake_storage):
    _, headers = create_user()
    content = make_zip({"a.txt": b"hello"})

    response = start_and_complete(client, headers, "archive.pptx", content, fake_storage)

    assert response.status_code == 422
    assert response.json()["detail"] == "The file is not a readable PowerPoint file."


def test_password_protected_deck_is_rejected(client, create_user, fake_storage):
    _, headers = create_user()
    content = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1" + bytes(504)

    response = start_and_complete(client, headers, "secret.pptx", content, fake_storage)

    assert response.status_code == 422
    assert response.json()["detail"] == "Password-protected presentations are not supported."


def test_deck_with_no_slides_is_rejected(client, create_user, fake_storage):
    _, headers = create_user()

    response = start_and_complete(client, headers, "empty.pptx", make_deck([]), fake_storage)

    assert response.status_code == 422
    assert response.json()["detail"] == "The presentation has no slides."


def test_deck_over_slide_limit_is_rejected(client, create_user, fake_storage, monkeypatch):
    _, headers = create_user()
    monkeypatch.setattr(file_check, "MAX_SLIDES", 2)
    content = make_deck([("One", None), ("Two", None), ("Three", None)])

    response = start_and_complete(client, headers, "long.pptx", content, fake_storage)

    assert response.status_code == 422
    assert response.json()["detail"] == "Presentations can have at most 2 slides."


def test_oversized_zip_is_rejected(client, create_user, fake_storage, monkeypatch):
    _, headers = create_user()
    monkeypatch.setattr(file_check, "MAX_UNPACKED_BYTES", 1000)

    response = start_and_complete(client, headers, "big.pptx", make_deck([("Hello", None)]), fake_storage)

    assert response.status_code == 422
    assert response.json()["detail"] == "This presentation is too large to open."


def test_other_users_cannot_see_a_deck(client, create_user, upload_document):
    _, owner_headers = create_user()
    _, stranger_headers = create_user()
    document = upload_document(owner_headers, title="Lecture.pptx", content=make_deck([("Hello", None)]))

    assert client.get(f"/documents/{document['id']}", headers=stranger_headers).status_code == 404
    assert client.post(f"/documents/{document['id']}/complete", headers=stranger_headers).status_code == 404


def test_one_huge_part_is_rejected(client, create_user, fake_storage, monkeypatch):
    _, headers = create_user()
    monkeypatch.setattr(file_check, "MAX_ENTRY_BYTES", 1000)

    response = start_and_complete(client, headers, "big.pptx", make_deck([("Hello", None)]), fake_storage)

    assert response.status_code == 422
    assert response.json()["detail"] == "This presentation is too large to open."


def test_too_much_xml_is_rejected(client, create_user, fake_storage, monkeypatch):
    _, headers = create_user()
    monkeypatch.setattr(file_check, "MAX_XML_BYTES", 1000)

    response = start_and_complete(client, headers, "big.pptx", make_deck([("Hello", None)]), fake_storage)

    assert response.status_code == 422
    assert response.json()["detail"] == "This presentation is too large to open."


def test_media_does_not_count_towards_the_xml_limit(client, create_user, fake_storage, monkeypatch):
    _, headers = create_user()
    deck = make_deck([("Hello", None)])
    with zipfile.ZipFile(BytesIO(deck)) as archive:
        xml_bytes = sum(entry.file_size for entry in archive.infolist())
    with_media = add_zip_entry(deck, "ppt/media/image1.png", bytes(xml_bytes * 2))
    monkeypatch.setattr(file_check, "MAX_XML_BYTES", xml_bytes + 10)

    response = start_and_complete(client, headers, "photos.pptx", with_media, fake_storage)

    assert response.status_code == 200, response.text


def add_zip_entry(data: bytes, name: str, content: bytes) -> bytes:
    output = BytesIO()
    with zipfile.ZipFile(BytesIO(data)) as source, zipfile.ZipFile(output, "w") as target:
        for entry in source.infolist():
            target.writestr(entry, source.read(entry))
        target.writestr(name, content)
    return output.getvalue()
