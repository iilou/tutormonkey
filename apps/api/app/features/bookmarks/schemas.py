from pydantic import BaseModel, ConfigDict, Field

from app.core.schemas import PageNumber


class BookmarkInput(BaseModel):
    page: PageNumber
    page_offset: float = Field(ge=-1, le=1)


class BookmarkOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    page: int
    page_offset: float
