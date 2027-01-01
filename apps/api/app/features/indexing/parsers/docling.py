from __future__ import annotations

import logging
from collections import defaultdict
from collections.abc import Iterable, Iterator
from dataclasses import replace
from functools import cache
from io import BytesIO
from typing import TYPE_CHECKING

import pypdfium2 as pdfium

from app.core.figure_numbers import split_caption
from app.features.indexing.errors import IndexingError
from app.features.indexing.parsers.captions import Caption, find_nearest
from app.features.indexing.parsers.figures import cut_figures
from app.features.indexing.parsers.pages import Block, Box, FigureBlock, Page, PictureReader, TableBlock, TextBlock
from app.features.indexing.parsers.pdf_layout import open_page, render_page
from app.features.indexing.parsers.pdfium import MAX_PAGE_TEXT, count_pages
from app.features.indexing.parsers.python_pptx import (
    MAX_SLIDE_TEXT,
    join_slide_text,
    read_figures,
    read_pictures,
    read_slides,
)

if TYPE_CHECKING:
    from docling.document_converter import DocumentConverter
    from docling_core.types.doc import (
        DoclingDocument,
        InlineGroup,
        PictureItem,
        ProvenanceItem,
        TableCell,
        TableItem,
        TextItem,
    )
    from PIL import Image

LAYOUT_MODEL = "layout_heron_default"
LAYOUT_MODEL_REVISION = "8f39ad3c0b4c58e9c2d2c84a38465abf757272d8"

logger = logging.getLogger("indexing")


def parse_pdf(data: bytes) -> list[Page]:
    page_count = count_pages(data)
    document = convert_file(data, "document.pdf")
    blocks = read_blocks(document)
    figures = read_pdf_figures(data, document)
    pages = [Page(number, [*blocks[number], *figures[number]]) for number in range(1, page_count + 1)]
    for page in pages:
        if len(page.text) > MAX_PAGE_TEXT:
            raise IndexingError(f"Page {page.number} has too much text to index.")
    return pages


def parse_slides(data: bytes, read_picture: PictureReader) -> list[Page]:
    slides = read_slides(data)
    blocks = read_blocks(convert_file(data, "document.pptx"))
    pages = []
    for number, slide in enumerate(slides, start=1):
        pictures_and_notes = join_slide_text(replace(slide, texts=[]), read_pictures(slide.pictures, read_picture))
        extra = [TextBlock(pictures_and_notes)] if pictures_and_notes else []
        page = Page(number, [*blocks[number], *extra, *read_figures(slide)])
        if len(page.text) > MAX_SLIDE_TEXT:
            raise IndexingError(f"Slide {number} has too much text to index.")
        pages.append(page)
    return pages


def convert_file(data: bytes, name: str) -> DoclingDocument:
    from docling.datamodel.base_models import DocumentStream

    result = load_converter().convert(DocumentStream(name=name, stream=BytesIO(data)))
    for error in result.errors:
        logger.warning("Docling skipped part of a file: %s", error.error_message)
    return result.document


@cache
def load_converter() -> DocumentConverter:
    from docling.datamodel.base_models import InputFormat
    from docling.datamodel.pipeline_options import (
        LayoutObjectDetectionOptions,
        PdfPipelineOptions,
        RapidOcrOptions,
    )
    from docling.document_converter import DocumentConverter, PdfFormatOption

    layout = LayoutObjectDetectionOptions.from_preset(LAYOUT_MODEL)
    layout.model_spec.revision = LAYOUT_MODEL_REVISION
    options = PdfPipelineOptions(layout_options=layout, ocr_options=RapidOcrOptions(backend="onnxruntime"))
    return DocumentConverter(
        allowed_formats=[InputFormat.PDF, InputFormat.PPTX],
        format_options={InputFormat.PDF: PdfFormatOption(pipeline_options=options)},
    )


