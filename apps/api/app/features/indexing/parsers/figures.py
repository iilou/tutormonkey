from collections.abc import Iterable
from io import BytesIO

from PIL import Image

from app.core.figure_numbers import split_caption
from app.features.indexing.parsers.captions import find_area_above, find_captions, find_nearest
from app.features.indexing.parsers.pages import Box, FigureBlock, TextLine

MIN_PAGE_SHARE = 0.03
MAX_PAGE_SHARE = 0.9
PICTURE_LONG_SIDE = 1200
PICTURE_QUALITY = 85
NEARLY_WHITE = 250
MAX_CAPTION = 600


def find_figures(page: Image.Image, lines: list[TextLine], pictures: list[Box]) -> list[FigureBlock]:
    captions = find_captions(lines)
    pictures = [keep_on_page(box, page) for box in pictures]
    placed = [(box, find_nearest(box, captions, page.height)) for box in pictures if is_figure_size(box, page)]
    with_picture = {caption for _, caption in placed}
    for caption in captions:
        area = None if caption in with_picture else find_area_above(caption, captions, lines)
        if area is not None:
            placed.append((area, caption))
    return cut_figures(page, [(box, caption.text if caption else "") for box, caption in placed])


def cut_figures(page: Image.Image, placed: list[tuple[Box, str]]) -> list[FigureBlock]:
    figures: list[tuple[Box, str]] = []
    boxes: dict[str, Box] = {}
    for placed_box, caption in placed:
        box = keep_on_page(placed_box, page)
        if not is_figure_size(box, page):
            continue
        if caption:
            boxes[caption] = join_boxes(boxes[caption], box) if caption in boxes else box
        else:
            figures.append((box, caption))
    figures += [(box, caption) for caption, box in boxes.items()]
    figures.sort(key=lambda figure: (figure[0].top, figure[0].left))
    return make_figures((crop(page, box), caption) for box, caption in figures)


def keep_on_page(box: Box, page: Image.Image) -> Box:
    return Box(
        min(max(box.left, 0), page.width),
        min(max(box.top, 0), page.height),
        min(max(box.right, 0), page.width),
        min(max(box.bottom, 0), page.height),
    )


def is_figure_size(box: Box, page: Image.Image) -> bool:
    return MIN_PAGE_SHARE <= box.area / (page.width * page.height) < MAX_PAGE_SHARE


def join_boxes(first: Box, second: Box) -> Box:
    return Box(
        min(first.left, second.left),
        min(first.top, second.top),
        max(first.right, second.right),
        max(first.bottom, second.bottom),
    )


def crop(page: Image.Image, box: Box) -> Image.Image:
    return page.crop((round(box.left), round(box.top), round(box.right), round(box.bottom)))


def make_figures(pictures: Iterable[tuple[Image.Image, str]]) -> list[FigureBlock]:
    return [make_figure(picture, caption) for picture, caption in pictures if not is_blank(picture)]


def is_blank(picture: Image.Image) -> bool:
    darkest, _ = picture.convert("L").getextrema()
    return darkest >= NEARLY_WHITE


def make_figure(picture: Image.Image, caption: str) -> FigureBlock:
    number, text = split_caption(" ".join(caption.split()))
    return FigureBlock(number, text[:MAX_CAPTION], save_picture(picture))


def save_picture(picture: Image.Image) -> bytes:
    small = picture.convert("RGB")
    small.thumbnail((PICTURE_LONG_SIDE, PICTURE_LONG_SIDE))
    output = BytesIO()
    small.save(output, format="JPEG", quality=PICTURE_QUALITY)
    return output.getvalue()
