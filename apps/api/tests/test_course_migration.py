from uuid import UUID

from sqlalchemy import text

from migrate import MIGRATIONS

MIGRATION = MIGRATIONS / "20261227100000_course_required.sql"
UNDO = """
    alter table documents
        alter column course_id drop not null,
        drop constraint documents_course_id_fkey,
        add constraint documents_course_id_fkey foreign key (course_id) references courses (id) on delete set null;
    drop index courses_unsorted_key;
    drop index courses_user_name_key;
    alter table courses drop column is_unsorted;
    create unique index courses_user_name_key on courses (user_id, lower(name));
"""


def test_loose_documents_move_to_unsorted_and_empty_courses_go(session, client, create_user, upload_document):
    _, headers = create_user()
    _, tidy_headers = create_user()
    kept = upload_document(headers, title="kept.pdf")
    loose = [upload_document(headers, title=title)["id"] for title in ("a.pdf", "b.pdf")]
    upload_document(tidy_headers)
    session.execute(text(UNDO))
    session.execute(text("update documents set course_id = null where id = any(:ids)"), {"ids": loose})

    session.execute(text(MIGRATION.read_text(encoding="utf-8")))
    session.commit()

    courses = client.get("/courses", headers=headers).json()
    assert [(course["is_unsorted"], len(course["documents"])) for course in courses] == [(False, 1), (True, 2)]
    assert courses[0]["id"] == kept["course_id"]
    assert [course["is_unsorted"] for course in client.get("/courses", headers=tidy_headers).json()] == [False]


NOTES_MIGRATION = MIGRATIONS / "20261227110000_course_notes.sql"
UNDO_NOTES = """
    delete from notes;
    alter table notes
        drop column course_id,
        add column document_id uuid not null references documents (id) on delete cascade,
        add column page integer not null;
"""


def test_notes_move_to_the_course_of_their_document(session, client, create_user, upload_document):
    _, headers = create_user()
    documents = [upload_document(headers) for _ in range(2)]
    session.execute(text(UNDO_NOTES))
    add_note = text("insert into notes (document_id, page, title, content) values (:id, 3, :title, 'Text')")
    for title, document in zip(["First", "Second"], documents, strict=True):
        session.execute(add_note, {"id": document["id"], "title": title})

    session.execute(text(NOTES_MIGRATION.read_text(encoding="utf-8")))

    notes = session.execute(text("select title, course_id from notes order by title")).all()
    assert notes == [("First", UUID(documents[0]["course_id"])), ("Second", UUID(documents[1]["course_id"]))]
