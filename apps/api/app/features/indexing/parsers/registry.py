from app.core.config import settings
from app.core.file_types import FileType
from app.features.indexing.parsers.pages import Parser
from app.features.indexing.parsers.pdfium import parse_pdf
from app.features.indexing.parsers.python_pptx import parse_slides

PARSERS: dict[FileType, dict[str, Parser]] = {
    "pdf": {"pdfium": parse_pdf},
    "slides": {"python-pptx": parse_slides},
}


def choose_parser(file_type: FileType) -> Parser:
    chosen: dict[FileType, str] = {"pdf": settings.pdf_parser, "slides": settings.slides_parser}
    return PARSERS[file_type][chosen[file_type]]
