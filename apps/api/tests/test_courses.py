from uuid import UUID, uuid4

import pytest
from sqlalchemy import text
from sqlalchemy.exc import OperationalError

from app.core import storage
from app.core.courses import UNSORTED_LOCKED_MESSAGE, lock_courses, move_to_unsorted
from app.core.document_files import cover_path
from app.core.models import Course, Document
from app.features.courses import service
from app.features.courses.schemas import MAX_COURSE_DOCUMENTS
from conftest import SAMPLE_PDF


@pytest.fixture
def student(client, create_user, upload_document):
    _, headers = create_user()
    return Student(client, headers, upload_document)


@pytest.fixture
def stranger(client, create_user, upload_document):
    _, headers = create_user()
    return Student(client, headers, upload_document)


class Student:
    def __init__(self, client, headers, upload_document):
        self.client = client
        self.headers = headers
        self.upload_document = upload_document

    def upload(self, title="a.pdf", course_id=None) -> str:
        return self.upload_document(self.headers, title=title, course_id=course_id)["id"]

    def post_course(self, name="Linear Algebra", document_ids=(), **extra):
        body = {"name": name, "document_ids": list(document_ids), **extra}
        return self.client.post("/courses", json=body, headers=self.headers)

    def add_course(self, name="Linear Algebra", titles=("a.pdf",)) -> dict:
        document_ids = [self.upload(title) for title in titles]
        created = self.post_course(name, document_ids, confirm_emptied=True)
        assert created.status_code == 201, created.text
        return created.json()

    def set_documents(self, course_id, document_ids, **extra):
        body = {"document_ids": document_ids, **extra}
        return self.client.put(f"/courses/{course_id}/documents", json=body, headers=self.headers)

    def reorder(self, course_id, document_ids):
        body = {"document_ids": document_ids}
        return self.client.put(f"/courses/{course_id}/documents/order", json=body, headers=self.headers)

    def edit(self, course_id, **changes):
        return self.client.patch(f"/courses/{course_id}", json=changes, headers=self.headers)

    def remove(self, course_id, document_id, **params):
        url = f"/courses/{course_id}/documents/{document_id}"
        return self.client.delete(url, params=params, headers=self.headers)

    def delete_course(self, course_id, **params):
        return self.client.delete(f"/courses/{course_id}", params=params, headers=self.headers)

    def delete_document(self, document_id, **params):
        return self.client.delete(f"/documents/{document_id}", params=params, headers=self.headers)

    def shelves(self) -> dict[str, list[str]]:
        courses = self.client.get("/courses", headers=self.headers).json()
        return {course["name"]: [item["display_name"] for item in course["documents"]] for course in courses}

    def unsorted_id(self) -> str:
        courses = self.client.get("/courses", headers=self.headers).json()
        return next(course["id"] for course in courses if course["is_unsorted"])

    def start_upload(self, course_id, title="new.pdf"):
        body = {"title": title, "file_size": len(SAMPLE_PDF), "course_id": course_id}
        return self.client.post("/documents/uploads", json=body, headers=self.headers)

    def finish_upload(self, fake_storage, started, content=SAMPLE_PDF):
        fake_storage[started.json()["upload_url"].removeprefix("https://upload.test/")] = content
        return self.client.post(f"/documents/{started.json()['document_id']}/complete", headers=self.headers)


def ids_of(course: dict) -> list[str]:
    return [document["id"] for document in course["documents"]]


def test_create_rename_and_describe(student):
    course = student.add_course("  Linear Algebra  ", titles=["b.pdf", "a.pdf"])
    assert (course["name"], course["description"], course["is_unsorted"]) == ("Linear Algebra", "", False)

    described = student.edit(course["id"], description="  Vectors first.  ").json()
    renamed = student.edit(course["id"], name="Algebra").json()
    cleared = student.edit(course["id"], description="").json()

    assert (described["name"], described["description"]) == ("Linear Algebra", "Vectors first.")
    assert (renamed["name"], renamed["description"]) == ("Algebra", "Vectors first.")
    assert cleared["description"] == ""
    assert student.shelves() == {"Algebra": ["b.pdf", "a.pdf"]}


def test_a_course_needs_a_document(student):
    assert student.post_course(document_ids=[]).status_code == 422
    course = student.add_course()

    assert student.set_documents(course["id"], []).status_code == 422
    assert student.shelves() == {"Linear Algebra": ["a.pdf"]}


