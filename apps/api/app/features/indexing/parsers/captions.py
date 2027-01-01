from dataclasses import dataclass
from statistics import median

from app.core.figure_numbers import split_caption
from app.features.indexing.parsers.pages import Box, TextLine

MAX_LINE_GAP = 1.0
MAX_GAP_AFTER_LABEL = 3.0
MAX_CAPTION_DISTANCE = 0.08
BODY_LINE_SHARE = 0.6
MIN_AREA_LINES = 3


@dataclass(frozen=True)
class Caption:
    text: str
    box: Box


def find_captions(lines: list[TextLine]) -> list[Caption]:
    return [read_caption(line, lines) for line in lines if split_caption(line.text)[0] is not None]


def read_caption(first: TextLine, lines: list[TextLine]) -> Caption:
    texts = [first.text]
    box = first.box
    below = sorted((line for line in lines if line.box.top > first.box.top), key=lambda line: line.box.top)
    for line in below:
        if not overlaps(line.box, box) or line.box.top < box.bottom - first.box.height / 2:
            continue
        gap = line.box.top - box.bottom
        is_label_alone = not split_caption(" ".join(texts))[1]
        max_gap = first.box.height * (MAX_GAP_AFTER_LABEL if is_label_alone else MAX_LINE_GAP)
        if gap > max_gap or split_caption(line.text)[0] is not None:
            break
        texts.append(line.text)
        box = Box(
            min(box.left, line.box.left), box.top, max(box.right, line.box.right), max(box.bottom, line.box.bottom)
        )
    return Caption(" ".join(texts), box)


def overlaps(first: Box, second: Box) -> bool:
    return first.left < second.right and second.left < first.right


def find_nearest(picture: Box, captions: list[Caption], page_height: float) -> Caption | None:
    reach = page_height * MAX_CAPTION_DISTANCE
    slack = page_height * 0.01
    beside = [caption for caption in captions if overlaps(caption.box, picture)]
    below = [(caption.box.top - picture.bottom, caption) for caption in beside]
    above = [(picture.top - caption.box.bottom, caption) for caption in beside]
    for distances in (below, above):
        near = [(distance, caption) for distance, caption in distances if -slack <= distance <= reach]
        if near:
            return min(near, key=lambda item: item[0])[1]
    return None


def find_area_above(caption: Caption, captions: list[Caption], lines: list[TextLine]) -> Box | None:
    column = [line.box for line in lines if overlaps(line.box, caption.box)]
    body_width = max(caption.box.width, median(box.width for box in column))
    body = [box for box in column if box.width >= body_width * BODY_LINE_SHARE]
    edges = [box for box in (*body, *(other.box for other in captions)) if overlaps(box, caption.box)]
    top = max((box.bottom for box in edges if box.bottom <= caption.box.top), default=0)
    area = Box(min(box.left for box in body), top, max(box.right for box in body), caption.box.top)
    line_height = median(box.height for box in column)
    return area if area.height >= line_height * MIN_AREA_LINES else None
