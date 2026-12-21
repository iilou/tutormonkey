from dataclasses import dataclass
from typing import Literal

FileType = Literal["pdf", "slides", "text"]
LocationKind = Literal["pdf", "slide", "text"]


@dataclass(frozen=True)
class FileTypeSpec:
    extension: str | None
    signature: bytes | None
    location_kind: LocationKind


FILE_TYPES: dict[FileType, FileTypeSpec] = {
    "pdf": FileTypeSpec(extension=".pdf", signature=b"%PDF-", location_kind="pdf"),
    "slides": FileTypeSpec(extension=".pptx", signature=b"PK\x03\x04", location_kind="slide"),
    "text": FileTypeSpec(extension=None, signature=None, location_kind="text"),
}
FALLBACK_FILE_TYPE: FileType = "text"


def file_type_for_title(title: str) -> FileType:
    lower_title = title.lower()
    for file_type, spec in FILE_TYPES.items():
        if spec.extension is not None and lower_title.endswith(spec.extension):
            return file_type
    return FALLBACK_FILE_TYPE


def guess_file_type(data: bytes, title: str) -> FileType:
    lower_title = title.lower()
    for file_type, spec in FILE_TYPES.items():
        has_signature = spec.signature is not None and data.startswith(spec.signature)
        has_extension = spec.extension is not None and lower_title.endswith(spec.extension)
        if has_signature or has_extension:
            return file_type
    return FALLBACK_FILE_TYPE
