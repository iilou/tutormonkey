from uuid import uuid4

import pytest
from sqlalchemy import text
from sqlalchemy.engine import Connection
from sqlalchemy.exc import IntegrityError, ProgrammingError


def test_documents_migration_constraints_and_privileges(database: Connection) -> None:
    owner = uuid4()
    database.execute(text("insert into auth.users values (:id)"), {"id": owner})
    assert database.scalar(text("""
        select relrowsecurity from pg_class where oid = 'public.documents'::regclass
        """))
    for role in ("anon", "authenticated", "service_role"):
        for privilege in ("SELECT", "INSERT", "UPDATE", "DELETE"):
            assert not database.scalar(text(
                "select has_table_privilege(:role, 'public.documents', :privilege)"
            ), {"role": role, "privilege": privilege})
    with pytest.raises(ProgrammingError), database.begin_nested():
        database.exec_driver_sql("set local role authenticated")
        database.exec_driver_sql("select id from public.documents")

    insert_document = text("""
        insert into public.documents (user_id, title, file_type, file_size, storage_key)
        values (:owner, 'Example', 'pdf', :size, 'example-key')
        returning id, upload_status
        """)
    with pytest.raises(IntegrityError), database.begin_nested():
        database.execute(insert_document, {"owner": owner, "size": -1})
    with pytest.raises(IntegrityError), database.begin_nested():
        database.execute(insert_document, {"owner": uuid4(), "size": 0})

    document_id, status = database.execute(insert_document, {"owner": owner, "size": 0}).one()
    assert status == "pending"
    with pytest.raises(IntegrityError), database.begin_nested():
        database.execute(insert_document, {"owner": owner, "size": 0})
    with pytest.raises(IntegrityError), database.begin_nested():
        database.execute(text("update public.documents set upload_status = 'unknown'"))
    assert database.scalar(text("""
        update public.documents set updated_at = '2000-01-01Z'
        where id = :id returning updated_at = now()
        """), {"id": document_id})


@pytest.mark.parametrize("table", [
    "conversations", "messages", "annotations", "ai_requests", "daily_usage",
    "document_indexes", "document_chunks", "ingestion_jobs",
])
def test_application_tables_are_private(database: Connection, table: str) -> None:
    relation = f"public.{table}"
    assert database.scalar(text("""
        select relrowsecurity from pg_class where oid = cast(:relation as regclass)
        """), {"relation": relation})
    for role in ("anon", "authenticated", "service_role"):
        for privilege in ("SELECT", "INSERT", "UPDATE", "DELETE"):
            assert not database.scalar(text(
                "select has_table_privilege(:role, :relation, :privilege)"
            ), {"role": role, "relation": relation, "privilege": privilege})


def test_conversation_constraints(database: Connection) -> None:
    owner = uuid4()
    database.execute(text("insert into auth.users values (:id)"), {"id": owner})
    document_id = database.scalar(text("""
        insert into public.documents (user_id, title, file_type, file_size, storage_key)
        values (:owner, 'Example', 'text', 1, 'example-key')
        returning id
        """), {"owner": owner})
    insert_conversation = text("""
        insert into public.conversations (document_id, title) values (:document, :title)
        returning id
        """)
    with pytest.raises(IntegrityError), database.begin_nested():
        database.execute(insert_conversation, {"document": uuid4(), "title": "Orphan"})
    with pytest.raises(IntegrityError), database.begin_nested():
        database.execute(insert_conversation, {"document": document_id, "title": " "})
    conversation_id = database.scalar(
        insert_conversation, {"document": document_id, "title": "Conversation"},
    )
    insert_message = text("""
        insert into public.messages (conversation_id, role, content, status)
        values (:conversation, :role, '', :status)
        """)
    for conversation, role, status in (
        (uuid4(), "user", "completed"),
        (conversation_id, "user", "pending"),
        (conversation_id, "assistant", "unknown"),
        (conversation_id, "system", "completed"),
    ):
        with pytest.raises(IntegrityError), database.begin_nested():
            database.execute(insert_message, {
                "conversation": conversation, "role": role, "status": status,
            })
