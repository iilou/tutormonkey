from collections.abc import Callable
from dataclasses import dataclass

from PIL import Image


@dataclass(frozen=True)
class TextBlock:
    text: str


@dataclass(frozen=True)
class TableBlock:
    header: str
    rows: list[str]

    @property
    def text(self) -> str:
        return "\n".join(line for line in (self.header, *self.rows) if line)


@dataclass(frozen=True)
class FigureBlock:
    number: str | None
    caption: str
    picture: bytes
    description: str = ""


Block = TextBlock | TableBlock | FigureBlock


@dataclass(frozen=True)
class Page:
    number: int
    blocks: list[Block]

    @property
    def text(self) -> str:
        return "\n".join(block.text for block in self.blocks if not isinstance(block, FigureBlock))


@dataclass(frozen=True)
class Box:
    left: float
    top: float
    right: float
    bottom: float

    @property
    def width(self) -> float:
        return self.right - self.left

    @property
    def height(self) -> float:
        return self.bottom - self.top

    @property
    def area(self) -> float:
        return max(self.width, 0) * max(self.height, 0)


@dataclass(frozen=True)
class TextLine:
    text: str
    box: Box


Parser = Callable[[bytes], list[Page]]
PictureReader = Callable[[Image.Image], list[TextLine]]


def make_text_page(number: int, text: str) -> Page:
    blocks = [TextBlock(text)] if text else []
    return Page(number, blocks)


def join_lines(lines: list[TextLine]) -> str:
    return "\n".join(line.text for line in lines)
