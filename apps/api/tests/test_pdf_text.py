import pytest

from app.features.indexing.errors import IndexingError
from app.features.indexing.parsers.pages import Page
from app.features.indexing.parsers.pdfium import MAX_PAGES, parse_pdf
from tests.pdfs import drop_page, make_pdf, text_stream


def test_pdf_pages_are_read_in_order():
    data = make_pdf([text_stream("First page"), text_stream("Second page")])

    pages = parse_pdf(data)

    assert [page.text.strip() for page in pages] == ["First page", "Second page"]


def test_empty_and_damaged_pages_keep_their_numbers():
    data = drop_page(make_pdf([text_stream("One"), text_stream("Two"), b"", text_stream("Four")]), 2)

    pages = parse_pdf(data)

    assert [(page.number, page.text.strip()) for page in pages] == [(1, "One"), (2, ""), (3, ""), (4, "Four")]
    assert pages[1:3] == [Page(2, []), Page(3, [])]


def test_words_hyphenated_across_lines_are_joined():
    data = make_pdf([text_stream("a summer spent proofread-", "ing the chapters")])

    pages = parse_pdf(data)

    assert "proofreading" in pages[0].text
    assert "￾" not in pages[0].text
    assert "\r" not in pages[0].text


def test_unreadable_pdf_cannot_be_indexed():
    with pytest.raises(IndexingError):
        parse_pdf(b"%PDF-1.4 not really a pdf")


def test_pdf_with_too_many_pages_cannot_be_indexed():
    data = make_pdf([b""] * (MAX_PAGES + 1))

    with pytest.raises(IndexingError, match="at most"):
        parse_pdf(data)
