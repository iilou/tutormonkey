from dataclasses import dataclass

from app.core.config import settings


@dataclass(frozen=True)
class ParserPair:
    pdf: str
    slides: str


PARSER_PAIRS = {
    "pdfium": ParserPair(pdf="pdfium", slides="python-pptx"),
    "rapidocr": ParserPair(pdf="pdfium-rapidocr", slides="python-pptx-rapidocr"),
    "docling": ParserPair(pdf="docling", slides="docling"),
}


def use_parser(name: str) -> None:
    pair = PARSER_PAIRS[name]
    settings.pdf_parser = pair.pdf
    settings.slides_parser = pair.slides
