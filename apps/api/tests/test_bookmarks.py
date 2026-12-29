from uuid import uuid4

import pytest

SPOT = {"page": 70, "page_offset": 0.42}


class Reader:
    def __init__(self, client, headers, document) -> None:
        self.client = client
        self.headers = headers
        self.url = f"/documents/{document['id']}/bookmark"

    def save(self, spot=SPOT):
        return self.client.put(self.url, json=spot, headers=self.headers)

    def read(self):
        return self.client.get(self.url, headers=self.headers)


@pytest.fixture
def reader(client, create_user, upload_document):
    _, headers = create_user()
    return Reader(client, headers, upload_document(headers))


def test_a_document_starts_without_a_bookmark(reader):
    assert reader.read().status_code == 200
    assert reader.read().json() is None


def test_saving_again_moves_the_bookmark(reader):
    assert reader.save().json() == SPOT
    assert reader.read().json() == SPOT

    moved = {"page": 3, "page_offset": -0.2}
    assert reader.save(moved).status_code == 200
    assert reader.read().json() == moved


def test_removing_a_bookmark_twice_is_harmless(client, reader):
    reader.save()

    assert client.delete(reader.url, headers=reader.headers).status_code == 204
    assert client.delete(reader.url, headers=reader.headers).status_code == 204
    assert reader.read().json() is None


def test_each_document_has_its_own_bookmark(client, reader, upload_document):
    other = Reader(client, reader.headers, upload_document(reader.headers, title="other.pdf"))

    reader.save()

    assert other.read().json() is None


@pytest.mark.parametrize(
    "spot",
    [
        {"page": 0, "page_offset": 0},
        {"page": 100_001, "page_offset": 0},
        {"page": 1, "page_offset": 1.1},
        {"page": 1, "page_offset": -1.1},
        {"page": 1},
    ],
)
def test_impossible_spots_are_refused(reader, spot):
    assert reader.save(spot).status_code == 422
    assert reader.read().json() is None


@pytest.mark.parametrize("method", ["GET", "PUT", "DELETE"])
def test_another_user_cannot_reach_a_bookmark(client, reader, create_user, method):
    reader.save()
    _, stranger = create_user()
    body = {"page": 1, "page_offset": 0} if method == "PUT" else None

    response = client.request(method, reader.url, json=body, headers=stranger)

    assert response.status_code == 404
    assert reader.read().json() == SPOT


@pytest.mark.parametrize("method", ["GET", "PUT", "DELETE"])
def test_a_bookmark_needs_a_signed_in_user(client, reader, method):
    assert client.request(method, reader.url, json=SPOT).status_code == 401


def test_a_missing_document_has_no_bookmark(client, reader):
    url = f"/documents/{uuid4()}/bookmark"

    assert client.put(url, json=SPOT, headers=reader.headers).status_code == 404


def test_deleting_a_document_deletes_its_bookmark(client, reader):
    reader.save()

    deleted = client.delete(reader.url.removesuffix("/bookmark") + "?confirm_emptied=true", headers=reader.headers)

    assert deleted.status_code == 204
    assert reader.read().status_code == 404
