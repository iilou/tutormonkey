import pytest

from app.features.indexing.chunking import MAX_PAGES, IndexingError, read_pdf_pages
from tests.pdfs import make_pdf, text_stream


def test_pdf_pages_are_read_in_order():
    data = make_pdf([text_stream("First page"), text_stream("Second page")])

    pages = read_pdf_pages(data)

    assert [page.strip() for page in pages] == ["First page", "Second page"]


def test_words_hyphenated_across_lines_are_joined():
    data = make_pdf([text_stream("a summer spent proofread-", "ing the chapters")])

    pages = read_pdf_pages(data)

    assert "proofreading" in pages[0]
    assert "￾" not in pages[0]
    assert "\r" not in pages[0]


def test_unreadable_pdf_cannot_be_indexed():
    with pytest.raises(IndexingError):
        read_pdf_pages(b"%PDF-1.4 not really a pdf")


def test_pdf_with_too_many_pages_cannot_be_indexed():
    data = make_pdf([b""] * (MAX_PAGES + 1))

    with pytest.raises(IndexingError, match="at most"):
        read_pdf_pages(data)
