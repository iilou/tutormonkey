import json
from dataclasses import replace
from uuid import UUID

from sqlalchemy import select

from app.core.models import Document, DocumentSection
from app.features.indexing import sections
from app.features.indexing.processing import process_document
from app.features.indexing.service import index_document
from tests.fakes import FakeEmbedder
from tests.pdfs import add_outline, make_pdf, text_stream

BOOK_PAGES = ["Vectors", "Dot product", "body text", "Matrices", "body text", "Spaces"]
BOOK_OUTLINE = [(1, "Vectors", 1), (2, "Dot product", 2), (1, "Matrices", 4), (1, "Spaces", 6)]


def book(outline: list[tuple[int, str, int]]) -> bytes:
    pages = make_pdf([text_stream(text) for text in BOOK_PAGES])
    if not outline:
        return pages
    return add_outline(pages, outline)


def add_document(session, user_id: UUID, fake_storage, data: bytes, file_type: str = "pdf") -> Document:
    storage_key = f"{user_id}/book"
    fake_storage[storage_key] = data
    document = Document(
        user_id=user_id,
        title="book.pdf",
        display_name="book.pdf",
        file_type=file_type,
        file_size=len(data),
        storage_key=storage_key,
        upload_status="available",
        index_status="processing",
    )
    session.add(document)
    session.commit()
    return document


def stored_sections(session, document: Document) -> list[DocumentSection]:
    query = select(DocumentSection).where(DocumentSection.document_id == document.id).order_by(DocumentSection.position)
    return list(session.scalars(query))


def test_indexing_a_pdf_stores_accepted_sections(session, create_user, fake_storage):
    user_id, _ = create_user()
    document = add_document(session, user_id, fake_storage, book(BOOK_OUTLINE))

    index_document(session, document, FakeEmbedder())

    rows = stored_sections(session, document)
    assert document.toc_status == "accepted"
    assert [(row.level, row.title, row.start_page, row.end_page) for row in rows] == [
        (1, "Vectors", 1, 3),
        (2, "Dot product", 2, 3),
        (1, "Matrices", 4, 5),
        (1, "Spaces", 6, 6),
    ]
    assert rows[1].parent_id == rows[0].id
    assert rows[0].parent_id is None


def test_indexing_a_pdf_without_bookmarks_is_missing(session, create_user, fake_storage):
    user_id, _ = create_user()
    document = add_document(session, user_id, fake_storage, book([]))

    index_document(session, document, FakeEmbedder())

    assert document.toc_status == "missing"
    assert stored_sections(session, document) == []


def test_indexing_a_pdf_with_offset_bookmarks_is_rejected(session, create_user, fake_storage):
    user_id, _ = create_user()
    offset_outline = [(1, "Vectors", 3), (1, "Matrices", 5), (1, "Spaces", 6)]
    document = add_document(session, user_id, fake_storage, book(offset_outline))

    index_document(session, document, FakeEmbedder())

    assert document.toc_status == "rejected"
    assert stored_sections(session, document) == []


def test_indexing_a_pdf_with_backwards_siblings_is_rejected(session, create_user, fake_storage):
    user_id, _ = create_user()
    backwards_outline = [(1, "Matrices", 4), (1, "Vectors", 1)]
    document = add_document(session, user_id, fake_storage, book(backwards_outline))

    index_document(session, document, FakeEmbedder())

    assert document.toc_status == "rejected"
    assert stored_sections(session, document) == []


def test_indexing_text_leaves_toc_status_null(session, create_user, fake_storage):
    user_id, _ = create_user()
    document = add_document(session, user_id, fake_storage, b"Plain notes.", file_type="text")

    index_document(session, document, FakeEmbedder())

    assert document.index_status == "ready"
    assert document.toc_status is None
    assert stored_sections(session, document) == []


def test_reindexing_replaces_sections(session, create_user, fake_storage):
    user_id, _ = create_user()
    document = add_document(session, user_id, fake_storage, book(BOOK_OUTLINE))
    index_document(session, document, FakeEmbedder())

    fake_storage[document.storage_key] = book([(1, "Matrices", 4), (1, "Spaces", 6)])
    index_document(session, document, FakeEmbedder())

    assert [row.title for row in stored_sections(session, document)] == ["Matrices", "Spaces"]


def test_outline_errors_do_not_fail_indexing(session, create_user, fake_storage, monkeypatch):
    user_id, _ = create_user()
    document = add_document(session, user_id, fake_storage, book(BOOK_OUTLINE))
    index_document(session, document, FakeEmbedder())

    def broken_outline(document):
        raise RuntimeError("Malformed outline.")

    monkeypatch.setattr(sections, "read_outline", broken_outline)
    index_document(session, document, FakeEmbedder())

    assert document.index_status == "ready"
    assert document.toc_status == "error"
    assert stored_sections(session, document) == []


def test_index_span_reports_toc_status(session, create_user, fake_storage, langfuse_client, span_exporter):
    user_id, _ = create_user()
    document = add_document(session, user_id, fake_storage, book(BOOK_OUTLINE))
    langfuse_client.flush()
    span_exporter.clear()

    process_document(session, document, FakeEmbedder())

    langfuse_client.flush()
    root = next(span for span in span_exporter.get_finished_spans() if span.name == "index-document")
    output = json.loads(root.attributes["langfuse.observation.output"])
    assert output["toc_status"] == "accepted"
    assert output["sections"] == 4


def test_indexing_rejects_outlines_whose_pages_go_backwards_across_levels(session, create_user, fake_storage):
    user_id, _ = create_user()
    child_past_next_chapter = [(1, "Vectors", 1), (2, "Dot product", 6), (1, "Matrices", 4)]
    document = add_document(session, user_id, fake_storage, book(child_past_next_chapter))

    index_document(session, document, FakeEmbedder())

    assert document.toc_status == "rejected"
    assert stored_sections(session, document) == []


def test_indexing_rejects_children_that_start_before_their_parent(session, create_user, fake_storage):
    user_id, _ = create_user()
    child_before_parent = [(1, "Matrices", 4), (2, "Dot product", 2), (1, "Spaces", 6)]
    document = add_document(session, user_id, fake_storage, book(child_before_parent))

    index_document(session, document, FakeEmbedder())

    assert document.toc_status == "rejected"
    assert stored_sections(session, document) == []


def test_sections_the_database_refuses_do_not_fail_indexing(session, create_user, fake_storage, monkeypatch):
    user_id, _ = create_user()
    document = add_document(session, user_id, fake_storage, book(BOOK_OUTLINE))
    real_build_sections = sections.build_sections

    def nul_titles(entries, page_count):
        drafts = real_build_sections(entries, page_count)
        return [replace(draft, title=f"{draft.title}\x00") for draft in drafts]

    monkeypatch.setattr(sections, "build_sections", nul_titles)
    index_document(session, document, FakeEmbedder())

    assert document.index_status == "ready"
    assert document.toc_status == "error"
    assert stored_sections(session, document) == []