@pytest.mark.parametrize("name", ["   ", "", "x" * 101, "a\tb"])
def test_bad_names_are_refused(student, name):
    assert student.post_course(name, [student.upload()], confirm_emptied=True).status_code == 422


@pytest.mark.parametrize("description", ["x" * 501, "a\nb"])
def test_bad_descriptions_are_refused(student, description):
    assert student.edit(student.add_course()["id"], description=description).status_code == 422


def test_duplicate_names_are_refused_ignoring_case(student):
    student.add_course("Linear Algebra")
    other = student.add_course("Operating Systems", titles=["b.pdf"])
    document_id = student.upload("c.pdf")

    duplicate = student.post_course("linear algebra", [document_id], confirm_emptied=True)
    renamed = student.edit(other["id"], name="LINEAR ALGEBRA")

    assert duplicate.status_code == 409
    assert duplicate.json()["detail"] == "You already have a course called linear algebra."
    assert renamed.status_code == 409
    assert len(student.shelves()) == 3
    assert {"Linear Algebra", "Operating Systems"} < set(student.shelves())


def test_a_course_can_change_capitalisation(student):
    course = student.add_course("linear algebra")

    assert student.edit(course["id"], name="Linear Algebra").json()["name"] == "Linear Algebra"


def test_two_students_can_use_the_same_name(student, stranger):
    student.add_course("Linear Algebra")
    stranger.add_course("Linear Algebra")


def test_setting_documents_replaces_them_and_keeps_the_rest_in_unsorted(student):
    course = student.add_course(titles=["a.pdf", "b.pdf"])
    _, second = ids_of(course)
    third = student.upload("c.pdf")

    changed = student.set_documents(course["id"], [third, second, third], confirm_emptied=True)

    assert changed.status_code == 200
    assert ids_of(changed.json()) == [third, second]
    assert student.shelves() == {"Linear Algebra": ["c.pdf", "b.pdf"], "Unsorted": ["a.pdf"]}


def test_taking_some_documents_from_another_course_needs_no_confirmation(student):
    algebra = student.add_course("Algebra", titles=["a.pdf", "b.pdf"])
    biology = student.add_course("Biology", titles=["c.pdf"])

    moved = student.set_documents(biology["id"], [*ids_of(biology), ids_of(algebra)[0]])

    assert moved.status_code == 200
    assert student.shelves() == {"Algebra": ["b.pdf"], "Biology": ["c.pdf", "a.pdf"]}


def test_emptying_other_courses_is_refused_until_confirmed(student):
    algebra = student.add_course("Algebra", titles=["a.pdf"])
    biology = student.add_course("Biology", titles=["b.pdf"])
    chemistry = student.add_course("Chemistry", titles=["c.pdf"])
    before = student.shelves()
    everything = [*ids_of(chemistry), *ids_of(algebra), *ids_of(biology)]

    refused = student.set_documents(chemistry["id"], everything)
    assert refused.status_code == 409
    assert "Algebra, Biology" in refused.json()["detail"]
    assert student.shelves() == before

    assert student.set_documents(chemistry["id"], everything, confirm_emptied=True).status_code == 200
    assert student.shelves() == {"Chemistry": ["c.pdf", "a.pdf", "b.pdf"]}


def test_a_refused_new_course_is_not_left_behind(student):
    algebra = student.add_course("Algebra")

    refused = student.post_course("New", ids_of(algebra))

    assert refused.status_code == 409
    assert student.shelves() == {"Algebra": ["a.pdf"]}


def test_removing_the_last_document_deletes_the_course_once_confirmed(student):
    course = student.add_course()
    document_id = ids_of(course)[0]

    assert student.remove(course["id"], document_id).status_code == 409
    assert student.shelves() == {"Linear Algebra": ["a.pdf"]}

    assert student.remove(course["id"], document_id, confirm_emptied=True).status_code == 204
    assert student.shelves() == {"Unsorted": ["a.pdf"]}


def test_removing_a_document_twice_is_harmless(student):
    course = student.add_course(titles=["a.pdf", "b.pdf", "c.pdf"])
    middle = ids_of(course)[1]

    assert student.remove(course["id"], middle).status_code == 204
    assert student.remove(course["id"], middle).status_code == 204

    assert student.shelves() == {"Linear Algebra": ["a.pdf", "c.pdf"], "Unsorted": ["b.pdf"]}


