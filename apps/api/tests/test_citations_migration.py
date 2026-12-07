import json
from uuid import uuid4

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

from conftest import MIGRATIONS, TEST_DATABASE_URL

FIRST_NEW_MIGRATION = "20261207000000"
MIGRATION_DATABASE = "tutormonkey_migration_test"
AUTH_SETUP = """
    create schema auth;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb);
"""


@pytest.fixture
def old_schema(database_engine):
    url = make_url(TEST_DATABASE_URL).set(drivername="postgresql+psycopg")
    admin_engine = create_engine(url.set(database="postgres"), isolation_level="AUTOCOMMIT")
    with admin_engine.connect() as connection:
        connection.execute(text(f"drop database if exists {MIGRATION_DATABASE} with (force)"))
        connection.execute(text(f"create database {MIGRATION_DATABASE}"))

    engine = create_engine(url.set(database=MIGRATION_DATABASE))
    old_migrations, new_migrations = split_migrations()
    with engine.begin() as connection:
        connection.exec_driver_sql("set search_path = public, extensions")
        connection.exec_driver_sql(AUTH_SETUP)
        for migration in old_migrations:
            connection.exec_driver_sql(migration.read_text(encoding="utf-8"))

    yield engine, new_migrations

    engine.dispose()
    with admin_engine.connect() as connection:
        connection.execute(text(f"drop database if exists {MIGRATION_DATABASE} with (force)"))
    admin_engine.dispose()


def test_migration_moves_json_citations_into_rows(old_schema):
    engine, new_migrations = old_schema
    user_id = uuid4()
    document_id = uuid4()
    deleted_document_id = uuid4()
    with engine.begin() as connection:
        connection.exec_driver_sql("set search_path = public, extensions")
        message_id, annotation_id = seed_old_rows(connection, user_id, document_id, deleted_document_id)
        for migration in new_migrations:
            connection.exec_driver_sql(migration.read_text(encoding="utf-8"))

        display_name = connection.execute(text("select display_name from documents")).scalar_one()
        message_rows = find_citations(connection, "message_id", message_id)
        annotation_rows = find_citations(connection, "annotation_id", annotation_id)
        total_rows = connection.execute(text("select count(*) from citations")).scalar_one()
        message_columns = column_names(connection, "messages")

    assert display_name == "notes.pdf"
    assert message_rows == [
        ("S1", 0, document_id, {"kind": "pdf", "page": 2}),
        ("S3", 1, None, {"kind": "pdf", "page": 5}),
    ]
    assert annotation_rows == [("S1", 0, document_id, {"kind": "pdf", "page": 2})]
    assert total_rows == 3
    assert "citations" not in message_columns


def split_migrations():
    migrations = sorted(MIGRATIONS.glob("*.sql"))
    old_migrations = [migration for migration in migrations if migration.name < FIRST_NEW_MIGRATION]
    new_migrations = [migration for migration in migrations if migration.name >= FIRST_NEW_MIGRATION]
    return old_migrations, new_migrations


def seed_old_rows(connection, user_id, document_id, deleted_document_id):
    connection.execute(text("insert into auth.users (id) values (:id)"), {"id": user_id})
    connection.execute(
        text("""
            insert into documents (id, user_id, title, file_type, file_size, storage_key, upload_status)
            values (:id, :user_id, 'notes.pdf', 'pdf', 10, 'key', 'available')
        """),
        {"id": document_id, "user_id": user_id},
    )
    conversation_id = connection.execute(
        text("insert into conversations (document_id, title) values (:id, 'Chat') returning id"),
        {"id": document_id},
    ).scalar_one()

    kept = {
        "source_id": "S1",
        "document_id": str(document_id),
        "title": "notes.pdf",
        "location": {"kind": "pdf", "page": 2},
    }
    gone = {
        "source_id": "S3",
        "document_id": str(deleted_document_id),
        "title": "gone.pdf",
        "location": {"kind": "pdf", "page": 5},
    }
    message_id = insert_message(connection, conversation_id, [kept, gone])
    insert_message(connection, conversation_id, None)
    insert_message(connection, conversation_id, "null")
    annotation_id = connection.execute(
        text("""
            insert into annotations (document_id, message_id, content, citations)
            values (:document_id, null, 'Saved', cast(:citations as jsonb))
            returning id
        """),
        {"document_id": document_id, "citations": json.dumps([kept])},
    ).scalar_one()
    return message_id, annotation_id


def insert_message(connection, conversation_id, citations):
    citations_json = citations
    if isinstance(citations, list):
        citations_json = json.dumps(citations)
    return connection.execute(
        text("""
            insert into messages (conversation_id, role, content, status, citations)
            values (:conversation_id, 'assistant', 'A', 'completed', cast(:citations as jsonb))
            returning id
        """),
        {"conversation_id": conversation_id, "citations": citations_json},
    ).scalar_one()


def find_citations(connection, column, owner_id):
    rows = connection.execute(
        text(
            f"select source_id, position, document_id, location from citations where {column} = :id order by position"
        ),
        {"id": owner_id},
    )
    return [tuple(row) for row in rows]


def column_names(connection, table):
    rows = connection.execute(
        text("select column_name from information_schema.columns where table_name = :table"),
        {"table": table},
    )
    return {row[0] for row in rows}
