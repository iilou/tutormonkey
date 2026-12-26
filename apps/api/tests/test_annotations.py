from uuid import uuid4

import pytest

from app.core.models import Citation, Message
from app.features.annotations import service
from tests.fakes import FakeChatProvider


@pytest.fixture
def student(client, create_user, upload_document):
    _, headers = create_user()
    document = upload_document(headers)
    conversation = client.post("/conversations", json={"title": "Chat"}, headers=headers).json()
    return {"headers": headers, "document": document, "conversation_id": conversation["id"]}


@pytest.fixture
def add_reply(session, student):
    def add(status="completed", asked_in=None, page=None, cited_document_ids=()) -> Message:
        reply = Message(
            conversation_id=student["conversation_id"],
            role="assistant",
            content="An answer.",
            status=status,
            document_id=asked_in,
            page=page,
        )
        session.add(reply)
        session.flush()
        for position, document_id in enumerate(cited_document_ids):
            session.add(
                Citation(
                    message_id=reply.id,
                    document_id=document_id,
                    position=position,
                    source_id=f"S{position + 1}",
                    location={"kind": "pdf", "page": 1},
                )
            )
        session.commit()
        return reply

    return add


def save_reply(client, student, reply, open_document=None, open_page=1, headers=None):
    open_document = open_document or student["document"]
    return client.post(
        f"/messages/{reply.id}/annotation",
        json={"open_document_id": open_document["id"], "open_page": open_page},
        headers=headers or student["headers"],
    )


def write(client, student, headers=None, **changes):
    body = {"page": 1, "title": "Mine", "content": "My words", **changes}
    return client.post(
        f"/documents/{student['document']['id']}/annotations", json=body, headers=headers or student["headers"]
    )


def annotations_of(client, student, document=None):
    document = document or student["document"]
    return client.get(f"/documents/{document['id']}/annotations", headers=student["headers"]).json()


def saved_in_chat(client, student):
    messages = client.get(f"/conversations/{student['conversation_id']}/messages", headers=student["headers"]).json()
    return messages[-1]["annotation"]


def test_write_list_edit_and_delete(client, student):
    written = write(client, student, page=3, title=" Chain \n rule ", content="**Outer** first")

    assert written.status_code == 201
    annotation = written.json()
    assert (annotation["page"], annotation["title"], annotation["content"]) == (3, "Chain rule", "**Outer** first")
    assert annotation["message_id"] is None

    edited = client.patch(
        f"/annotations/{annotation['id']}", json={"title": "Rule", "content": "New"}, headers=student["headers"]
    )
    assert (edited.json()["title"], edited.json()["content"]) == ("Rule", "New")
    assert annotations_of(client, student) == [edited.json()]

    assert client.delete(f"/annotations/{annotation['id']}", headers=student["headers"]).status_code == 204
    assert annotations_of(client, student) == []


def test_the_page_cannot_be_changed(client, student):
    annotation = write(client, student, page=3).json()

    edited = client.patch(
        f"/annotations/{annotation['id']}", json={"title": "T", "content": "C", "page": 9}, headers=student["headers"]
    )

    assert edited.json()["page"] == 3


def test_annotations_are_listed_in_page_order(client, student):
    for page, title in [(12, "Late"), (3, "First"), (3, "Second")]:
        write(client, student, page=page, title=title)

    assert [item["title"] for item in annotations_of(client, student)] == ["First", "Second", "Late"]


@pytest.mark.parametrize(
    "changes",
    [{"page": 0}, {"page": 10**9}, {"content": "  \n "}, {"content": "\x00"}, {"title": "x" * 121}],
)
def test_invalid_annotations_are_refused(client, student, changes):
    assert write(client, student, **changes).status_code == 422
    assert annotations_of(client, student) == []


def test_a_blank_title_is_written_by_the_model(client, student):
    assert write(client, student, title="  ").json()["title"] == "Cell energy"


def test_a_given_title_makes_no_model_call(client, student, title_ai):
    provider = title_ai(FakeChatProvider(["Unused"]))

    write(client, student, title="Mine")

    assert provider.requests == []


def test_clearing_a_title_writes_a_new_one(client, student):
    annotation = write(client, student).json()

    edited = client.patch(
        f"/annotations/{annotation['id']}", json={"title": "", "content": "Text"}, headers=student["headers"]
    )

    assert edited.json()["title"] == "Cell energy"


def test_a_reply_is_saved_where_it_was_asked(client, student, add_reply, upload_document):
    chemistry = upload_document(student["headers"], title="Chemistry.pdf")
    biology = student["document"]
    reply = add_reply(asked_in=biology["id"], page=12)

    saved = save_reply(client, student, reply, open_document=chemistry, open_page=2)

    assert saved.status_code == 201
    assert (saved.json()["document_id"], saved.json()["page"]) == (biology["id"], 12)
    assert (saved.json()["title"], saved.json()["content"]) == ("Cell energy", "An answer.")
    assert annotations_of(client, student, chemistry) == []


def test_an_old_reply_without_a_page_uses_the_open_document(client, student, add_reply):
    saved = save_reply(client, student, add_reply(), open_page=7)

    assert (saved.json()["document_id"], saved.json()["page"]) == (student["document"]["id"], 7)


