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
