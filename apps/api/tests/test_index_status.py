from datetime import timedelta
from uuid import UUID

import pytest
from sqlalchemy import func, select, update

from app.core.index_status import can_reindex, queue_for_indexing
from app.core.models import Document
from app.features.indexing.claims import claim_document, claim_next_document
from tests.courses import add_course
from tests.stored_documents import move_index_clock


def add_document(session, user_id: UUID, index_status: str, updated_minutes_ago: int = 0) -> Document:
    document = Document(
        user_id=user_id,
        course_id=add_course(session, user_id),
        title="notes.pdf",
        display_name="notes.pdf",
        file_type="pdf",
        file_size=1,
        storage_key=f"key-{user_id}",
        upload_status="available",
        index_status=index_status,
        index_error="x",
        index_attempts=2,
    )
    session.add(document)
    session.commit()
    moved_to = func.now() - timedelta(minutes=updated_minutes_ago)
    session.execute(update(Document).where(Document.id == document.id).values(index_updated_at=moved_to))
    session.commit()
    session.refresh(document)
    return document


@pytest.mark.parametrize("minutes_ago", [1, 4, 6, 30])
def test_retry_worker_and_claim_agree_on_stale_processing_documents(session, create_user, minutes_ago):
    user_id, _ = create_user()
    document = add_document(session, user_id, "processing", updated_minutes_ago=minutes_ago)

    retry_allowed = can_reindex(session, document)
    claimed = claim_document(session, document.id) is not None
    move_index_clock(session, document, minutes_ago * 60)
    taken_by_worker = claim_next_document(session) is not None

    assert retry_allowed == claimed == taken_by_worker


@pytest.mark.parametrize("status", ["ready", "failed"])
def test_finished_documents_can_always_be_reindexed(session, create_user, status):
    user_id, _ = create_user()
    document = add_document(session, user_id, status)

    assert can_reindex(session, document) is True


def test_a_fresh_queued_document_cannot_be_reindexed(session, create_user):
    user_id, _ = create_user()
    document = add_document(session, user_id, "queued", updated_minutes_ago=1)

    assert can_reindex(session, document) is False


def test_queue_for_indexing_resets_status_error_attempts_and_clock(session, create_user):
    user_id, _ = create_user()
    document = add_document(session, user_id, "failed", updated_minutes_ago=60)

    queue_for_indexing(document)
    session.commit()
    session.refresh(document)

    assert document.index_status == "queued"
    assert document.index_error is None
    assert document.index_attempts == 0
    assert document.index_updated_at == session.scalar(select(func.now()))
