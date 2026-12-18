from uuid import uuid4

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

NEON_AUTH_MIGRATION = "20261218200000_neon_auth.sql"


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


def test_username_must_be_unique(session):
    insert_user(session, "ada")

    with pytest.raises(IntegrityError):
        with session.begin_nested():
            insert_user(session, "ada")


@pytest.mark.parametrize("username", ["ab", "has space", "has-dash", "a" * 25, "émile", "Ada"])
def test_invalid_username_is_rejected(session, username):
    with pytest.raises(IntegrityError):
        with session.begin_nested():
            insert_user(session, username)


def test_profile_needs_a_neon_auth_user(session):
    with pytest.raises(IntegrityError):
        with session.begin_nested():
            session.execute(text("insert into profiles (user_id) values (:id)"), {"id": uuid4()})


def test_deleting_neon_auth_user_deletes_profile(session):
    user_id = insert_user(session, "ada")

    session.execute(text('delete from neon_auth."user" where id = :id'), {"id": user_id})

    assert count_profiles(session, user_id) == 0


def test_supabase_auth_functions_are_gone(session):
    query = text("select count(*) from pg_proc where proname in ('create_profile', 'email_for_username')")

    assert session.execute(query).scalar_one() == 0


def test_migration_keeps_existing_profiles(schema_before):
    engine, new_migrations = schema_before(NEON_AUTH_MIGRATION)
    user_id = uuid4()
    with engine.begin() as connection:
        connection.execute(text("insert into auth.users (id) values (:id)"), {"id": user_id})
        connection.execute(text("update profiles set username = 'ada' where user_id = :id"), {"id": user_id})
        for migration in new_migrations:
            connection.exec_driver_sql(migration.read_text(encoding="utf-8"))
        username = connection.execute(
            text("select username from profiles where user_id = :id"),
            {"id": user_id},
        ).scalar_one()

    assert username == "ada"
