from decimal import Decimal
from os import environ
from typing import Literal

from pydantic import (
    AnyHttpUrl, BaseModel, ConfigDict, Field, SecretStr, field_validator, model_validator,
)
from sqlalchemy.engine import make_url
from sqlalchemy.exc import ArgumentError


class Settings(BaseModel):
    model_config = ConfigDict(hide_input_in_errors=True)

    docs_enabled: bool = True
    supabase_url: AnyHttpUrl | None = None
    database_url: SecretStr | None = None
    r2_account_id: str | None = Field(default=None, pattern=r"^[0-9a-fA-F]{32}$")
    r2_access_key_id: SecretStr | None = None
    r2_secret_access_key: SecretStr | None = None
    r2_bucket_name: str | None = None
    upload_max_bytes: int = Field(default=10 * 1024 * 1024, ge=1, le=25 * 1024 * 1024)
    upload_url_ttl_seconds: int = Field(default=300, ge=60, le=900)
    chat_daily_user_limit_usd: Decimal = Field(default=Decimal(0), ge=0, max_digits=24, decimal_places=12)
    chat_global_limit_usd: Decimal = Field(default=Decimal(0), ge=0, max_digits=24, decimal_places=12)
    openai_api_key: SecretStr | None = None
    anthropic_api_key: SecretStr | None = None
    app_environment: Literal["production", "development"] = "production"
    chat_enable_ollama: bool = False
    ingestion_redis_url: SecretStr | None = None
    voyage_api_key: SecretStr | None = None
    ingestion_daily_limit_usd: Decimal = Field(default=Decimal(0), ge=0, max_digits=24, decimal_places=12)
    chat_enable_hosted_library_evidence: bool = False

    @property
    def hosted_library_evidence_enabled(self) -> bool:
        return (
            self.app_environment == "production" and self.chat_enable_hosted_library_evidence
            and self.voyage_api_key is not None
        )

    @property
    def chat_budget_configured(self) -> bool:
        return self.chat_daily_user_limit_usd > 0 and self.chat_global_limit_usd > 0

    @property
    def ollama_enabled(self) -> bool:
        return self.app_environment == "development" and self.chat_enable_ollama

    @model_validator(mode="after")
    def validate_r2_settings(self) -> "Settings":
        values = (
            self.r2_account_id, self.r2_access_key_id, self.r2_secret_access_key, self.r2_bucket_name,
        )
        if any(values) and not all(values):
            raise ValueError("Set all four R2 variables together")
        return self

    @model_validator(mode="after")
    def validate_ingestion_settings(self) -> "Settings":
        if self.ingestion_redis_url and self.app_environment == "production" and (
            not self.voyage_api_key or not self.ingestion_daily_limit_usd
        ):
            raise ValueError("Production ingestion requires VOYAGE_API_KEY and INGESTION_DAILY_LIMIT_USD")
        return self

    @field_validator("database_url")
    @classmethod
    def validate_database_url(cls, value: SecretStr | None) -> SecretStr | None:
        if value is None:
            return None
        try:
            url = make_url(value.get_secret_value())
        except (ArgumentError, ValueError):
            raise ValueError("DATABASE_URL must be a PostgreSQL connection URL") from None
        if url.drivername not in ("postgresql", "postgresql+psycopg") or not url.database:
            raise ValueError("DATABASE_URL must name a PostgreSQL database")
        return value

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
            database_url=environ.get("DATABASE_URL", "").strip() or None,
            r2_account_id=environ.get("R2_ACCOUNT_ID", "").strip() or None,
            r2_access_key_id=environ.get("R2_ACCESS_KEY_ID", "").strip() or None,
            r2_secret_access_key=environ.get("R2_SECRET_ACCESS_KEY", "").strip() or None,
            r2_bucket_name=environ.get("R2_BUCKET_NAME", "").strip() or None,
            upload_max_bytes=environ.get("UPLOAD_MAX_BYTES", str(10 * 1024 * 1024)),
            upload_url_ttl_seconds=environ.get("UPLOAD_URL_TTL_SECONDS", "300"),
            chat_daily_user_limit_usd=environ.get("CHAT_DAILY_USER_LIMIT_USD", "0"),
            chat_global_limit_usd=environ.get("CHAT_GLOBAL_LIMIT_USD", "0"),
            openai_api_key=environ.get("OPENAI_API_KEY", "").strip() or None,
            anthropic_api_key=environ.get("ANTHROPIC_API_KEY", "").strip() or None,
            app_environment=environ.get("TUTORMONKEY_ENV", "production"),
            chat_enable_ollama=environ.get("CHAT_ENABLE_OLLAMA", "false"),
            ingestion_redis_url=environ.get("INGESTION_REDIS_URL", "").strip() or None,
            voyage_api_key=environ.get("VOYAGE_API_KEY", "").strip() or None,
            ingestion_daily_limit_usd=environ.get("INGESTION_DAILY_LIMIT_USD", "0"),
            chat_enable_hosted_library_evidence=environ.get("CHAT_ENABLE_HOSTED_LIBRARY_EVIDENCE", "false"),
        )
