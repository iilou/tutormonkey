from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.reader_context import ReaderSource


class Citation(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, hide_input_in_errors=True)

    source_id: Annotated[str, Field(pattern=r"^S[1-9][0-9]?$")]
    document_id: UUID
    index_id: UUID
    chunk_id: UUID
    title: str
    location: ReaderSource
