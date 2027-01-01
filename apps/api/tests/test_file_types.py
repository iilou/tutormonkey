import re
from typing import get_args

import pytest
from sqlalchemy import text

from app.core.file_types import FILE_TYPES, FileType, file_type_for_title, guess_file_type
from app.core.schemas import Location
from app.features.courses.schemas import CourseDocumentOut
from app.features.documents.file_check import FILE_CHECKS
from app.features.documents.schemas import DocumentOut
from app.features.indexing.chunking import CHUNK_RULES
from app.features.indexing.cover import COVER_RENDERERS
from app.features.indexing.parsers.registry import PARSERS, choose_parser
from app.features.indexing.sections import SECTION_BUILDERS

ALL_FILE_TYPES = set(get_args(FileType))

REGISTRIES = {
    "FILE_TYPES": FILE_TYPES,
    "FILE_CHECKS": FILE_CHECKS,
    "PARSERS": PARSERS,
    "CHUNK_RULES": CHUNK_RULES,
    "COVER_RENDERERS": COVER_RENDERERS,
    "SECTION_BUILDERS": SECTION_BUILDERS,
}


@pytest.mark.parametrize("name", REGISTRIES)
def test_every_file_type_has_an_entry_in_every_registry(name):
    assert set(REGISTRIES[name]) == ALL_FILE_TYPES


@pytest.mark.parametrize("file_type", ALL_FILE_TYPES)
def test_every_file_type_has_a_chosen_parser(file_type):
    assert choose_parser(file_type) in PARSERS[file_type].values()


def test_every_location_kind_has_a_location_shape():
    location_shapes = get_args(get_args(Location)[0])
    shape_kinds = {shape.model_fields["kind"].default for shape in location_shapes}

    registry_kinds = {spec.location_kind for spec in FILE_TYPES.values()}

    assert registry_kinds == shape_kinds


@pytest.mark.parametrize("schema", [DocumentOut, CourseDocumentOut])
def test_response_schemas_use_the_shared_file_type(schema):
    assert schema.model_fields["file_type"].annotation == FileType


def test_database_accepts_exactly_the_registered_file_types(session):
    definition = session.scalar(
        text("select pg_get_constraintdef(oid) from pg_constraint where conname = 'documents_file_type_check'")
    )

    assert set(re.findall(r"'(\w+)'", definition)) == ALL_FILE_TYPES


@pytest.mark.parametrize(
    ("title", "expected"),
    [("Paper.PDF", "pdf"), ("deck.pptx", "slides"), ("notes.md", None), ("no-extension", None)],
)
def test_file_type_for_title_uses_the_extension(title, expected):
    assert file_type_for_title(title) == expected


@pytest.mark.parametrize(
    ("data", "title", "expected"),
    [
        (b"%PDF-1.7", "renamed.txt", "pdf"),
        (b"PK\x03\x04", "renamed.txt", "slides"),
        (b"plain", "paper.pdf", "pdf"),
        (b"plain", "notes.txt", None),
    ],
)
def test_guess_file_type_trusts_the_signature_or_the_extension(data, title, expected):
    assert guess_file_type(data, title) == expected
