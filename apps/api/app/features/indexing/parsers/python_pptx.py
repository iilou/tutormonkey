from dataclasses import dataclass, replace
from io import BytesIO

from PIL import Image
from pptx import Presentation
from pptx.shapes.group import GroupShape
from pptx.shapes.picture import Picture

from app.core.figure_numbers import split_caption
from app.features.indexing.errors import IndexingError
from app.features.indexing.parsers.figures import MIN_PAGE_SHARE, make_figures
from app.features.indexing.parsers.pages import FigureBlock, Page, PictureReader, join_lines, make_text_page

MAX_SLIDE_TEXT = 60_000
UNREADABLE_SLIDES_MESSAGE = "The text in this presentation couldn't be read."


@dataclass(frozen=True)
class SlideContent:
    texts: list[str]
    pictures: list[Picture]
    notes: str
    area: int


def parse_slides(data: bytes, read_picture: PictureReader | None = None) -> list[Page]:
    pages = []
    for slide_number, slide in enumerate(read_slides(data), start=1):
        picture_texts = read_pictures(slide.pictures, read_picture) if read_picture else []
        slide_text = join_slide_text(slide, picture_texts)
        if len(slide_text) > MAX_SLIDE_TEXT:
            raise IndexingError(f"Slide {slide_number} has too much text to index.")
        page = make_text_page(slide_number, slide_text)
        pages.append(replace(page, blocks=[*page.blocks, *read_figures(slide)]))
    return pages


def read_slides(data: bytes) -> list[SlideContent]:
    try:
        presentation = Presentation(BytesIO(data))
        area = presentation.slide_width * presentation.slide_height
        return [read_slide(slide, area) for slide in presentation.slides]
    except Exception:
        raise IndexingError(UNREADABLE_SLIDES_MESSAGE) from None


def join_slide_text(slide: SlideContent, picture_texts: list[str]) -> str:
    slide_text = "\n".join(text for text in (*slide.texts, *picture_texts) if text.strip())
    if slide.notes:
        slide_text = f"{slide_text}\n\nNotes:\n{slide.notes}"
    return slide_text.strip()


def read_slide(slide, area: int) -> SlideContent:
    shapes = flatten_shapes(slide.shapes)
    texts = [text for shape in shapes for text in read_shape(shape)]
    pictures = [shape for shape in shapes if isinstance(shape, Picture)]
    return SlideContent(texts, pictures, read_notes(slide), area)


def flatten_shapes(shapes) -> list:
    flat = []
    for shape in shapes:
        if isinstance(shape, GroupShape):
            flat.extend(flatten_shapes(shape.shapes))
        else:
            flat.append(shape)
    return flat


def read_shape(shape) -> list[str]:
    if shape.has_text_frame:
        return [shape.text_frame.text]
    if getattr(shape, "has_table", False):
        return [cell.text for row in shape.table.rows for cell in row.cells]
    return []


def read_notes(slide) -> str:
    if not slide.has_notes_slide:
        return ""
    notes_frame = slide.notes_slide.notes_text_frame
    if notes_frame is None:
        return ""
    return notes_frame.text.strip()


def read_pictures(shapes: list[Picture], read_picture: PictureReader) -> list[str]:
    pictures = (open_visible_picture(shape) for shape in shapes)
    return [join_lines(read_picture(picture)) for picture in pictures if picture is not None]


def read_figures(slide: SlideContent) -> list[FigureBlock]:
    caption = find_slide_caption(slide.texts)
    large = [shape for shape in slide.pictures if shape.width * shape.height >= slide.area * MIN_PAGE_SHARE]
    pictures = (open_visible_picture(shape) for shape in large)
    return make_figures((picture, caption) for picture in pictures if picture is not None)


def find_slide_caption(texts: list[str]) -> str:
    numbered = [text for text in texts if split_caption(text)[0] is not None]
    return numbered[0] if numbered else "\n".join(texts)


def open_visible_picture(shape: Picture) -> Image.Image | None:
    try:
        picture = Image.open(BytesIO(shape.image.blob)).convert("RGBA")
    except (OSError, SyntaxError, ValueError, KeyError, Image.DecompressionBombError):
        return None

    left, right = visible_range(picture.width, shape.crop_left, shape.crop_right)
    top, bottom = visible_range(picture.height, shape.crop_top, shape.crop_bottom)
    if left >= right or top >= bottom:
        return None
    visible = picture.crop((left, top, right, bottom))
    on_white = Image.new("RGBA", visible.size, "white")
    on_white.alpha_composite(visible)
    return on_white.convert("RGB")


def visible_range(length: int, crop_start: float, crop_end: float) -> tuple[int, int]:
    start = round(length * max(crop_start, 0))
    end = round(length * (1 - max(crop_end, 0)))
    return start, end
