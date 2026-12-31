import pytest

from app.core.config import settings
from app.features.indexing.chunking import chunk_file
from app.features.indexing.parsers.pages import Page, TextBlock
from app.features.indexing.parsers.registry import PARSERS


@pytest.fixture
def use_parser(monkeypatch):
    def use(file_type: str, setting: str, pages: list[Page]) -> None:
        monkeypatch.setitem(PARSERS[file_type], "fake", lambda data: pages)
        monkeypatch.setattr(settings, setting, "fake")

    return use


@pytest.mark.parametrize(
    ("file_type", "setting", "location"),
    [
        ("pdf", "pdf_parser", {"kind": "pdf", "page": 7}),
        ("slides", "slides_parser", {"kind": "slide", "slide": 7}),
    ],
)
def test_the_parser_in_settings_reads_the_file(use_parser, file_type, setting, location):
    use_parser(file_type, setting, [Page(2, []), Page(7, [TextBlock("From the new parser")])])

    chunks = chunk_file(b"any file", file_type)

    assert [(chunk.text, chunk.location) for chunk in chunks] == [("From the new parser", location)]


def test_text_blocks_of_a_page_share_a_chunk_but_pages_do_not(use_parser):
    pages = [Page(1, [TextBlock("A heading"), TextBlock("Its paragraph")]), Page(2, [TextBlock("Next page")])]
    use_parser("pdf", "pdf_parser", pages)

    chunks = chunk_file(b"any file", "pdf")

    assert [chunk.text for chunk in chunks] == ["A heading\nIts paragraph", "Next page"]