def test_a_reply_about_a_deleted_document_cannot_be_saved(client, student, add_reply, upload_document):
    gone = upload_document(student["headers"], title="Gone.pdf")
    reply = add_reply(asked_in=gone["id"], page=4)
    client.delete(f"/documents/{gone['id']}", headers=student["headers"])

    response = save_reply(client, student, reply)

    assert response.status_code == 409
    assert response.json()["detail"] == service.DELETED_DOCUMENT_MESSAGE


def test_a_reply_is_saved_once_until_its_annotation_is_deleted(client, student, add_reply):
    reply = add_reply(asked_in=student["document"]["id"], page=1)

    first = save_reply(client, student, reply).json()
    second = save_reply(client, student, reply).json()
    assert first["id"] == second["id"]

    client.delete(f"/annotations/{first['id']}", headers=student["headers"])
    third = save_reply(client, student, reply).json()
    assert third["id"] != first["id"]
    assert len(annotations_of(client, student)) == 1


def test_saving_twice_at_once_keeps_one_annotation(client, student, add_reply, title_ai):
    reply = add_reply(asked_in=student["document"]["id"], page=1)

    class SavedMeanwhile(FakeChatProvider):
        def stream(self, request):
            title_ai(FakeChatProvider(["Faster title"]))
            assert save_reply(client, student, reply).status_code == 201
            yield from super().stream(request)

    title_ai(SavedMeanwhile(["Slower title"]))

    saved = save_reply(client, student, reply)

    assert saved.status_code == 201
    assert saved.json()["title"] == "Faster title"
    assert len(annotations_of(client, student)) == 1


def test_failed_replies_cannot_be_saved(client, student, add_reply):
    assert save_reply(client, student, add_reply(status="failed")).status_code == 404


def test_the_chat_shows_where_a_reply_was_saved(client, student, add_reply):
    reply = add_reply(asked_in=student["document"]["id"], page=5)
    assert saved_in_chat(client, student) is None

    annotation = save_reply(client, student, reply).json()

    assert saved_in_chat(client, student) == {
        "id": annotation["id"],
        "document_id": student["document"]["id"],
        "display_name": "notes.pdf",
        "file_type": "pdf",
        "page": 5,
    }


def test_editing_leaves_the_chat_reply_alone(client, session, student, add_reply):
    reply = add_reply(asked_in=student["document"]["id"], page=1)
    annotation = save_reply(client, student, reply).json()

    client.patch(
        f"/annotations/{annotation['id']}", json={"title": "T", "content": "Mine now"}, headers=student["headers"]
    )

    session.refresh(reply)
    assert reply.content == "An answer."


def test_annotation_survives_conversation_deletion(client, student, add_reply):
    save_reply(client, student, add_reply(asked_in=student["document"]["id"], page=1))

    client.delete(f"/conversations/{student['conversation_id']}", headers=student["headers"])

    annotations = annotations_of(client, student)
    assert [annotation["message_id"] for annotation in annotations] == [None]


def test_citations_follow_renames_and_deletions(client, student, add_reply, upload_document):
    renamed = upload_document(student["headers"], title="renamed.pdf")
    deleted = upload_document(student["headers"], title="deleted.pdf")
    save_reply(client, student, add_reply(cited_document_ids=[renamed["id"], deleted["id"]]))

    client.patch(f"/documents/{renamed['id']}", json={"display_name": "Cell biology"}, headers=student["headers"])
    client.delete(f"/documents/{deleted['id']}", headers=student["headers"])

    citations = annotations_of(client, student)[0]["citations"]
    assert [(item["source_id"], item["display_name"], item["available"]) for item in citations] == [
        ("S1", "Cell biology", True),
        ("S2", None, False),
    ]


def test_other_users_cannot_reach_annotations(client, create_user, upload_document, student, add_reply):
    _, stranger = create_user()
    stranger_document = upload_document(stranger)
    reply = add_reply(asked_in=student["document"]["id"], page=1)
    annotation = write(client, student).json()
    change = {"title": "Stolen", "content": "Stolen"}

    base = f"/documents/{student['document']['id']}/annotations"
    assert client.get(base, headers=stranger).status_code == 404
    assert write(client, student, headers=stranger).status_code == 404
    assert save_reply(client, student, reply, stranger_document, headers=stranger).status_code == 404
    assert client.patch(f"/annotations/{annotation['id']}", json=change, headers=stranger).status_code == 404
    assert client.delete(f"/annotations/{annotation['id']}", headers=stranger).status_code == 404
    assert annotations_of(client, student) == [annotation]


def test_an_old_reply_cannot_be_saved_into_someone_elses_document(
    client, create_user, upload_document, student, add_reply
):
    _, stranger = create_user()

    response = save_reply(client, student, add_reply(), open_document=upload_document(stranger))

    assert response.status_code == 404


def test_missing_annotations_and_replies_are_not_found(client, student):
    body = {"open_document_id": student["document"]["id"], "open_page": 1}

    assert client.delete(f"/annotations/{uuid4()}", headers=student["headers"]).status_code == 404
    assert client.post(f"/messages/{uuid4()}/annotation", json=body, headers=student["headers"]).status_code == 404
