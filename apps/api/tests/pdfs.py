from io import BytesIO
from textwrap import wrap

from PIL import Image
from pypdf import PdfReader, PdfWriter
from pypdf.generic import ArrayObject, NameObject, NumberObject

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


def picture_pdf(*pictures: Image.Image) -> bytes:
    first, *others = pictures or [Image.new("RGB", (850, 1100), "white")]
    output = BytesIO()
    first.save(output, format="PDF", save_all=True, append_images=others)
    return output.getvalue()


def drop_page(pdf: bytes, page: int) -> bytes:
    objects_before_pages = 3
    number = objects_before_pages + 2 * (page - 1) + 1
    return pdf.replace(b"\n%d 0 obj\n<< /Type /Page " % number, b"\n%d 0 obj\n<< /Type /Gone " % number)


def text_stream(*lines: str) -> bytes:
    shown = " 0 -14 Td ".join(f"({line}) Tj" for line in lines)
    return f"BT /F1 12 Tf 72 720 Td {shown} ET".encode()


def text_pdf(text: str) -> bytes:
    lines = wrap(text, width=90)
    pages = [lines[start : start + 40] for start in range(0, len(lines), 40)]
    return make_pdf([text_stream(*page) for page in pages] or [text_stream("")])


def add_outline(pdf: bytes, entries: list[tuple[int, str, int | None]], use_actions: bool = False) -> bytes:
    writer = PdfWriter(clone_from=PdfReader(BytesIO(pdf)))
    latest_at_level = {}
    for level, title, page in entries:
        parent = latest_at_level.get(level - 1)
        item = writer.add_outline_item(title, 0, parent=parent)
        point_at(writer, item.get_object(), page, use_actions)
        latest_at_level[level] = item
    output = BytesIO()
    writer.write(output)
    return output.getvalue()


def point_at(writer: PdfWriter, item, page: int | None, use_actions: bool) -> None:
    action = item.pop("/A").get_object()
    if page is None:
        return
    is_real_page = 1 <= page <= len(writer.pages)
    if is_real_page:
        target = writer.pages[page - 1].indirect_reference
    else:
        target = NumberObject(page - 1)
    destination = ArrayObject([target, NameObject("/Fit")])
    if use_actions:
        action[NameObject("/D")] = destination
        item[NameObject("/A")] = action
    else:
        item[NameObject("/Dest")] = destination
