import json
from uuid import uuid4

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError, ProgrammingError


def insert_user(session, email: str, username: str | None = None):
    user_id = uuid4()
    metadata = {}
    if username is not None:
        metadata["username"] = username
    session.execute(
        text("insert into auth.users (id, email, raw_user_meta_data) values (:id, :email, cast(:metadata as jsonb))"),
        {"id": user_id, "email": email, "metadata": json.dumps(metadata)},
    )
    return user_id


def find_username(session, user_id):
    return session.execute(
        text("select username from public.profiles where user_id = :id"),
        {"id": user_id},
    ).scalar_one()


def email_for_username(session, username: str):
    return session.execute(
        text("select public.email_for_username(:username)"),
        {"username": username},
    ).scalar_one()


def test_signup_creates_profile_with_lowercase_username(session):
    user_id = insert_user(session, "ada@example.com", "Ada_Lovelace")

    assert find_username(session, user_id) == "ada_lovelace"


def test_google_signup_creates_profile_without_username(session):
    user_id = insert_user(session, "grace@example.com")

    assert find_username(session, user_id) is None


def test_username_differing_only_in_case_is_rejected(session):
    insert_user(session, "ada@example.com", "ada")

    with pytest.raises(IntegrityError):
        with session.begin_nested():
            insert_user(session, "other@example.com", "ADA")


@pytest.mark.parametrize("username", ["ab", "has space", "has-dash", "a" * 25, "émile"])
def test_invalid_username_is_rejected(session, username):
    with pytest.raises(IntegrityError):
        with session.begin_nested():
            insert_user(session, "bad@example.com", username)


def test_email_for_username_finds_email_case_insensitively(session):
    insert_user(session, "ada@example.com", "ada")

    assert email_for_username(session, "ADA") == "ada@example.com"


def test_email_for_unknown_username_is_null(session):
    assert email_for_username(session, "nobody") is None


def test_deleting_user_deletes_profile(session):
    user_id = insert_user(session, "ada@example.com", "ada")

    session.execute(text("delete from auth.users where id = :id"), {"id": user_id})

    remaining = session.execute(
        text("select count(*) from public.profiles where user_id = :id"),
        {"id": user_id},
    ).scalar_one()
    assert remaining == 0


@pytest.mark.parametrize("role", ["anon", "authenticated"])
def test_browser_roles_cannot_look_up_emails(session, role):
    insert_user(session, "ada@example.com", "ada")

    with pytest.raises(ProgrammingError, match="permission denied"):
        with session.begin_nested():
            session.execute(text(f"set local role {role}"))
            email_for_username(session, "ada")


@pytest.mark.parametrize("role", ["anon", "authenticated"])
def test_browser_roles_cannot_read_profiles(session, role):
    insert_user(session, "ada@example.com", "ada")

    with pytest.raises(ProgrammingError, match="permission denied"):
        with session.begin_nested():
            session.execute(text(f"set local role {role}"))
            session.execute(text("select username from public.profiles")).all()


def test_service_role_can_look_up_emails(session):
    insert_user(session, "ada@example.com", "ada")

    with session.begin_nested():
        session.execute(text("set local role service_role"))
        email = email_for_username(session, "ada")

    assert email == "ada@example.com"
