from io import BytesIO

import pytest
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

from app.services import document_extraction
from app.services.document_extraction import ExtractionFailed, extract_chunks


def text_pdf(*pages: str | None) -> bytes:
    writer = PdfWriter()
    for value in pages:
        page = writer.add_blank_page(width=360, height=360)
        if value is not None:
            page[NameObject("/Resources")] = DictionaryObject({
                NameObject("/Font"): DictionaryObject({
                    NameObject("/F1"): DictionaryObject({
                        NameObject("/Type"): NameObject("/Font"),
                        NameObject("/Subtype"): NameObject("/Type1"),
                        NameObject("/BaseFont"): NameObject("/Helvetica"),
                    }),
                }),
            })
            stream = DecodedStreamObject()
            stream.set_data(f"BT /F1 12 Tf 72 100 Td ({value}) Tj ET".encode("ascii"))
            page.replace_contents(stream)
    output = BytesIO()
    writer.write(output)
    return output.getvalue()


def test_pdf_chunks_keep_original_pages():
    chunks = extract_chunks(text_pdf("First page", None, "Third page"), "pdf")
    assert [(chunk.content, chunk.location.page) for chunk in chunks] == [
        ("First page", 1), ("Third page", 3),
    ]
    with pytest.raises(ExtractionFailed, match="no_extractable_text"):
        extract_chunks(text_pdf(None), "pdf")


def test_text_locations_match_utf16_reader_offsets_after_bom_and_overlap():
    source = " \r\n" + "Seedling 🌱\r\n" * 130
    chunks = extract_chunks(source.encode("utf-8-sig"), "text")
    original = source.encode("utf-16-le")
    assert len(chunks) > 1
    assert chunks[0].location.start == 3
    assert chunks[1].location.start < chunks[0].location.end
    for chunk in chunks:
        start, end = chunk.location.start, chunk.location.end
        assert original[start * 2:end * 2].decode("utf-16-le") == chunk.content


def test_extraction_fails_at_configured_limits(monkeypatch):
    monkeypatch.setattr(document_extraction, "MAX_CHUNKS", 1)
    with pytest.raises(ExtractionFailed, match="extraction_limit"):
        extract_chunks(b"a" * 2000, "text")
    monkeypatch.setattr(document_extraction, "MAX_PAGE_CONTENT_BYTES", 8)
    with pytest.raises(ExtractionFailed, match="extraction_limit"):
        extract_chunks(text_pdf("Too much page content"), "pdf")
