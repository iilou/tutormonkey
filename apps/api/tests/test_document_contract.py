from urllib.parse import parse_qs, urlsplit

import pytest
from pydantic import ValidationError

from app.integrations.r2 import R2Storage
from app.schemas.document import PdfReadingPosition, TextReadingPosition


def test_r2_put_signature_binds_size_type_and_single_write() -> None:
    r2 = R2Storage("0" * 32, "fixture-key", "fixture-secret", "fixture-bucket")
    encoded = r2.sign_upload("documents/example", 5, 300)
    parsed = urlsplit(encoded)
    query = parse_qs(parsed.query)
    assert query["X-Amz-Expires"] == ["300"]
    assert {"content-length", "content-type", "if-none-match"}.issubset(
        query["X-Amz-SignedHeaders"][0].split(";")
    )
    download_query = parse_qs(urlsplit(r2.sign_download("documents/example")).query)
    assert download_query["X-Amz-Expires"] == ["60"]


@pytest.mark.parametrize("model, value", [
    (PdfReadingPosition, {"page": 0}),
    (PdfReadingPosition, {"page": True}),
    (TextReadingPosition, {"offset": -1}),
    (TextReadingPosition, {"offset": "1"}),
])
def test_reading_position_requires_integer_coordinates(model, value) -> None:
    with pytest.raises(ValidationError):
        model.model_validate(value)