def read_pdf_figures(data: bytes, document: DoclingDocument) -> dict[int, list[FigureBlock]]:
    pictures: dict[int, list[PictureItem]] = defaultdict(list)
    for picture in document.pictures:
        if picture.prov:
            pictures[picture.prov[0].page_no].append(picture)

    figures: dict[int, list[FigureBlock]] = defaultdict(list)
    pdf = pdfium.PdfDocument(data)
    try:
        for number, on_page in pictures.items():
            with open_page(pdf, number) as page:
                if page is not None:
                    figures[number] = cut_page_figures(render_page(page).to_pil(), number, on_page, document)
    finally:
        pdf.close()
    return figures


def cut_page_figures(
    rendered: Image.Image, page_number: int, pictures: list[PictureItem], document: DoclingDocument
) -> list[FigureBlock]:
    captions = [
        Caption(item.text, place_on_page(item.prov[0], document, rendered))
        for item in document.texts
        if item.prov and item.prov[0].page_no == page_number and split_caption(item.text)[0] is not None
    ]
    placed = []
    for picture in pictures:
        box = place_on_page(picture.prov[0], document, rendered)
        caption = picture.caption_text(document)
        if split_caption(caption)[0] is None:
            nearest = find_nearest(box, captions, rendered.height)
            caption = nearest.text if nearest else caption
        placed.append((box, caption))
    return cut_figures(rendered, placed)


def place_on_page(place: ProvenanceItem, document: DoclingDocument, rendered: Image.Image) -> Box:
    size = document.pages[place.page_no].size
    box = place.bbox.to_top_left_origin(size.height)
    across, down = rendered.width / size.width, rendered.height / size.height
    return Box(box.l * across, box.t * down, box.r * across, box.b * down)


def read_blocks(document: DoclingDocument) -> dict[int, list[Block]]:
    from docling_core.types.doc import InlineGroup, TableItem, TextItem

    blocks: dict[int, list[Block]] = defaultdict(list)
    read_elsewhere = {caption.cref for table in document.tables for caption in table.captions}
    for item, _ in document.iterate_items(with_groups=True, traverse_pictures=True):
        if isinstance(item, TableItem):
            blocks[item.prov[0].page_no].append(read_table(item, document))
        elif isinstance(item, InlineGroup) and item.children:
            read_elsewhere.update(child.cref for child in item.children)
            add_texts(blocks, [read_inline_group(item, document)])
        elif isinstance(item, TextItem) and item.self_ref not in read_elsewhere:
            add_texts(blocks, split_by_page(item))
    return blocks


def add_texts(blocks: dict[int, list[Block]], texts: Iterable[tuple[int, str]]) -> None:
    for page_number, text in texts:
        if text.strip():
            blocks[page_number].append(TextBlock(text.strip()))


def split_by_page(item: TextItem) -> Iterator[tuple[int, str]]:
    marker = f"{item.marker} " if getattr(item, "enumerated", False) else ""
    if len(item.prov) == 1:
        yield item.prov[0].page_no, marker + item.text
        return
    for place in item.prov:
        start, end = place.charspan
        yield place.page_no, item.text[start:end]


def read_inline_group(group: InlineGroup, document: DoclingDocument) -> tuple[int, str]:
    parts = [child.resolve(document) for child in group.children]
    return parts[0].prov[0].page_no, "".join(part.text for part in parts)


def read_table(table: TableItem, document: DoclingDocument) -> TableBlock:
    grid = table.data.grid
    header_count = 0
    while header_count < len(grid) and any(cell.column_header for cell in grid[header_count]):
        header_count += 1
    header = [table.caption_text(document), *(join_cells(row) for row in grid[:header_count])]
    rows = [join_cells(row) for row in grid[header_count:]]
    return TableBlock(header="\n".join(line for line in header if line), rows=[row for row in rows if row])


def join_cells(row: list[TableCell]) -> str:
    cells = [cell for cell, left in zip(row, [None, *row], strict=False) if cell is not left]
    texts = [" ".join(cell.text.split()) for cell in cells]
    return " | ".join(texts) if any(texts) else ""
