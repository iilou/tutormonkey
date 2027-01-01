from app.core.file_types import FileType
from app.features.indexing.chunking import TextChunk, chunk_pages, parse_file


def chunk_file(data: bytes, file_type: FileType) -> list[TextChunk]:
    return chunk_pages(parse_file(data, file_type), file_type)
