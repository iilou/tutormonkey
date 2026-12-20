from uuid import UUID, uuid4

from sqlalchemy import func, select

from app.core.models import AiUsage, Document, DocumentSection
from app.features.indexing.backfill_sections import backfill_sections
from tests.pdfs import add_outline, make_pdf, text_stream

BOOK_PAGES = ["Vectors", "body text", "Matrices", "body text"]
BOOK_OUTLINE = [(1, "Vectors", 1), (1, "Matrices", 3)]


def add_document(
    session,
    user_id: UUID,
    fake_storage,
    data: bytes,
    file_type: str = "pdf",
    index_status: str = "ready",
    toc_status: str | None = None,
) -> Document:
    storage_key = f"{user_id}/{uuid4()}"
    fake_storage[storage_key] = data
    document = Document(
        user_id=user_id,
        title="book.pdf",
        display_name="book.pdf",
        file_type=file_type,
        file_size=len(data),
        storage_key=storage_key,
        upload_status="available",
        index_status=index_status,
        toc_status=toc_status,
    )
    session.add(document)
    session.commit()
    return document


def book(outline: list[tuple[int, str, int]]) -> bytes:
    pages = make_pdf([text_stream(text) for text in BOOK_PAGES])
    if not outline:
        return pages
    return add_outline(pages, outline)


def section_count(session, document: Document) -> int:
    query = select(func.count()).select_from(DocumentSection).where(DocumentSection.document_id == document.id)
    return session.scalar(query)


def test_backfill_fills_ready_pdfs_without_toc_status(session, create_user, fake_storage):
    user_id, _ = create_user()
    with_bookmarks = add_document(session, user_id, fake_storage, book(BOOK_OUTLINE))
    without_bookmarks = add_document(session, user_id, fake_storage, book([]))

    counts = backfill_sections(session)

    session.refresh(with_bookmarks)
    session.refresh(without_bookmarks)
    assert counts == {"accepted": 1, "missing": 1}
    assert with_bookmarks.toc_status == "accepted"
    assert without_bookmarks.toc_status == "missing"
    assert section_count(session, with_bookmarks) == 2


def test_backfill_skips_processed_unready_and_non_pdf_documents(session, create_user, fake_storage):
    user_id, _ = create_user()
    processed = add_document(session, user_id, fake_storage, book(BOOK_OUTLINE), toc_status="rejected")
    queued = add_document(session, user_id, fake_storage, book(BOOK_OUTLINE), index_status="queued")
    text_file = add_document(session, user_id, fake_storage, b"Plain notes.", file_type="text")

    counts = backfill_sections(session)

    assert counts == {}
    for document in (processed, queued, text_file):
        session.refresh(document)
        assert section_count(session, document) == 0
    assert processed.toc_status == "rejected"
    assert queued.toc_status is None
    assert text_file.toc_status is None


def test_backfill_leaves_unreadable_files_for_a_rerun(session, create_user, fake_storage):
    user_id, _ = create_user()
    missing_file = add_document(session, user_id, fake_storage, book(BOOK_OUTLINE))
    del fake_storage[missing_file.storage_key]

    counts = backfill_sections(session)

    session.refresh(missing_file)
    assert counts == {}
    assert missing_file.toc_status is None


def test_backfill_spends_no_credit(session, create_user, fake_storage):
    user_id, _ = create_user()
    add_document(session, user_id, fake_storage, book(BOOK_OUTLINE))
    usage_before = session.scalar(select(func.count()).select_from(AiUsage))

    backfill_sections(session)

    assert session.scalar(select(func.count()).select_from(AiUsage)) == usage_before
