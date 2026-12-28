from uuid import uuid4

import pytest
from sqlalchemy import select, text

from app.core.models import Note
from migrate import MIGRATIONS

MIGRATION = MIGRATIONS / "20261228100000_note_tree.sql"


class Notes:
    def __init__(self, client, headers, course_id) -> None:
        self.client = client
        self.headers = headers
        self.course_id = course_id
        self.ids: dict[str, str] = {}

    def add(self, title, inside=None, after=None):
        body = {
            "title": title,
            "content": f"About {title}",
            "parent_id": self.ids.get(inside),
            "after_id": self.ids.get(after),
        }
        response = self.client.post(f"/courses/{self.course_id}/notes", json=body, headers=self.headers)
        if response.status_code == 201:
            self.ids[title] = response.json()["id"]
        return response

    def move(self, title, inside=None, before=None, headers=None):
        body = {"parent_id": self.ids.get(inside), "before_id": self.ids.get(before)}
        return self.client.put(f"/notes/{self.ids[title]}/place", json=body, headers=headers or self.headers)

    def delete(self, title):
        return self.client.delete(f"/notes/{self.ids[title]}", headers=self.headers)

    def outline(self):
        notes = self.client.get(f"/courses/{self.course_id}/notes", headers=self.headers).json()
        levels = {None: 0}
        lines = []
        for note in notes:
            levels[note["id"]] = levels[note["parent_id"]] + 1
            lines.append("-" * levels[note["id"]] + note["title"])
        return lines


@pytest.fixture
def open_notes(client, create_user, upload_document):
    def open_for_new_student() -> Notes:
        _, headers = create_user()
        return Notes(client, headers, upload_document(headers)["course_id"])

    return open_for_new_student


@pytest.fixture
def notes(open_notes):
    notes = open_notes()
    notes.add("Storage")
    notes.add("Indexes", inside="Storage")
    notes.add("Hash", inside="Indexes")
    notes.add("Trees", inside="Indexes")
    notes.add("Scaling")
    return notes


def test_sections_are_listed_in_reading_order(notes):
    assert notes.outline() == ["-Storage", "--Indexes", "---Hash", "---Trees", "-Scaling"]


def test_a_new_section_can_go_after_a_sibling(notes):
    notes.add("Bitmap", inside="Indexes", after="Hash")

    assert notes.outline() == ["-Storage", "--Indexes", "---Hash", "---Bitmap", "---Trees", "-Scaling"]


def test_a_section_moves_with_everything_inside_it(notes):
    moved = notes.move("Indexes", inside="Scaling")

    assert moved.status_code == 200
    assert moved.json()["parent_id"] == notes.ids["Scaling"]
    assert notes.outline() == ["-Storage", "-Scaling", "--Indexes", "---Hash", "---Trees"]


def test_a_section_can_move_before_a_sibling_and_to_the_top_level(notes):
    notes.move("Trees", inside="Indexes", before="Hash")
    assert notes.outline()[2:4] == ["---Trees", "---Hash"]

    notes.move("Hash", before="Storage")
    assert notes.outline() == ["-Hash", "-Storage", "--Indexes", "---Trees", "-Scaling"]


@pytest.mark.parametrize("target", ["Storage", "Indexes", "Hash"])
def test_a_section_cannot_go_inside_itself(notes, target):
    before = notes.outline()

    assert notes.move("Storage", inside=target).status_code == 409
    assert notes.outline() == before


def test_sections_stop_at_four_levels(notes):
    assert notes.add("Buckets", inside="Hash").status_code == 201
    before = notes.outline()

    assert notes.add("Too deep", inside="Buckets").status_code == 409
    assert notes.move("Scaling", inside="Buckets").status_code == 409
    notes.add("Wrapper")
    assert notes.move("Storage", inside="Wrapper").status_code == 409
    assert notes.outline() == [*before, "-Wrapper"]


def test_places_in_other_courses_are_refused(client, notes, upload_document):
    elsewhere = Notes(client, notes.headers, upload_document(notes.headers)["course_id"])
    elsewhere.add("Elsewhere")
    notes.ids.update(elsewhere.ids)
    before = notes.outline()

    assert notes.add("New", inside="Elsewhere").status_code == 409
    assert notes.add("New", after="Elsewhere").status_code == 409
    assert notes.move("Scaling", inside="Elsewhere").status_code == 409
    assert notes.move("Scaling", before="Elsewhere").status_code == 409
    assert notes.outline() == before
    assert elsewhere.outline() == ["-Elsewhere"]


def test_other_students_cannot_move_sections_or_use_them_as_a_parent(notes, open_notes):
    stranger = open_notes()
    stranger.add("Theirs")
    before = notes.outline()

    assert notes.move("Scaling", inside="Storage", headers=stranger.headers).status_code == 404
    stranger.ids["Storage"] = notes.ids["Storage"]
    assert stranger.move("Theirs", inside="Storage").status_code == 409
    assert stranger.add("Sneaky", inside="Storage").status_code == 409
    assert notes.outline() == before


def test_a_missing_place_or_section_is_refused(notes):
    notes.ids["Gone"] = str(uuid4())

    assert notes.move("Gone").status_code == 404
    assert notes.move("Scaling", inside="Gone").status_code == 409


def test_deleting_a_section_deletes_everything_inside_it(notes, session):
    assert notes.delete("Indexes").status_code == 204

    assert notes.outline() == ["-Storage", "-Scaling"]
    assert len(session.scalars(select(Note.id)).all()) == 2


def test_order_has_no_gaps_after_moves_and_deletes(notes, session):
    for title in ["Three", "Four", "Five"]:
        notes.add(title)
    notes.move("Five", before="Storage")
    notes.move("Three", inside="Scaling")
    notes.delete("Storage")

    rows = session.execute(select(Note.title, Note.position).where(Note.parent_id.is_(None)).order_by(Note.position))
    assert [tuple(row) for row in rows] == [("Five", 0), ("Scaling", 1), ("Four", 2)]


def test_old_notes_stay_at_the_top_level_newest_first(notes, session):
    session.execute(text("delete from notes"))
    session.execute(
        text("""
            set constraints all immediate;
            alter table notes drop constraint notes_parent_fkey, drop constraint notes_id_course_key,
                drop column parent_id, drop column position;
            create index notes_course_idx on notes (course_id, created_at desc);
        """)
    )
    for day, title in enumerate(["Oldest", "Middle", "Newest"], start=1):
        session.execute(
            text("insert into notes (course_id, title, content, created_at) values (:course, :title, 'Kept', :at)"),
            {"course": notes.course_id, "title": title, "at": f"2026-12-0{day}"},
        )

    session.execute(text(MIGRATION.read_text(encoding="utf-8")))

    assert notes.outline() == ["-Newest", "-Middle", "-Oldest"]
    assert set(session.scalars(text("select content from notes"))) == {"Kept"}
