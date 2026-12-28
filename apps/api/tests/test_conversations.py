from datetime import datetime

from sqlalchemy import text

from app.core.models import Citation, Message
from app.features.conversations.service import MESSAGE_PAGE_SIZE
from tests.fakes import FakeQuizProvider
from tests.quizzes import CHOICE_QUESTION


def test_create_list_rename_and_delete(client, create_user):
    _, headers = create_user()

    created = client.post("/conversations", json={"title": "First chat"}, headers=headers)
    assert created.status_code == 201
    conversation_id = created.json()["id"]
    assert created.json()["last_activity_at"] == created.json()["created_at"]

    assert [item["title"] for item in client.get("/conversations", headers=headers).json()] == ["First chat"]

    renamed = client.patch(f"/conversations/{conversation_id}", json={"title": "Renamed"}, headers=headers)
    assert renamed.json()["title"] == "Renamed"

    assert client.delete(f"/conversations/{conversation_id}", headers=headers).status_code == 204
    assert client.get("/conversations", headers=headers).json() == []


def test_list_shows_only_your_conversations(client, create_user):
    _, owner_headers = create_user()
    _, stranger_headers = create_user()
    client.post("/conversations", json={"title": "Mine"}, headers=owner_headers)

    listed = client.get("/conversations", headers=stranger_headers)

    assert listed.status_code == 200
    assert listed.json() == []


def test_other_users_cannot_use_a_conversation(client, create_user):
    _, owner_headers = create_user()
    _, stranger_headers = create_user()
    conversation = client.post("/conversations", json={"title": "Mine"}, headers=owner_headers).json()
    conversation_url = f"/conversations/{conversation['id']}"

    assert client.get(f"{conversation_url}/messages", headers=stranger_headers).status_code == 404
    assert client.patch(conversation_url, json={"title": "Theirs"}, headers=stranger_headers).status_code == 404
    assert client.delete(conversation_url, headers=stranger_headers).status_code == 404


def test_list_puts_the_latest_activity_first(client, session, create_user):
    _, headers = create_user()
    older = make_conversation(client, headers, "Older")
    newer = make_conversation(client, headers, "Newer")
    add_cited_reply(session, older, [])

    conversations = client.get("/conversations", headers=headers).json()

    assert [item["id"] for item in conversations] == [older, newer]
    older_activity = datetime.fromisoformat(conversations[0]["last_activity_at"])
    older_created = datetime.fromisoformat(conversations[0]["created_at"])
    assert older_activity > older_created


def test_conversations_survive_deleting_a_document(client, session, create_user, upload_document):
    _, headers = create_user()
    document = upload_document(headers)
    conversation_id = make_conversation(client, headers)
    add_cited_reply(session, conversation_id, [document["id"]])

    client.delete(f"/documents/{document['id']}?confirm_emptied=true", headers=headers)

    assert [item["id"] for item in client.get("/conversations", headers=headers).json()] == [conversation_id]
    messages = client.get(f"/conversations/{conversation_id}/messages", headers=headers).json()
    assert messages[1]["citations"][0]["available"] is False


def add_cited_reply(session, conversation_id, cited_document_ids) -> Message:
    session.add(Message(conversation_id=conversation_id, role="user", content="Q?", status="completed"))
    reply = Message(conversation_id=conversation_id, role="assistant", content="A [[S1]]", status="completed")
    session.add(reply)
    session.flush()
    for position, document_id in enumerate(cited_document_ids):
        citation = Citation(
            message_id=reply.id,
            document_id=document_id,
            position=position,
            source_id=f"S{position + 1}",
            location={"kind": "pdf", "page": position + 1},
        )
        session.add(citation)
    session.commit()
    return reply


def make_conversation(client, headers, title="Chat") -> str:
    return client.post("/conversations", json={"title": title}, headers=headers).json()["id"]


def test_messages_mark_citations_to_deleted_documents(client, session, create_user, upload_document):
    _, headers = create_user()
    document = upload_document(headers)
    gone_document = upload_document(headers, title="gone.pdf")
    conversation_id = make_conversation(client, headers)
    add_cited_reply(session, conversation_id, [document["id"], gone_document["id"]])

    client.delete(f"/documents/{gone_document['id']}?confirm_emptied=true", headers=headers)

    messages = client.get(f"/conversations/{conversation_id}/messages", headers=headers).json()
    assert [message["role"] for message in messages] == ["user", "assistant"]
    citations = messages[1]["citations"]
    assert [citation["available"] for citation in citations] == [True, False]
    assert [citation["display_name"] for citation in citations] == ["notes.pdf", None]
    assert citations[1]["document_id"] is None


def test_message_citations_show_the_current_name(client, session, create_user, upload_document):
    _, headers = create_user()
    document = upload_document(headers)
    conversation_id = make_conversation(client, headers)
    add_cited_reply(session, conversation_id, [document["id"]])

    client.patch(f"/documents/{document['id']}", json={"display_name": "Week 3 notes"}, headers=headers)

    messages = client.get(f"/conversations/{conversation_id}/messages", headers=headers).json()
    assert messages[1]["citations"][0]["display_name"] == "Week 3 notes"


