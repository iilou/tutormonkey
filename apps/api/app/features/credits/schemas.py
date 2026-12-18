from pydantic import BaseModel


class CreditsOut(BaseModel):
    chat: float
    indexing: float
    cap: float
