from collections.abc import Callable
from dataclasses import dataclass


@dataclass(frozen=True)
class TextBlock:
    text: str


@dataclass(frozen=True)
class Page:
    number: int
    blocks: list[TextBlock]

    @property
    def text(self) -> str:
        return "\n".join(block.text for block in self.blocks)


Parser = Callable[[bytes], list[Page]]


def make_text_page(number: int, text: str) -> Page:
    blocks = [TextBlock(text)] if text else []
    return Page(number, blocks)
