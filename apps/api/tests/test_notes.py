from uuid import uuid4

import pytest

from app.core.models import Citation, Message
from tests.fakes import FakeChatProvider, places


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


def save_reply(client, student, reply, open_document=None, headers=None):
    open_document = open_document or student["document"]
    return client.post(
        f"/messages/{reply.id}/note",
        json={"open_document_id": open_document["id"]},
        headers=headers or student["headers"],
    )


def write(client, student, headers=None, **changes):
    body = {"title": "Mine", "content": "My words", **changes}
    return client.post(
        f"/courses/{student['document']['course_id']}/notes", json=body, headers=headers or student["headers"]
    )


def notes_of(client, student, document=None):
    document = document or student["document"]
    return client.get(f"/courses/{document['course_id']}/notes", headers=student["headers"]).json()


def saved_in_chat(client, student):
    messages = client.get(f"/conversations/{student['conversation_id']}/messages", headers=student["headers"]).json()
    return messages[-1]["note"]


def test_write_list_edit_and_delete(client, student):
    written = write(client, student, title=" Chain \n rule ", content="**Outer** first")

    assert written.status_code == 201
    note = written.json()
    assert (note["title"], note["content"]) == ("Chain rule", "**Outer** first")
    assert note["message_id"] is None

    edited = client.patch(f"/notes/{note['id']}", json={"title": "Rule", "content": "New"}, headers=student["headers"])
    assert (edited.json()["title"], edited.json()["content"]) == ("Rule", "New")
    assert notes_of(client, student) == [edited.json()]

    assert client.delete(f"/notes/{note['id']}", headers=student["headers"]).status_code == 204
    assert notes_of(client, student) == []


def test_new_notes_go_last(client, student):
    for title in ["First", "Second", "Third"]:
        write(client, student, title=title)

    assert [item["title"] for item in notes_of(client, student)] == ["First", "Second", "Third"]


def test_a_note_can_be_only_a_title(client, student, title_ai):
    provider = title_ai(FakeChatProvider(["Unused"]))

    written = write(client, student, title="Storage", content="")

    assert written.status_code == 201
    assert (written.json()["title"], written.json()["content"]) == ("Storage", "")
    assert provider.requests == []


def test_every_document_in_a_course_shares_its_notes(client, student, upload_document):
    neighbour = upload_document(student["headers"], course_id=student["document"]["course_id"])

    note = write(client, student).json()

    assert notes_of(client, student, neighbour) == [note]
    assert note["course_id"] == neighbour["course_id"]


def test_a_reply_is_saved_to_the_course_of_the_open_document(client, student, add_reply, upload_document, title_ai):
    title_ai(places("Cell energy"))
    chemistry = upload_document(student["headers"], title="Chemistry.pdf")
    reply = add_reply(asked_in=student["document"]["id"], page=12)

    saved = save_reply(client, student, reply, open_document=chemistry)

    assert saved.status_code == 201
    assert (saved.json()["title"], saved.json()["content"]) == ("Cell energy", "An answer.")
    assert notes_of(client, student, chemistry) == [saved.json()]
    assert notes_of(client, student) == []


def test_a_reply_about_a_deleted_document_can_still_be_saved(client, student, add_reply, upload_document):
    gone = upload_document(student["headers"], title="Gone.pdf")
    reply = add_reply(asked_in=gone["id"], page=4)
    client.delete(f"/documents/{gone['id']}?confirm_emptied=true", headers=student["headers"])

    assert save_reply(client, student, reply).status_code == 201


def test_a_moved_document_leaves_the_notes_behind(client, student, upload_document):
    old_course = student["document"]["course_id"]
    upload_document(student["headers"], title="stays.pdf", course_id=old_course)
    write(client, student)

    url = f"/courses/{old_course}/documents/{student['document']['id']}"
    assert client.delete(url, headers=student["headers"]).status_code == 204

    moved = client.get(f"/documents/{student['document']['id']}", headers=student["headers"]).json()
    assert notes_of(client, student, moved) == []
    assert len(notes_of(client, student)) == 1


def test_notes_go_with_their_course(client, student):
    write(client, student)
    course_id = student["document"]["course_id"]
    assert client.get("/courses", headers=student["headers"]).json()[0]["note_count"] == 1

    client.delete(f"/courses/{course_id}", headers=student["headers"])

    assert client.get(f"/courses/{course_id}/notes", headers=student["headers"]).status_code == 404
    unsorted = client.get("/courses", headers=student["headers"]).json()[0]
    assert (unsorted["is_unsorted"], unsorted["note_count"]) == (True, 0)


def test_emptying_unsorted_deletes_its_notes_once_confirmed(client, student):
    headers = student["headers"]
    client.delete(f"/courses/{student['document']['course_id']}", headers=headers)
    document = client.get(f"/documents/{student['document']['id']}", headers=headers).json()
    client.post(f"/courses/{document['course_id']}/notes", json={"title": "T", "content": "C"}, headers=headers)
    body = {"name": "Biology", "document_ids": [document["id"]]}

    refused = client.post("/courses", json=body, headers=headers)
    assert refused.status_code == 409
    assert "Unsorted" in refused.json()["detail"]
    assert len(notes_of(client, student, document)) == 1

    assert client.post("/courses", json={**body, "confirm_emptied": True}, headers=headers).status_code == 201
    assert notes_of(client, student, document) == []


