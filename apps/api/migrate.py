import sys
from pathlib import Path

import psycopg

from app.core.config import settings

MIGRATIONS = Path(__file__).resolve().parents[2] / "db" / "migrations"

CREATE_HISTORY = """
    create table if not exists public.schema_migrations (
        version text primary key,
        applied_at timestamptz not null default now()
    )
"""


def main():
    database_url = settings.database_url.replace("postgresql+psycopg://", "postgresql://")
    with psycopg.connect(database_url, autocommit=True, prepare_threshold=None) as connection:
        applied = apply_migrations(connection)
    print(f"Applied {len(applied)} migration(s).")


def apply_migrations(connection: psycopg.Connection) -> list[str]:
    connection.execute(CREATE_HISTORY)
    done = read_applied(connection)
    pending = [path for path in sorted(MIGRATIONS.glob("*.sql")) if path.stem not in done]
    for path in pending:
        apply_one(connection, path)
    return [path.stem for path in pending]


def read_applied(connection: psycopg.Connection) -> set[str]:
    rows = connection.execute("select version from public.schema_migrations").fetchall()
    return {row[0] for row in rows}


def apply_one(connection: psycopg.Connection, path: Path):
    print(f"Applying {path.name}", file=sys.stderr)
    with connection.transaction():
        connection.execute(path.read_text(encoding="utf-8"))
        connection.execute("insert into public.schema_migrations (version) values (%s)", (path.stem,))


if __name__ == "__main__":
    main()
