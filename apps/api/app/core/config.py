from os import environ

from pydantic import AnyHttpUrl, BaseModel, ConfigDict, field_validator


class Settings(BaseModel):
    model_config = ConfigDict(hide_input_in_errors=True)

    docs_enabled: bool = True
    supabase_url: AnyHttpUrl | None = None

    @field_validator("supabase_url")
    @classmethod
    def validate_supabase_url(cls, url: AnyHttpUrl | None) -> AnyHttpUrl | None:
        if url is None:
            return None
        if url.username or url.password or url.path not in (None, "/"):
            raise ValueError("SUPABASE_URL must be an origin")
        if url.query is not None or url.fragment is not None:
            raise ValueError("SUPABASE_URL must be an origin")
        if url.scheme != "https" and url.host not in ("localhost", "127.0.0.1", "[::1]"):
            raise ValueError("SUPABASE_URL must use HTTPS outside local development")
        return url

    @classmethod
    def from_env(cls) -> "Settings":
        return cls(
            docs_enabled=environ.get("TUTORMONKEY_API_DOCS_ENABLED", "true"),
            supabase_url=environ.get("SUPABASE_URL", "").strip() or None,
        )
