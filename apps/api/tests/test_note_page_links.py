from uuid import uuid4

import pytest

from tests.decks import make_deck


class Student:
    def __init__(self, client, headers, document) -> None:
        self.client = client
        self.headers = headers
        self.document = document
        self.notes_url = f"/courses/{document['course_id']}/notes"
        body = {"title": "Data warehouse", "content": ""}
        self.note = client.post(self.notes_url, json=body, headers=headers).json()

    def link(self, page=34, document=None, note=None, headers=None):
        body = {"document_id": (document or self.document)["id"], "page": page}
        note = note or self.note
        return self.client.post(f"/notes/{note['id']}/page-links", json=body, headers=headers or self.headers)

    def unlink(self, link_id, headers=None):
        url = f"/notes/{self.note['id']}/page-links/{link_id}"
        return self.client.delete(url, headers=headers or self.headers)

    def links(self):
        return self.client.get(self.notes_url, headers=self.headers).json()[0]["page_links"]


@pytest.fixture
def sign_up(client, create_user, upload_document):
    def sign_up_with_a_note() -> Student:
        _, headers = create_user()
        return Student(client, headers, upload_document(headers, title="DDIA.pdf"))

    return sign_up_with_a_note


@pytest.fixture
def student(sign_up):
    return sign_up()


def test_pages_are_linked_in_order_and_removed(student):
    first = student.link(34)
    second = student.link(2)

    assert first.status_code == 201
    assert second.json()["page_links"] == student.links()
    assert [(link["display_name"], link["location"]) for link in student.links()] == [
        ("DDIA.pdf", {"kind": "pdf", "page": 34}),
        ("DDIA.pdf", {"kind": "pdf", "page": 2}),
    ]

    assert student.unlink(student.links()[0]["id"]).status_code == 204
    assert [link["location"]["page"] for link in student.links()] == [2]


def test_the_same_page_is_linked_once(student):
    student.link(34)

    assert student.link(34).status_code == 201
    assert len(student.links()) == 1


def test_a_deck_is_linked_by_slide(student, upload_document):
    deck = upload_document(student.headers, title="Week 1.pptx", content=make_deck([("Hello", None)]))

    student.link(1, document=deck)

    assert student.links()[0]["location"] == {"kind": "slide", "slide": 1}


@pytest.mark.parametrize("page", [0, -1, 100_001, "x", None])
def test_impossible_pages_are_refused(student, page):
    assert student.link(page).status_code == 422
    assert student.links() == []


def test_links_follow_a_document_and_go_when_it_is_deleted(client, student, upload_document):
    other = upload_document(student.headers, title="Other.pdf")
    student.link(1)
    student.link(5, document=other)
    client.patch(f"/documents/{other['id']}", json={"display_name": "Renamed"}, headers=student.headers)

    assert [link["display_name"] for link in student.links()] == ["DDIA.pdf", "Renamed"]

    client.delete(f"/documents/{other['id']}?confirm_emptied=true", headers=student.headers)
    assert [link["display_name"] for link in student.links()] == ["DDIA.pdf"]


def test_moving_a_document_to_another_course_keeps_its_links(client, student, upload_document):
    upload_document(student.headers, title="stays.pdf", course_id=student.document["course_id"])
    student.link(34)

    url = f"/courses/{student.document['course_id']}/documents/{student.document['id']}"
    assert client.delete(url, headers=student.headers).status_code == 204

    assert len(student.links()) == 1


def test_other_students_cannot_link_or_unlink(student, sign_up):
    stranger = sign_up()
    student.link(34)
    link_id = student.links()[0]["id"]

    assert student.link(1, headers=stranger.headers).status_code == 404
    assert student.unlink(link_id, headers=stranger.headers).status_code == 404
    assert stranger.link(1, document=student.document).status_code == 404
    assert stranger.unlink(link_id).status_code == 204
    assert stranger.links() == []
    assert [link["id"] for link in student.links()] == [link_id]


def test_missing_notes_and_documents_are_not_found(student):
    assert student.link(note={"id": uuid4()}).status_code == 404
    assert student.link(document={"id": str(uuid4())}).status_code == 404
