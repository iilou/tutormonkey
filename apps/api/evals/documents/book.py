from io import BytesIO

from pypdf import PageObject, PdfReader, PdfWriter
from pypdf.generic import DecodedStreamObject, NameObject, NumberObject
from reportlab.pdfgen.canvas import Canvas

from evals.documents.plan import NOTICE, Chapter

NOTICE_SIZE = 7
NOTICE_HEIGHT = 24


def take_chapter(book: PdfReader, chapter: Chapter) -> bytes:
    writer = PdfWriter()
    writer.append(book, pages=(chapter.first_page - 1, chapter.last_page), import_outline=True)
    writer.metadata = {"/Title": chapter.title}
    for page_number, image_index in chapter.blanked:
        blank_image(writer, writer.pages[page_number - chapter.first_page], image_index)
    notice = PdfReader(BytesIO(notice_page(writer.pages[0]))).pages[0]
    for page in writer.pages:
        page.merge_page(notice)
    writer.compress_identical_objects(remove_duplicates=True, remove_unreferenced=True)
    output = BytesIO()
    writer.write(output)
    return output.getvalue()


def blank_image(writer: PdfWriter, page: PageObject, image_index: int) -> None:
    images = page["/Resources"]["/XObject"]
    name = list(images)[image_index]
    white = DecodedStreamObject()
    white.set_data(b"\xff")
    white.update(
        {
            NameObject("/Type"): NameObject("/XObject"),
            NameObject("/Subtype"): NameObject("/Image"),
            NameObject("/Width"): NumberObject(1),
            NameObject("/Height"): NumberObject(1),
            NameObject("/ColorSpace"): NameObject("/DeviceGray"),
            NameObject("/BitsPerComponent"): NumberObject(8),
        }
    )
    images[NameObject(name)] = writer._add_object(white)


def notice_page(page: PageObject) -> bytes:
    width, height = float(page.mediabox.width), float(page.mediabox.height)
    output = BytesIO()
    canvas = Canvas(output, pagesize=(width, height), invariant=1)
    draw_notice(canvas, width)
    canvas.save()
    return output.getvalue()


def draw_notice(canvas: Canvas, page_width: float) -> None:
    canvas.setFont("Helvetica", NOTICE_SIZE)
    canvas.setFillGray(0.4)
    canvas.drawCentredString(page_width / 2, NOTICE_HEIGHT, NOTICE)
