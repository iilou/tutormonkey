from uuid import uuid4

import psycopg
from sqlalchemy import text

from conftest import TEST_DATABASE_URL
from migrate import MIGRATIONS, apply_migrations
from tests.courses import add_course


def insert_user(session, username: str | None = None):
    user_id = uuid4()
    session.execute(text('insert into neon_auth."user" (id) values (:id)'), {"id": user_id})
    session.execute(
        text("insert into profiles (user_id, username) values (:id, :username)"),
        {"id": user_id, "username": username},
    )
    return user_id


def count_profiles(session, user_id):
    return session.execute(
        text("select count(*) from profiles where user_id = :id"),
        {"id": user_id},
    ).scalar_one()


def test_deleting_neon_auth_user_deletes_profile(session):
    user_id = insert_user(session, "ada")

    session.execute(text('delete from neon_auth."user" where id = :id'), {"id": user_id})

    assert count_profiles(session, user_id) == 0


def test_deleting_a_document_deletes_its_sections(session):
    document_id = insert_document(session, insert_user(session))
    insert_section(session, document_id, 1, 1, 3, 0)

    session.execute(text("delete from documents where id = :id"), {"id": document_id})

    count = session.execute(text("select count(*) from document_sections")).scalar_one()
    assert count == 0


def test_migrations_are_recorded_and_not_applied_twice(database_engine):
    with psycopg.connect(TEST_DATABASE_URL, autocommit=True) as connection:
        applied_again = apply_migrations(connection)
        recorded = connection.execute("select version from schema_migrations order by version").fetchall()

    expected = [(path.stem,) for path in sorted(MIGRATIONS.glob("*.sql"))]
    assert applied_again == []
    assert recorded == expected


def insert_document(session, user_id):
    document_id = uuid4()
    session.execute(
        text("""
            insert into documents
                (id, user_id, course_id, title, display_name, file_type, file_size, storage_key, upload_status)
            values (:id, :user_id, :course_id, 'notes.pdf', 'notes.pdf', 'pdf', 10, cast(:id as text), 'available')
        """),
        {"id": document_id, "user_id": user_id, "course_id": add_course(session, user_id)},
    )
    return document_id


def insert_section(session, document_id, level, start_page, end_page, position):
    session.execute(
        text("""
            insert into document_sections (document_id, level, title, start_page, end_page, position)
            values (:document_id, :level, 'Vectors', :start_page, :end_page, :position)
        """),
        {
            "document_id": document_id,
            "level": level,
            "start_page": start_page,
            "end_page": end_page,
            "position": position,
        },
    )
