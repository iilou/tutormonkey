from collections import defaultdict
from collections.abc import Iterable
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.models import Course, Note

MAX_LEVELS = 4
CHANGED_MESSAGE = "These notes have changed. Check them and try again."
TOO_DEEP_MESSAGE = f"Sections can only go {MAX_LEVELS} levels deep."


class NoteTree:
    def __init__(self, notes: Iterable[Note]) -> None:
        self.parents: dict[UUID, UUID | None] = {}
        self.children: dict[UUID | None, list[UUID]] = defaultdict(list)
        for note in notes:
            self.parents[note.id] = note.parent_id
            self.children[note.parent_id].append(note.id)

    def __contains__(self, note_id: UUID) -> bool:
        return note_id in self.parents

    def siblings_in(self, parent_id: UUID | None) -> list[UUID]:
        return list(self.children.get(parent_id, []))

    def branch(self, note_id: UUID) -> list[UUID]:
        ids = [note_id]
        for child_id in self.siblings_in(note_id):
            ids.extend(self.branch(child_id))
        return ids

    def reading_order(self) -> list[UUID]:
        ids = []
        for note_id in self.siblings_in(None):
            ids.extend(self.branch(note_id))
        return ids

    def level(self, note_id: UUID | None) -> int:
        return len(self.path(note_id))

    def path(self, note_id: UUID | None) -> list[UUID]:
        steps = []
        while note_id is not None:
            steps.append(note_id)
            note_id = self.parents[note_id]
        return steps[::-1]

    def height(self, note_id: UUID) -> int:
        child_heights = [self.height(child_id) for child_id in self.siblings_in(note_id)]
        return 1 + max(child_heights, default=0)


def load_notes(db: Session, course_id: UUID) -> list[Note]:
    query = select(Note).where(Note.course_id == course_id).order_by(Note.position, Note.created_at, Note.id)
    return list(db.scalars(query))


def load_tree(db: Session, course_id: UUID) -> NoteTree:
    return NoteTree(load_notes(db, course_id))


def lock_tree(db: Session, course_id: UUID) -> NoteTree:
    course = db.scalar(select(Course.id).where(Course.id == course_id).with_for_update(key_share=True))
    if course is None:
        raise HTTPException(status_code=404, detail="Course not found.")
    db.expire_all()
    return load_tree(db, course_id)


def check_parent(tree: NoteTree, parent_id: UUID | None, height: int) -> None:
    if parent_id is None:
        return
    if parent_id not in tree:
        raise HTTPException(status_code=409, detail=CHANGED_MESSAGE)
    if tree.level(parent_id) + height > MAX_LEVELS:
        raise HTTPException(status_code=409, detail=TOO_DEEP_MESSAGE)


def add_to_tree(db: Session, tree: NoteTree, note: Note, after_id: UUID | None = None) -> None:
    check_parent(tree, note.parent_id, height=1)
    siblings = tree.siblings_in(note.parent_id)
    index = len(siblings)
    if after_id is not None:
        index = find_index(siblings, after_id) + 1
    note.position = index
    db.add(note)
    db.flush()
    siblings.insert(index, note.id)
    save_order(db, siblings)


def move_in_tree(db: Session, tree: NoteTree, note: Note, parent_id: UUID | None, before_id: UUID | None) -> None:
    is_inside_itself = parent_id in tree.branch(note.id)
    if is_inside_itself:
        raise HTTPException(status_code=409, detail="A section can't go inside itself.")
    check_parent(tree, parent_id, tree.height(note.id))

    old_siblings = [sibling_id for sibling_id in tree.siblings_in(note.parent_id) if sibling_id != note.id]
    siblings = [sibling_id for sibling_id in tree.siblings_in(parent_id) if sibling_id != note.id]
    index = len(siblings)
    if before_id is not None:
        index = find_index(siblings, before_id)
    siblings.insert(index, note.id)
    if parent_id != note.parent_id:
        save_order(db, old_siblings)
    note.parent_id = parent_id
    db.flush()
    save_order(db, siblings)


def find_index(siblings: list[UUID], note_id: UUID) -> int:
    if note_id not in siblings:
        raise HTTPException(status_code=409, detail=CHANGED_MESSAGE)
    return siblings.index(note_id)


def save_order(db: Session, siblings: list[UUID]) -> None:
    if siblings:
        db.execute(update(Note), [{"id": note_id, "position": index} for index, note_id in enumerate(siblings)])
