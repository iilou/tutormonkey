import argparse
import sys
from pathlib import Path
from urllib.parse import urlsplit

import boto3
import psycopg
from botocore.config import Config
from botocore.exceptions import ClientError
from dotenv import dotenv_values
from psycopg import sql

from migrate import apply_migrations

API = Path(__file__).resolve().parent
NEON_AUTH_TABLES = API.parents[1] / "infra" / "local" / "neon_auth.sql"
LOCAL_HOSTS = ("localhost", "127.0.0.1")
SAFE_ACCOUNT_COLUMNS = ("id", "accountId", "providerId", "userId", "password", "createdAt", "updatedAt")

OWN_DOCUMENTS = "document_id in (select id from public.documents where user_id = {user})"
OWN_COURSES = "course_id in (select id from public.courses where user_id = {user})"
OWN_CONVERSATIONS = "conversation_id in (select id from public.conversations where user_id = {user})"
OWN_NOTES = """
    note_id in (select id from public.notes where course_id in
        (select id from public.courses where user_id = {user}))
"""
OWN_CITATIONS = """
    message_id in (select id from public.messages where conversation_id in
        (select id from public.conversations where user_id = {user}))
    or note_id in (select id from public.notes where course_id in
        (select id from public.courses where user_id = {user}))
"""
TABLES = [
    ("neon_auth", "user", "id = {user}"),
    ("neon_auth", "account", """"userId" = {user} and "providerId" = 'credential'"""),
    ("public", "profiles", "user_id = {user}"),
    ("public", "courses", "user_id = {user}"),
    ("public", "documents", "user_id = {user}"),
    ("public", "bookmarks", OWN_DOCUMENTS),
    ("public", "document_sections", OWN_DOCUMENTS),
    ("public", "chunks", OWN_DOCUMENTS),
    ("public", "conversations", "user_id = {user}"),
    ("public", "messages", OWN_CONVERSATIONS),
    ("public", "notes", OWN_COURSES),
    ("public", "citations", OWN_CITATIONS),
    ("public", "note_page_links", OWN_NOTES),
    ("public", "quizzes", "user_id = {user}"),
    ("public", "quiz_questions", "user_id = {user}"),
    ("public", "ai_usage", "user_id = {user}"),
]


def main():
    parser = argparse.ArgumentParser(description="Copy one hosted account into the local database and storage.")
    parser.add_argument("username")
    parser.add_argument("--replace", action="store_true", help="erase the local database first")
    options = parser.parse_args()

    hosted = dotenv_values(API / ".env")
    local = dotenv_values(API / ".env.local")
    check_target(local)

    with psycopg.connect(local["DATABASE_URL"], prepare_threshold=None) as target:
        prepare_database(target, options.replace)
        with psycopg.connect(hosted["DATABASE_URL"], prepare_threshold=None) as source:
            source.read_only = True
            source.isolation_level = psycopg.IsolationLevel.REPEATABLE_READ
            user_id = find_user(source, options.username)
            for schema, table, condition in TABLES:
                count = copy_table(source, target, schema, table, condition, user_id)
                print(f"{schema}.{table}: {count}")
        copy_files(hosted, local, find_files(target))


def check_target(local: dict[str, str | None]):
    for name in ("DATABASE_URL", "R2_ENDPOINT_URL"):
        host = urlsplit(local.get(name) or "").hostname
        if host not in LOCAL_HOSTS:
            sys.exit(f"{name} in apps/api/.env.local must point at this machine.")


def prepare_database(target: psycopg.Connection, replace: bool):
    if replace:
        target.execute("drop schema if exists neon_auth cascade")
        target.execute("drop schema public cascade")
        target.execute("create schema public")
    exists = target.execute("select to_regclass('public.profiles') is not null").fetchone()[0]
    if exists:
        sys.exit("The local database is already set up. Pass --replace to erase it and copy again.")
    target.execute(NEON_AUTH_TABLES.read_text(encoding="utf-8"))
    apply_migrations(target)


def find_user(source: psycopg.Connection, username: str):
    row = source.execute("select user_id from public.profiles where username = %s", (username,)).fetchone()
    if row is None:
        sys.exit(f"No hosted account is named {username}.")
    return row[0]


def copy_table(source, target, schema: str, table: str, condition: str, user_id) -> int:
    columns = read_columns(target, schema, table)
    if columns != read_columns(source, schema, table):
        sys.exit(f"{schema}.{table} has different columns locally and hosted. Update the local schema first.")
    if table == "account":
        columns = set(SAFE_ACCOUNT_COLUMNS)

    names = sql.SQL(", ").join(sql.Identifier(name) for name in sorted(columns))
    where = sql.SQL(condition).format(user=sql.Literal(user_id))
    name = sql.Identifier(schema, table)
    read = sql.SQL("copy (select {} from {} where {}) to stdout").format(names, name, where)
    write = sql.SQL("copy {} ({}) from stdin").format(name, names)
    with source.cursor() as reader, target.cursor() as writer:
        with reader.copy(read) as rows, writer.copy(write) as output:
            for row in rows:
                output.write(row)
        return writer.rowcount


def read_columns(connection: psycopg.Connection, schema: str, table: str) -> set[str]:
    rows = connection.execute(
        """
        select column_name from information_schema.columns
        where table_schema = %s and table_name = %s and is_generated = 'NEVER'
        """,
        (schema, table),
    )
    return {row[0] for row in rows}


def find_files(target: psycopg.Connection) -> list[str]:
    rows = target.execute("""
        select storage_key from public.documents where upload_status = 'available'
        union select cover_key from public.documents where cover_key is not null
        union select avatar_key from public.profiles where avatar_key is not null
    """)
    return [row[0] for row in rows]


def copy_files(hosted: dict, local: dict, keys: list[str]):
    source = open_storage(hosted, f"https://{hosted['R2_ACCOUNT_ID']}.r2.cloudflarestorage.com")
    target = open_storage(local, local["R2_ENDPOINT_URL"])
    create_bucket(target, local["R2_BUCKET_NAME"])
    for key in keys:
        file = source.get_object(Bucket=hosted["R2_BUCKET_NAME"], Key=key)
        content = file["Body"].read()
        target.put_object(Bucket=local["R2_BUCKET_NAME"], Key=key, Body=content, ContentType=file["ContentType"])
    print(f"files: {len(keys)}")


def open_storage(env: dict, endpoint: str):
    return boto3.client(
        "s3",
        endpoint_url=endpoint,
        region_name="auto",
        aws_access_key_id=env["R2_ACCESS_KEY_ID"],
        aws_secret_access_key=env["R2_SECRET_ACCESS_KEY"],
        config=Config(s3={"addressing_style": "path"}, request_checksum_calculation="when_required"),
    )


def create_bucket(target, name: str):
    try:
        target.head_bucket(Bucket=name)
    except ClientError:
        target.create_bucket(Bucket=name)


if __name__ == "__main__":
    main()