def test_deleting_the_last_document_deletes_the_course_once_confirmed(student):
    course = student.add_course()
    document_id = ids_of(course)[0]

    assert student.delete_document(document_id).status_code == 409
    assert student.shelves() == {"Linear Algebra": ["a.pdf"]}

    assert student.delete_document(document_id, confirm_emptied=True).status_code == 204
    assert student.shelves() == {}


def test_an_upload_in_progress_counts_as_a_document(student, fake_storage):
    course = student.add_course()
    started = student.start_upload(course["id"])

    assert student.remove(course["id"], ids_of(course)[0]).status_code == 204
    assert student.finish_upload(fake_storage, started).status_code == 200

    assert student.shelves() == {"Linear Algebra": ["new.pdf"], "Unsorted": ["a.pdf"]}


def test_deleting_only_the_course_moves_its_documents_to_unsorted(student):
    algebra = student.add_course("Algebra", titles=["a.pdf"])
    biology = student.add_course("Biology", titles=["b.pdf"])

    assert student.delete_course(algebra["id"]).status_code == 204
    assert student.delete_course(biology["id"]).status_code == 204

    assert list(student.shelves()) == ["Unsorted"]
    assert sorted(student.shelves()["Unsorted"]) == ["a.pdf", "b.pdf"]


def test_deleting_a_course_with_its_documents_removes_their_files(student, session, fake_storage):
    kept = student.add_course("Kept", titles=["kept.pdf"])
    course = student.add_course("Gone", titles=["a.pdf", "b.pdf"])
    document = session.get(Document, UUID(ids_of(course)[0]))
    document.cover_key = cover_path(document.user_id, document.id)
    fake_storage[document.cover_key] = b"cover"
    session.commit()

    assert student.delete_course(course["id"], with_documents=True).status_code == 204

    assert student.shelves() == {"Kept": ["kept.pdf"]}
    assert len(fake_storage) == 1
    assert ids_of(kept)[0] in next(iter(fake_storage))


def test_a_storage_failure_still_deletes_the_course_and_logs_each_file(student, monkeypatch, caplog):
    course = student.add_course("Gone", titles=["a.pdf", "b.pdf"])

    def broken_delete(key):
        raise storage.StorageError()

    monkeypatch.setattr(storage, "delete_file", broken_delete)

    assert student.delete_course(course["id"], with_documents=True).status_code == 204

    assert student.shelves() == {}
    assert all(f"/{document_id}" in caplog.text for document_id in ids_of(course))


def test_unsorted_is_hidden_without_documents_and_listed_last(student):
    course = student.add_course("Zoology", titles=["a.pdf", "b.pdf"])
    student.remove(course["id"], ids_of(course)[0])
    assert list(student.shelves()) == ["Zoology", "Unsorted"]

    student.set_documents(course["id"], ids_of(course))

    assert list(student.shelves()) == ["Zoology"]


def test_unsorted_cannot_be_changed(student):
    student.delete_course(student.add_course()["id"])
    unsorted = student.unsorted_id()
    other = student.upload("b.pdf")
    member = student.client.get("/documents", headers=student.headers).json()[-1]["id"]

    refused = [
        student.edit(unsorted, name="Mine"),
        student.edit(unsorted, description="Mine"),
        student.delete_course(unsorted),
        student.delete_course(unsorted, with_documents=True),
        student.set_documents(unsorted, [other], confirm_emptied=True),
        student.remove(unsorted, member, confirm_emptied=True),
        student.start_upload(unsorted),
    ]

    assert [response.status_code for response in refused] == [409] * len(refused)
    assert {response.json()["detail"] for response in refused} == {UNSORTED_LOCKED_MESSAGE}
    assert student.shelves()["Unsorted"] == ["a.pdf"]


def test_a_course_of_your_own_can_be_called_unsorted(student):
    student.delete_course(student.add_course()["id"])
    mine = student.add_course("Unsorted", titles=["b.pdf"])

    assert mine["is_unsorted"] is False
    assert student.unsorted_id() != mine["id"]


def test_missing_and_pending_documents_change_nothing(student):
    course = student.add_course()
    deleted = student.upload("b.pdf")
    student.delete_document(deleted, confirm_emptied=True)
    pending = student.start_upload(None).json()["document_id"]
    before = student.shelves()

    for document_id in [deleted, pending]:
        response = student.set_documents(course["id"], [document_id], confirm_emptied=True)
        assert response.status_code == 404
        assert response.json()["detail"] == "Document not found."
    assert student.shelves() == before


