import pytest

from app.core.index_status import MAX_ATTEMPTS
from app.features.indexing.worker import index_next_document
from tests.fakes import FailingEmbedder, fake_indexing_ai
from tests.stored_documents import move_index_clock, store_document

FAILING_AI = fake_indexing_ai(FailingEmbedder())


@pytest.fixture
def add_document(session, create_user, fake_storage):
    user_id, _ = create_user()

    def add(**changes):
        return store_document(session, user_id, fake_storage, **changes)

    return add


def test_the_worker_retries_after_a_minute_and_gives_up_after_three_failures(session, add_document):
    document = add_document()

    for attempt in range(1, MAX_ATTEMPTS):
        assert index_next_document(FAILING_AI) is True
        session.refresh(document)
        assert (document.index_status, document.index_attempts) == ("queued", attempt)
        assert index_next_document(FAILING_AI) is False
        move_index_clock(session, document, seconds_ago=61)

    assert index_next_document(FAILING_AI) is True
    session.refresh(document)
    assert document.index_status == "failed"
    assert document.index_error == "Indexing failed repeatedly. Retry indexing."


def test_the_worker_stops_starting_a_document_that_keeps_crashing_it(session, add_document):
    document = add_document(attempts=MAX_ATTEMPTS, updated_seconds_ago=61)

    index_next_document(fake_indexing_ai())

    session.refresh(document)
    assert document.index_status == "failed"


def test_the_worker_picks_up_an_abandoned_document(session, add_document):
    document = add_document(index_status="processing", attempts=1, updated_seconds_ago=360)

    index_next_document(fake_indexing_ai())

    session.refresh(document)
    assert (document.index_status, document.index_attempts) == ("ready", 2)


def test_the_worker_leaves_a_busy_document_alone(add_document):
    add_document(index_status="processing", attempts=1, updated_seconds_ago=240)

    assert index_next_document(fake_indexing_ai()) is False
