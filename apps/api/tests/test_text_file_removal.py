import json

import pytest
from sqlalchemy import text

from migrate import MIGRATIONS
from tests.courses import add_course

MIGRATION = MIGRATIONS / "20261224090000_pdf_and_slides_only.sql"
ALLOW_TEXT_FILES = """
    alter table documents drop constraint documents_file_type_check;
    alter table documents add constraint documents_file_type_check check (file_type in ('pdf', 'text', 'slides'));
"""


@pytest.fixture
def add_document(session, create_user):
    session.execute(text(ALLOW_TEXT_FILES))
    user_id, _ = create_user()

    def add(file_type: str):
        return session.scalar(
            text("""
                insert into documents
                    (user_id, course_id, title, display_name, file_type, file_size, storage_key, upload_status)
                values (:user_id, :course_id, 'a', 'a', :file_type, 1, gen_random_uuid()::text, 'available')
                returning id
            """),
            {"user_id": user_id, "course_id": add_course(session, user_id), "file_type": file_type},
        )

    return add


@pytest.fixture
def message_id(session, create_user):
    user_id, _ = create_user()
    conversation_id = session.scalar(
        text("insert into conversations (user_id, title) values (:id, 'Chat') returning id"), {"id": user_id}
    )
    return session.scalar(
        text("""
            insert into messages (conversation_id, role, content, status)
            values (:id, 'assistant', 'Both [[S1]] [[S2]]', 'completed') returning id
        """),
        {"id": conversation_id},
    )


def cite(session, message_id, document_id, position: int, location: dict) -> None:
    session.execute(
        text("""
            insert into citations (message_id, document_id, position, source_id, location)
            values (:message_id, :document_id, :position, :source_id, :location)
        """),
        {
            "message_id": message_id,
            "document_id": document_id,
            "position": position,
            "source_id": f"S{position + 1}",
            "location": json.dumps(location),
        },
    )


def test_only_text_files_and_their_citations_are_removed(session, add_document, message_id):
    pdf_id = add_document("pdf")
    slides_id = add_document("slides")
    text_id = add_document("text")
    cite(session, message_id, pdf_id, 0, {"kind": "pdf", "page": 1})
    cite(session, message_id, text_id, 1, {"kind": "text", "start": 0, "end": 5})

    session.execute(text(MIGRATION.read_text(encoding="utf-8")))

    assert set(session.scalars(text("select id from documents"))) == {pdf_id, slides_id}
    assert list(session.scalars(text("select source_id from citations"))) == ["S1"]
    assert session.scalar(text("select count(*) from messages")) == 1
