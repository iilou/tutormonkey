import json
from uuid import uuid4

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

FIRST_NEW_MIGRATION = "20261207000002"


def test_conversations_move_to_their_owner(schema_before):
    engine, new_migrations = schema_before(FIRST_NEW_MIGRATION)
    user_id = uuid4()
    document_id = uuid4()
    passage = {"kind": "pdf", "page": 2, "text": "Hello"}
    with engine.begin() as connection:
        connection.exec_driver_sql("set search_path = public, extensions")
        insert_document(connection, user_id, document_id)
        conversation_id = insert_conversation(connection, document_id)
        with_context = insert_message(connection, conversation_id, [passage])
        without_context = insert_message(connection, conversation_id, None)
        run_migrations(connection, new_migrations)

        owner = connection.execute(
            text("select user_id from conversations where id = :id"),
            {"id": conversation_id},
        ).scalar_one()
        tagged = read_context(connection, with_context)
        untouched = read_context(connection, without_context)
        conversation_columns = column_names(connection, "conversations")

    assert owner == user_id
    assert tagged == [{**passage, "document_id": str(document_id)}]
    assert untouched is None
    assert "document_id" not in conversation_columns


def test_a_reply_can_be_saved_once_per_document(schema_before):
    engine, new_migrations = schema_before(FIRST_NEW_MIGRATION)
    user_id = uuid4()
    document_id = uuid4()
    other_document_id = uuid4()
    with engine.begin() as connection:
        connection.exec_driver_sql("set search_path = public, extensions")
        insert_document(connection, user_id, document_id)
        insert_document(connection, user_id, other_document_id, insert_user=False)
        conversation_id = insert_conversation(connection, document_id)
        message_id = insert_message(connection, conversation_id, None)
        run_migrations(connection, new_migrations)

        insert_annotation(connection, document_id, message_id)
        insert_annotation(connection, other_document_id, message_id)
        with pytest.raises(IntegrityError):
            with connection.begin_nested():
                insert_annotation(connection, document_id, message_id)


def run_migrations(connection, migrations):
    for migration in migrations:
        connection.exec_driver_sql(migration.read_text(encoding="utf-8"))


def insert_document(connection, user_id, document_id, insert_user=True):
    if insert_user:
        connection.execute(text("insert into auth.users (id) values (:id)"), {"id": user_id})
    connection.execute(
        text("""
            insert into documents (id, user_id, title, display_name, file_type, file_size, storage_key, upload_status)
            values (:id, :user_id, 'notes.pdf', 'notes.pdf', 'pdf', 10, cast(:id as text), 'available')
        """),
        {"id": document_id, "user_id": user_id},
    )


def insert_conversation(connection, document_id):
    return connection.execute(
        text("insert into conversations (document_id, title) values (:id, 'Chat') returning id"),
        {"id": document_id},
    ).scalar_one()


def insert_message(connection, conversation_id, reader_context):
    context_json = None
    if reader_context is not None:
        context_json = json.dumps(reader_context)
    return connection.execute(
        text("""
            insert into messages (conversation_id, role, content, status, reader_context)
            values (:conversation_id, 'assistant', 'A', 'completed', cast(:context as jsonb))
            returning id
        """),
        {"conversation_id": conversation_id, "context": context_json},
    ).scalar_one()


def insert_annotation(connection, document_id, message_id):
    connection.execute(
        text("insert into annotations (document_id, message_id, content) values (:document_id, :message_id, 'Saved')"),
        {"document_id": document_id, "message_id": message_id},
    )


def read_context(connection, message_id):
    return connection.execute(
        text("select reader_context from messages where id = :id"),
        {"id": message_id},
    ).scalar_one()


def column_names(connection, table):
    rows = connection.execute(
        text("select column_name from information_schema.columns where table_name = :table"),
        {"table": table},
    )
    return {row[0] for row in rows}