def test_too_many_ids_are_refused(student):
    course = student.add_course()

    at_limit = student.set_documents(course["id"], [str(uuid4()) for _ in range(MAX_COURSE_DOCUMENTS)])
    over_limit = student.set_documents(course["id"], [str(uuid4()) for _ in range(MAX_COURSE_DOCUMENTS + 1)])

    assert at_limit.status_code == 404
    assert over_limit.status_code == 422


def test_renamed_documents_show_their_new_name(student):
    course = student.add_course()

    student.client.patch(f"/documents/{ids_of(course)[0]}", json={"display_name": "Week 1"}, headers=student.headers)

    assert student.shelves() == {"Linear Algebra": ["Week 1"]}


def test_reordering_keeps_documents_it_does_not_mention(student):
    course = student.add_course(titles=["a.pdf", "b.pdf", "c.pdf"])
    ids = ids_of(course)

    reordered = student.reorder(course["id"], [ids[2], ids[1]])
    empty = student.reorder(course["id"], [])

    assert ids_of(reordered.json()) == [ids[2], ids[1], ids[0]]
    assert ids_of(empty.json()) == [ids[2], ids[1], ids[0]]


def test_reordering_waits_for_other_course_changes(student, session, monkeypatch):
    course = student.add_course(titles=["a.pdf", "b.pdf"])
    first, second = ids_of(course)

    def finish_other_change(db, user_id):
        move_to_unsorted(db, user_id, [UUID(second)])

    monkeypatch.setattr(service, "lock_courses", finish_other_change)

    assert student.reorder(course["id"], [second, first]).status_code == 409


def test_reordering_refuses_documents_from_outside_the_course(student):
    course = student.add_course()
    outsider = student.upload("b.pdf")

    response = student.reorder(course["id"], [outsider, *ids_of(course)])

    assert response.status_code == 409
    assert response.json()["detail"] == "This course has changed. Try again."


def test_uploading_into_a_course_adds_the_document_last(student, fake_storage):
    course = student.add_course(titles=["z.pdf"])

    started = student.start_upload(course["id"])
    assert started.json()["course_id"] == course["id"]
    assert student.shelves() == {"Linear Algebra": ["z.pdf"]}
    student.set_documents(course["id"], ids_of(course))
    student.finish_upload(fake_storage, started)

    assert student.shelves() == {"Linear Algebra": ["z.pdf", "new.pdf"]}


def test_other_students_cannot_reach_a_course(student, stranger):
    course = student.add_course(titles=["a.pdf", "b.pdf"])
    own = stranger.add_course("Mine", titles=["c.pdf"])
    before = student.shelves()

    on_the_course = [
        stranger.edit(course["id"], name="Stolen"),
        stranger.edit(course["id"], description="Stolen"),
        stranger.delete_course(course["id"]),
        stranger.delete_course(course["id"], with_documents=True),
        stranger.set_documents(course["id"], ids_of(own), confirm_emptied=True),
        stranger.reorder(course["id"], ids_of(course)[::-1]),
        stranger.remove(course["id"], ids_of(course)[0]),
        stranger.start_upload(course["id"]),
    ]
    on_its_documents = [
        stranger.set_documents(own["id"], [ids_of(course)[0]]),
        stranger.post_course("Stolen", [ids_of(course)[0]]),
        stranger.delete_document(ids_of(course)[0]),
    ]

    assert [response.status_code for response in on_the_course + on_its_documents] == [404] * 11
    assert {response.json()["detail"] for response in on_the_course} == {"Course not found."}
    assert {response.json()["detail"] for response in on_its_documents} == {"Document not found."}
    assert student.shelves() == before
    assert stranger.shelves() == {"Mine": ["c.pdf"]}


def test_course_changes_of_one_student_wait_for_each_other(database_engine):
    user_id = uuid4()
    with database_engine.connect() as first, database_engine.connect() as second:
        lock_courses(first, user_id)
        second.execute(text("set local lock_timeout = '50ms'"))
        lock_courses(second, uuid4())

        with pytest.raises(OperationalError, match="lock timeout"):
            lock_courses(second, user_id)


def test_a_document_cannot_exist_without_a_course(session):
    assert Document.__table__.c.course_id.nullable is False
    is_nullable = session.scalar(
        text("""
            select is_nullable from information_schema.columns
            where table_schema = 'public' and table_name = 'documents' and column_name = 'course_id'
        """)
    )
    assert is_nullable == "NO"
    assert Course.__table__.c.is_unsorted.nullable is False
