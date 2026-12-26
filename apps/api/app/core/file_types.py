from dataclasses import dataclass
from typing import Literal

FileType = Literal["pdf", "slides"]
LocationKind = Literal["pdf", "slide"]


@dataclass(frozen=True)
class FileTypeSpec:
    extension: str
    signature: bytes
    location_kind: LocationKind


FILE_TYPES: dict[FileType, FileTypeSpec] = {
    "pdf": FileTypeSpec(extension=".pdf", signature=b"%PDF-", location_kind="pdf"),
    "slides": FileTypeSpec(extension=".pptx", signature=b"PK\x03\x04", location_kind="slide"),
}


def file_type_for_title(title: str) -> FileType | None:
    lower_title = title.lower()
    for file_type, spec in FILE_TYPES.items():
        if lower_title.endswith(spec.extension):
            return file_type
    return None


def guess_file_type(data: bytes, title: str) -> FileType | None:
    lower_title = title.lower()
    for file_type, spec in FILE_TYPES.items():
        has_signature = data.startswith(spec.signature)
        has_extension = lower_title.endswith(spec.extension)
        if has_signature or has_extension:
            return file_type
    return None
