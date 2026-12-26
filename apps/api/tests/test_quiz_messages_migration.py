from sqlalchemy import text

from migrate import MIGRATIONS
from tests.quizzes import add_document, book_chunks

MIGRATION = MIGRATIONS / "20261225090000_quiz_messages.sql"
UNDO = """
    alter table messages drop column quiz_request;
    alter table quizzes drop column message_id, drop column topic, drop column topic_chunk_indexes;
    alter table quizzes rename column exhausted_at to ended_at;
    create unique index quizzes_active_key on quizzes (conversation_id) where ended_at is null;
"""
ADD_QUIZ = """
    insert into quizzes (user_id, conversation_id, document_id, prompt, start_page, end_page, created_at, ended_at)
    values (:user_id, :conversation_id, :document_id, :prompt, :start, :end, :created_at, :created_at)
    returning id
"""


def test_old_quizzes_are_attached_to_messages_in_order(session, client, create_user):
    user_id, headers = create_user()
    document_id = add_document(session, user_id, book_chunks(2))
    conversation_id = client.post("/conversations", json={"title": "Chat"}, headers=headers).json()["id"]
    session.execute(text(UNDO))
    owner = {"user_id": user_id, "conversation_id": conversation_id, "document_id": document_id}
    add_message = text("""
        insert into messages (conversation_id, role, content, status, created_at)
        values (:conversation_id, 'user', 'What is a node?', 'completed', '2026-12-22 10:30:00+00')
    """)
    session.execute(add_message, owner)
    first = {"prompt": None, "start": None, "end": None, "created_at": "2026-12-22 10:00:00+00"}
    second = {"prompt": "quiz me on 1-2", "start": 1, "end": 2, "created_at": "2026-12-22 11:00:00+00"}
    quiz_ids = [session.scalar(text(ADD_QUIZ), {**owner, **quiz}) for quiz in (first, second)]
    session.commit()

    session.execute(text(MIGRATION.read_text(encoding="utf-8")))
    session.commit()

    messages = client.get(f"/conversations/{conversation_id}/messages", headers=headers).json()
    assert [(message["content"], message["has_quiz"]) for message in messages] == [
        ("Quiz me", False),
        ("Here's a quiz on the whole document.", True),
        ("What is a node?", False),
        ("quiz me on 1-2", False),
        ("Here's a quiz on pages 1–2.", True),
    ]
    quizzes = client.get(f"/conversations/{conversation_id}/quizzes", headers=headers).json()
    assert [quiz["id"] for quiz in quizzes] == [str(quiz_id) for quiz_id in quiz_ids]
    assert [quiz["message_id"] for quiz in quizzes] == [messages[1]["id"], messages[4]["id"]]
    assert [quiz["exhausted_at"] for quiz in quizzes] == [None, None]
