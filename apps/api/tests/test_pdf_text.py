from io import BytesIO

import pytest

from app.features.indexing.chunking import MAX_PAGES, IndexingError, read_pdf_pages

FONT = b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"


def make_pdf(page_streams: list[bytes]) -> bytes:
    objects = [b"<< /Type /Catalog /Pages 2 0 R >>", b"", FONT]
    page_references = []
    for stream in page_streams:
        page_number = len(objects) + 1
        page_references.append(f"{page_number} 0 R".encode())
        objects.append(make_page(page_number + 1))
        objects.append(b"<< /Length %d >>\nstream\n%s\nendstream" % (len(stream), stream))
    kids = b" ".join(page_references)
    objects[1] = b"<< /Type /Pages /Kids [%s] /Count %d >>" % (kids, len(page_streams))
    return write_objects(objects)


def make_page(contents_number: int) -> bytes:
    resources = b"/Resources << /Font << /F1 3 0 R >> >>"
    return b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] %s /Contents %d 0 R >>" % (
        resources,
        contents_number,
    )


def write_objects(objects: list[bytes]) -> bytes:
    output = BytesIO()
    output.write(b"%PDF-1.4\n")
    offsets = []
    for number, body in enumerate(objects, start=1):
        offsets.append(output.tell())
        output.write(b"%d 0 obj\n%s\nendobj\n" % (number, body))

    table_start = output.tell()
    output.write(b"xref\n0 %d\n0000000000 65535 f \n" % (len(objects) + 1))
    for offset in offsets:
        output.write(b"%010d 00000 n \n" % offset)
    output.write(b"trailer\n<< /Size %d /Root 1 0 R >>\n" % (len(objects) + 1))
    output.write(b"startxref\n%d\n%%%%EOF\n" % table_start)
    return output.getvalue()


def text_stream(*lines: str) -> bytes:
    shown = " 0 -14 Td ".join(f"({line}) Tj" for line in lines)
    return f"BT /F1 12 Tf 72 720 Td {shown} ET".encode()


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
