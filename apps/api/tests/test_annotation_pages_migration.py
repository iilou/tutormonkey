from sqlalchemy import text

from migrate import MIGRATIONS

MIGRATION = MIGRATIONS / "20261224100000_annotation_pages.sql"
UNDO = """
    alter table notes rename to annotations;
    alter table annotations rename constraint notes_message_key to annotations_message_key;
    alter table citations rename column note_id to annotation_id;
    alter table messages drop column document_id, drop column page;
    alter table annotations
        drop column course_id,
        add column document_id uuid not null references documents (id) on delete cascade;
    alter table annotations
        drop constraint annotations_message_key,
        drop column title,
        alter column created_at set default now(),
        add column sources jsonb not null default '[]',
        add constraint annotations_message_document_key unique (message_id, document_id);
    create index annotations_document_idx on annotations (document_id, created_at);
"""


def test_old_annotations_are_removed_and_chats_are_kept(session, client, create_user, upload_document):
    user_id, headers = create_user()
    document_id = upload_document(headers)["id"]
    session.execute(text(UNDO))
    conversation_id = session.scalar(
        text("insert into conversations (user_id, title) values (:id, 'Chat') returning id"), {"id": user_id}
    )
    message_id = session.scalar(
        text("""
            insert into messages (conversation_id, role, content, status)
            values (:id, 'assistant', 'Answer [[S1]]', 'completed') returning id
        """),
        {"id": conversation_id},
    )
    annotation_id = session.scalar(
        text("""
            insert into annotations (document_id, message_id, content)
            values (:document_id, :message_id, 'Answer [[S1]]') returning id
        """),
        {"document_id": document_id, "message_id": message_id},
    )
    add_citation = text("""
        insert into citations (message_id, annotation_id, document_id, position, source_id, location)
        values (:message_id, :annotation_id, :document_id, 0, 'S1', '{"kind": "pdf", "page": 1}')
    """)
    for owner in (
        {"message_id": message_id, "annotation_id": None},
        {"message_id": None, "annotation_id": annotation_id},
    ):
        session.execute(add_citation, {**owner, "document_id": document_id})

    session.execute(text(MIGRATION.read_text(encoding="utf-8")))

    assert session.scalar(text("select count(*) from annotations")) == 0
    assert list(session.scalars(text("select message_id from citations"))) == [message_id]
    assert session.execute(text("select document_id, page from messages")).all() == [(None, None)]
    assert session.scalar(text("select count(*) from documents")) == 1
