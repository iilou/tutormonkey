from os import environ

from pydantic import BaseModel, ConfigDict


class Settings(BaseModel):
    model_config = ConfigDict(hide_input_in_errors=True)

    docs_enabled: bool = True

    @classmethod
    def from_env(cls) -> "Settings":
        return cls(docs_enabled=environ.get("TUTORMONKEY_API_DOCS_ENABLED", "true"))
