from io import BytesIO

from pptx import Presentation
from pptx.shapes.group import GroupShape

from app.features.indexing.errors import IndexingError
from app.features.indexing.parsers.pages import Page, make_text_page

MAX_SLIDE_TEXT = 60_000
UNREADABLE_SLIDES_MESSAGE = "The text in this presentation couldn't be read."


def parse_slides(data: bytes) -> list[Page]:
    try:
        presentation = Presentation(BytesIO(data))
        slide_texts = [read_slide(slide) for slide in presentation.slides]
    except Exception:
        raise IndexingError(UNREADABLE_SLIDES_MESSAGE) from None

    for slide_number, slide_text in enumerate(slide_texts, start=1):
        if len(slide_text) > MAX_SLIDE_TEXT:
            raise IndexingError(f"Slide {slide_number} has too much text to index.")
    return [make_text_page(number, slide_text) for number, slide_text in enumerate(slide_texts, start=1)]


def read_slide(slide) -> str:
    shape_texts = [text for text in read_shapes(slide.shapes) if text.strip()]
    slide_text = "\n".join(shape_texts)

    notes = read_notes(slide)
    if notes:
        slide_text = f"{slide_text}\n\nNotes:\n{notes}"
    return slide_text.strip()


def read_shapes(shapes) -> list[str]:
    texts = []
    for shape in shapes:
        if isinstance(shape, GroupShape):
            texts.extend(read_shapes(shape.shapes))
        elif shape.has_text_frame:
            texts.append(shape.text_frame.text)
        elif getattr(shape, "has_table", False):
            texts.extend(cell.text for row in shape.table.rows for cell in row.cells)
    return texts


def read_notes(slide) -> str:
    if not slide.has_notes_slide:
        return ""
    notes_frame = slide.notes_slide.notes_text_frame
    if notes_frame is None:
        return ""
    return notes_frame.text.strip()
