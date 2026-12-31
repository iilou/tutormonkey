from functools import partial

from app.core.config import settings
from app.core.file_types import FileType
from app.features.indexing.parsers import docling
from app.features.indexing.parsers.pages import Parser
from app.features.indexing.parsers.pdfium import parse_pdf
from app.features.indexing.parsers.python_pptx import parse_slides
from app.features.indexing.parsers.rapidocr import read_picture

PARSERS: dict[FileType, dict[str, Parser]] = {
    "pdf": {
        "pdfium": parse_pdf,
        "pdfium-rapidocr": partial(parse_pdf, read_picture=read_picture),
        "docling": docling.parse_pdf,
    },
    "slides": {
        "python-pptx": parse_slides,
        "python-pptx-rapidocr": partial(parse_slides, read_picture=read_picture),
        "docling": partial(docling.parse_slides, read_picture=read_picture),
    },
}
PARSERS_WITHOUT_OCR = {"pdfium", "python-pptx"}


def choose_parser(file_type: FileType) -> Parser:
    return PARSERS[file_type][chosen_parser_name(file_type)]


def can_read_scans(file_type: FileType) -> bool:
    return chosen_parser_name(file_type) not in PARSERS_WITHOUT_OCR


def chosen_parser_name(file_type: FileType) -> str:
    names: dict[FileType, str] = {"pdf": settings.pdf_parser, "slides": settings.slides_parser}
    return names[file_type]
