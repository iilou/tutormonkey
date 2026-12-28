from datetime import timedelta
from uuid import UUID

import pytest
from sqlalchemy import func, update

from app.core.index_status import MAX_ATTEMPTS
from app.core.models import Document
from app.features.indexing.lambda_handler import handle_sweep
from app.features.indexing.sweeper import SWEEP_LIMIT, sweep_stuck_documents
from tests.courses import add_course


@pytest.fixture
def add_document(session, create_user):
    user_id, _ = create_user()
    count = 0

    def add(index_status: str, updated_minutes_ago: int, attempts: int = 0) -> Document:
        nonlocal count
        count += 1
        document = Document(
            user_id=user_id,
            course_id=add_course(session, user_id),
            title="notes.pdf",
            display_name="notes.pdf",
            file_type="pdf",
            file_size=10,
            storage_key=f"key-{user_id}-{count}",
            upload_status="available",
            index_status=index_status,
            index_attempts=attempts,
        )
        session.add(document)
        session.commit()
        moved_to = func.now() - timedelta(minutes=updated_minutes_ago)
        session.execute(update(Document).where(Document.id == document.id).values(index_updated_at=moved_to))
        session.commit()
        return document

    return add


def reloaded(session, document_id: UUID) -> Document:
    session.expire_all()
    return session.get(Document, document_id)


def test_old_queued_document_is_resent(session, add_document):
    document = add_document("queued", updated_minutes_ago=3)

    assert sweep_stuck_documents(session) == [document.id]


def test_fresh_queued_document_is_left_alone(session, add_document):
    add_document("queued", updated_minutes_ago=1)

    assert sweep_stuck_documents(session) == []


def test_resent_queued_rows_wait_before_the_next_resend(session, add_document):
    add_document("queued", updated_minutes_ago=3)

    sweep_stuck_documents(session)

    assert sweep_stuck_documents(session) == []


def test_stale_processing_under_the_cap_is_queued_again(session, add_document):
    document = add_document("processing", updated_minutes_ago=6, attempts=1)

    ids = sweep_stuck_documents(session)

    assert ids == [document.id]
    assert reloaded(session, document.id).index_status == "queued"


def test_fresh_processing_is_left_alone(session, add_document):
    document = add_document("processing", updated_minutes_ago=3, attempts=1)

    assert sweep_stuck_documents(session) == []
    assert reloaded(session, document.id).index_status == "processing"


def test_stale_processing_at_the_cap_is_failed(session, add_document):
    document = add_document("processing", updated_minutes_ago=6, attempts=MAX_ATTEMPTS)

    ids = sweep_stuck_documents(session)

    assert ids == []
    refreshed = reloaded(session, document.id)
    assert refreshed.index_status == "failed"
    assert refreshed.index_error == "Indexing failed repeatedly. Retry indexing."


@pytest.mark.parametrize("status", ["ready", "failed"])
def test_finished_documents_are_left_alone(session, add_document, status):
    document = add_document(status, updated_minutes_ago=60)

    assert sweep_stuck_documents(session) == []
    assert reloaded(session, document.id).index_status == status


def test_one_sweep_handles_a_limited_number_of_documents(session, add_document):
    for _ in range(SWEEP_LIMIT + 1):
        add_document("queued", updated_minutes_ago=3)

    assert len(sweep_stuck_documents(session)) == SWEEP_LIMIT


def test_handle_sweep_sends_each_document(session, add_document, fake_queue):
    document = add_document("queued", updated_minutes_ago=3)

    handle_sweep({}, None)

    assert fake_queue.sent == [document.id]
