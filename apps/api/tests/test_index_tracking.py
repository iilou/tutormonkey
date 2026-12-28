from datetime import timedelta
from uuid import UUID

from sqlalchemy import func, select, update

from app.core.models import Document
from tests.courses import add_course


def add_document(session, user_id: UUID) -> Document:
    document = Document(
        user_id=user_id,
        course_id=add_course(session, user_id),
        title="notes.pdf",
        display_name="notes.pdf",
        file_type="pdf",
        file_size=10,
        storage_key=f"key-{user_id}",
        upload_status="available",
        index_status="queued",
    )
    session.add(document)
    session.commit()
    return document


def move_index_updated_at(session, document: Document, minutes_ago: int):
    moved_to = func.now() - timedelta(minutes=minutes_ago)
    session.execute(update(Document).where(Document.id == document.id).values(index_updated_at=moved_to))
    session.commit()
    session.refresh(document)
    return document.index_updated_at


def test_new_document_starts_with_zero_attempts(session, create_user):
    user_id, _ = create_user()
    document = add_document(session, user_id)

    session.refresh(document)

    assert document.index_attempts == 0
    assert document.index_updated_at is not None


def test_changing_index_status_stamps_index_updated_at(session, create_user):
    user_id, _ = create_user()
    document = add_document(session, user_id)
    move_index_updated_at(session, document, minutes_ago=60)

    session.execute(update(Document).where(Document.id == document.id).values(index_status="processing"))
    session.commit()
    session.refresh(document)

    assert document.index_updated_at == session.scalar(select(func.now()))


def test_other_updates_leave_index_updated_at_alone(session, create_user):
    user_id, _ = create_user()
    document = add_document(session, user_id)
    hour_ago = move_index_updated_at(session, document, minutes_ago=60)

    session.execute(update(Document).where(Document.id == document.id).values(display_name="renamed.pdf"))
    session.commit()
    session.refresh(document)

    assert document.index_updated_at == hour_ago