@pytest.mark.parametrize(
    "changes",
    [{"title": " ", "content": "  \n "}, {"title": "", "content": "\x00"}, {"title": "x" * 121}],
)
def test_invalid_notes_are_refused(client, student, changes):
    assert write(client, student, **changes).status_code == 422
    assert notes_of(client, student) == []


def test_a_blank_title_is_written_by_the_model(client, student):
    assert write(client, student, title="  ").json()["title"] == "Cell energy"


def test_a_given_title_makes_no_model_call(client, student, title_ai):
    provider = title_ai(FakeChatProvider(["Unused"]))

    write(client, student, title="Mine")

    assert provider.requests == []


def test_clearing_a_title_writes_a_new_one(client, student):
    note = write(client, student).json()

    edited = client.patch(f"/notes/{note['id']}", json={"title": "", "content": "Text"}, headers=student["headers"])

    assert edited.json()["title"] == "Cell energy"


def test_a_reply_is_saved_once_until_its_note_is_deleted(client, student, add_reply):
    reply = add_reply(asked_in=student["document"]["id"], page=1)

    first = save_reply(client, student, reply).json()
    second = save_reply(client, student, reply).json()
    assert first["id"] == second["id"]

    client.delete(f"/notes/{first['id']}", headers=student["headers"])
    third = save_reply(client, student, reply).json()
    assert third["id"] != first["id"]
    assert len(notes_of(client, student)) == 1


def test_saving_twice_at_once_keeps_one_note(client, student, add_reply, title_ai):
    reply = add_reply(asked_in=student["document"]["id"], page=1)

    class SavedMeanwhile(FakeChatProvider):
        def stream(self, request):
            title_ai(places("Faster title"))
            assert save_reply(client, student, reply).status_code == 201
            yield from super().stream(request)

    title_ai(SavedMeanwhile(places("Slower title").reply_parts))

    saved = save_reply(client, student, reply)

    assert saved.status_code == 201
    assert saved.json()["title"] == "Faster title"
    assert len(notes_of(client, student)) == 1


def test_failed_replies_cannot_be_saved(client, student, add_reply):
    assert save_reply(client, student, add_reply(status="failed")).status_code == 404


def test_the_chat_shows_where_a_reply_was_saved(client, student, add_reply):
    reply = add_reply(asked_in=student["document"]["id"], page=5)
    assert saved_in_chat(client, student) is None

    note = save_reply(client, student, reply).json()
    course = client.get("/courses", headers=student["headers"]).json()[0]

    assert saved_in_chat(client, student) == {
        "id": note["id"],
        "course_id": student["document"]["course_id"],
        "course_name": course["name"],
    }


def test_editing_leaves_the_chat_reply_alone(client, session, student, add_reply):
    reply = add_reply(asked_in=student["document"]["id"], page=1)
    note = save_reply(client, student, reply).json()

    client.patch(f"/notes/{note['id']}", json={"title": "T", "content": "Mine now"}, headers=student["headers"])

    session.refresh(reply)
    assert reply.content == "An answer."


def test_note_survives_conversation_deletion(client, student, add_reply):
    save_reply(client, student, add_reply(asked_in=student["document"]["id"], page=1))

    client.delete(f"/conversations/{student['conversation_id']}", headers=student["headers"])

    notes = notes_of(client, student)
    assert [note["message_id"] for note in notes] == [None]


def test_citations_follow_renames_and_deletions(client, student, add_reply, upload_document):
    renamed = upload_document(student["headers"], title="renamed.pdf")
    deleted = upload_document(student["headers"], title="deleted.pdf")
    save_reply(client, student, add_reply(cited_document_ids=[renamed["id"], deleted["id"]]))

    client.patch(f"/documents/{renamed['id']}", json={"display_name": "Cell biology"}, headers=student["headers"])
    client.delete(f"/documents/{deleted['id']}?confirm_emptied=true", headers=student["headers"])

    citations = notes_of(client, student)[0]["citations"]
    assert [(item["source_id"], item["display_name"], item["available"]) for item in citations] == [
        ("S1", "Cell biology", True),
        ("S2", None, False),
    ]


def test_other_users_cannot_reach_notes(client, create_user, upload_document, student, add_reply):
    _, stranger = create_user()
    stranger_document = upload_document(stranger)
    reply = add_reply(asked_in=student["document"]["id"], page=1)
    note = write(client, student).json()
    change = {"title": "Stolen", "content": "Stolen"}

    base = f"/courses/{student['document']['course_id']}/notes"
    assert client.get(base, headers=stranger).status_code == 404
    assert write(client, student, headers=stranger).status_code == 404
    assert save_reply(client, student, reply, stranger_document, headers=stranger).status_code == 404
    assert client.patch(f"/notes/{note['id']}", json=change, headers=stranger).status_code == 404
    assert client.put(f"/notes/{note['id']}/place", json={}, headers=stranger).status_code == 404
    assert client.delete(f"/notes/{note['id']}", headers=stranger).status_code == 404
    assert notes_of(client, student) == [note]


def test_an_old_reply_cannot_be_saved_into_someone_elses_document(
    client, create_user, upload_document, student, add_reply
):
    _, stranger = create_user()

    response = save_reply(client, student, add_reply(), open_document=upload_document(stranger))

    assert response.status_code == 404


def test_missing_notes_and_replies_are_not_found(client, student):
    body = {
        "open_document_id": student["document"]["id"],
    }

    assert client.delete(f"/notes/{uuid4()}", headers=student["headers"]).status_code == 404
    assert client.post(f"/messages/{uuid4()}/note", json=body, headers=student["headers"]).status_code == 404
