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


Block = TextBlock | TableBlock


@dataclass(frozen=True)
class Page:
    number: int
    blocks: list[Block]

    @property
    def text(self) -> str:
        return "\n".join(block.text for block in self.blocks)


Parser = Callable[[bytes], list[Page]]
PictureReader = Callable[[Image.Image], str]


def make_text_page(number: int, text: str) -> Page:
    blocks = [TextBlock(text)] if text else []
    return Page(number, blocks)