def test_citations_never_reveal_another_users_document(client, session, create_user, upload_document):
    _, headers = create_user()
    _, stranger_headers = create_user()
    stranger_document = upload_document(stranger_headers, title="secret.pdf")
    conversation_id = make_conversation(client, headers)
    add_cited_reply(session, conversation_id, [stranger_document["id"]])

    messages = client.get(f"/conversations/{conversation_id}/messages", headers=headers).json()

    citation = messages[1]["citations"][0]
    assert citation["available"] is False
    assert citation["document_id"] is None
    assert citation["display_name"] is None


def test_deleting_a_conversation_deletes_its_citations(client, session, create_user, upload_document):
    _, headers = create_user()
    document = upload_document(headers)
    conversation_id = make_conversation(client, headers)
    reply_id = add_cited_reply(session, conversation_id, [document["id"]]).id

    client.delete(f"/conversations/{conversation_id}", headers=headers)

    remaining = session.execute(text("select count(*) from citations where message_id = :id"), {"id": reply_id})
    assert remaining.scalar_one() == 0


def add_messages(session, conversation_id, count) -> None:
    for number in range(count):
        message = Message(conversation_id=conversation_id, role="user", content=f"Q{number}", status="completed")
        session.add(message)
        session.flush()
    session.commit()


def test_messages_load_a_page_at_a_time_from_the_newest(client, session, create_user):
    _, headers = create_user()
    conversation_id = make_conversation(client, headers)
    total = MESSAGE_PAGE_SIZE + 3
    add_messages(session, conversation_id, total)
    messages_url = f"/conversations/{conversation_id}/messages"

    newest = client.get(messages_url, headers=headers).json()
    older = client.get(messages_url, params={"before": newest[0]["id"]}, headers=headers).json()
    oldest = client.get(messages_url, params={"before": older[0]["id"]}, headers=headers).json()

    assert [message["content"] for message in newest] == [f"Q{number}" for number in range(3, total)]
    assert [message["content"] for message in older] == ["Q0", "Q1", "Q2"]
    assert oldest == []


def test_messages_with_the_same_time_are_never_skipped(client, session, create_user):
    _, headers = create_user()
    conversation_id = make_conversation(client, headers)
    add_messages(session, conversation_id, MESSAGE_PAGE_SIZE + 3)
    session.execute(text("update messages set created_at = now()"))
    session.commit()
    messages_url = f"/conversations/{conversation_id}/messages"

    newest = client.get(messages_url, headers=headers).json()
    older = client.get(messages_url, params={"before": newest[0]["id"]}, headers=headers).json()

    contents = {message["content"] for message in newest + older}
    assert contents == {f"Q{number}" for number in range(MESSAGE_PAGE_SIZE + 3)}


def test_messages_cannot_start_before_a_message_from_another_conversation(client, session, create_user):
    _, headers = create_user()
    _, stranger_headers = create_user()
    stranger_conversation_id = make_conversation(client, stranger_headers)
    stranger_message = add_cited_reply(session, stranger_conversation_id, [])
    conversation_id = make_conversation(client, headers)

    response = client.get(
        f"/conversations/{conversation_id}/messages",
        params={"before": str(stranger_message.id)},
        headers=headers,
    )

    assert response.status_code == 404


def test_a_quiz_question_counts_as_activity(client, reader, fake_quiz_ai):
    fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))
    headers = reader.headers
    quizzed = client.post("/conversations", json={"title": "Quizzed"}, headers=headers).json()
    message_id = reader.request(conversation_id=quizzed["id"])
    client.post("/conversations", json={"title": "Newer"}, headers=headers)
    assert reader.create(message_id).status_code == 200

    listed = client.get("/conversations", headers=headers).json()
    renamed = client.patch(f"/conversations/{quizzed['id']}", json={"title": "Still"}, headers=headers).json()

    assert listed[0]["id"] == quizzed["id"]
    assert listed[0]["last_activity_at"] > quizzed["last_activity_at"]
    assert renamed["last_activity_at"] == listed[0]["last_activity_at"]


def test_messages_say_whether_they_offer_a_quiz(client, reader):
    conversation_id = reader.add_conversation()
    reader.session.add(Message(conversation_id=conversation_id, role="user", content="Quiz me", status="completed"))
    reader.session.commit()
    reader.request(conversation_id=conversation_id)
    explained_id = reader.request(conversation_id=conversation_id)
    reader.session.get(Message, explained_id).prompt_version = "chat-v4"
    reader.session.commit()

    messages = client.get(f"/conversations/{conversation_id}/messages", headers=reader.headers).json()

    assert [message["has_quiz"] for message in messages] == [False, True, True]
    assert [message["is_quiz_intro"] for message in messages] == [False, True, False]
    assert "quiz_request" not in messages[1]
