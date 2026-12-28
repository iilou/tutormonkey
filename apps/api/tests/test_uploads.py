import pytest

from app.features.documents.new_course import title_from_file_name
from conftest import SAMPLE_PDF
from tests.fakes import FakeChatProvider

BATCH = ["graphs.pdf", "trees.pdf"]


@pytest.fixture
def upload(client, create_user, fake_storage):
    _, headers = create_user()

    def start(title, batch=(), course_id=None):
        body = {"title": title, "file_size": len(SAMPLE_PDF), "batch_titles": list(batch), "course_id": course_id}
        return client.post("/documents/uploads", json=body, headers=headers)

    def finish(started, content=SAMPLE_PDF):
        fake_storage[started["upload_url"].removeprefix("https://upload.test/")] = content
        return client.post(f"/documents/{started['document_id']}/complete", headers=headers)

    def courses():
        listed = client.get("/courses", headers=headers).json()
        return {course["name"]: [item["display_name"] for item in course["documents"]] for course in listed}

    start.finish = finish
    start.courses = courses
    start.documents = lambda: client.get("/documents", headers=headers).json()
    return start


def test_a_batch_shares_one_new_course_titled_from_its_file_names(upload, title_ai):
    provider = title_ai(FakeChatProvider(['"Data structures."\n']))

    first = upload("graphs.pdf", batch=BATCH).json()
    second = upload("trees.pdf", course_id=first["course_id"]).json()
    upload.finish(first)
    upload.finish(second)

    assert list(upload.courses()) == ["Data structures"]
    assert sorted(upload.courses()["Data structures"]) == BATCH
    assert len(provider.requests) == 1
    request = provider.requests[0]
    assert request.messages[0].content == '{"file_names": ["graphs.pdf", "trees.pdf"]}'
    assert request.prompt_version == "course-title-v1"


@pytest.mark.parametrize(
    "provider",
    [
        FakeChatProvider(["Data"], fail_with="The model took too long to respond."),
        FakeChatProvider([]),
        FakeChatProvider(["word " * 60]),
    ],
    ids=["failed", "empty", "too-long"],
)
def test_a_bad_title_falls_back_to_the_first_file_name(upload, title_ai, provider):
    title_ai(provider)

    upload.finish(upload("graphs.pdf", batch=BATCH).json())

    assert list(upload.courses()) == ["graphs"]


def test_a_repeated_title_gets_a_number(upload, title_ai):
    title_ai(FakeChatProvider(["Graphs"]))
    upload("a.pdf")
    title_ai(FakeChatProvider(["graphs"]))
    upload("b.pdf")
    upload("c.pdf")

    assert set(upload.courses()) == {"Graphs", "graphs 2", "graphs 3"}


def test_a_long_repeated_title_still_fits(upload, title_ai):
    title_ai(FakeChatProvider(["x" * 100]))
    upload("a.pdf")
    upload("b.pdf")

    assert set(upload.courses()) == {"x" * 100, "x" * 98 + " 2"}


@pytest.mark.parametrize("title", ["notes.txt", "old.ppt"])
def test_a_file_that_cannot_start_makes_no_course(upload, title_ai, title):
    provider = title_ai(FakeChatProvider(["Unused"]))

    assert upload(title).status_code == 422
    assert upload.courses() == {}
    assert provider.requests == []


def test_a_file_that_fails_its_check_disappears_with_its_new_course(upload, fake_storage):
    started = upload("graphs.pdf", batch=BATCH).json()

    refused = upload.finish(started, content=b"not a pdf".ljust(len(SAMPLE_PDF)))

    assert refused.status_code == 422
    assert upload.documents() == []
    assert upload.courses() == {}
    assert fake_storage == {}


def test_a_failed_file_leaves_the_rest_of_its_batch(upload):
    first = upload("graphs.pdf", batch=BATCH).json()
    upload.finish(first)
    second = upload("trees.pdf", course_id=first["course_id"]).json()

    upload.finish(second, content=b"not a pdf".ljust(len(SAMPLE_PDF)))

    assert upload.courses() == {"Cell energy": ["graphs.pdf"]}


def test_an_interrupted_upload_keeps_its_course(upload):
    started = upload("graphs.pdf").json()

    documents = upload.documents()

    assert [(item["upload_status"], item["course_id"]) for item in documents] == [("pending", started["course_id"])]
    assert list(upload.courses()) == ["Cell energy"]


def test_too_many_batch_names_are_refused(upload):
    assert upload("a.pdf", batch=["a.pdf"] * 11).status_code == 422


@pytest.mark.parametrize(
    ("file_name", "title"),
    [("Lecture 6. Trees.pdf", "Lecture 6. Trees"), (".pdf", ".pdf"), ("x" * 200 + ".pdf", "x" * 100)],
)
def test_file_names_become_titles(file_name, title):
    assert title_from_file_name(file_name) == title
