from decimal import Decimal
from typing import Literal

from pydantic import SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=(".env", ".env.local"), env_ignore_empty=True, extra="ignore")

    environment: Literal["development", "production"] = "production"
    app_url: str = "http://localhost:3000"
    api_docs_enabled: bool = True

    supabase_url: str
    database_url: str

    r2_account_id: str
    r2_access_key_id: str
    r2_secret_access_key: SecretStr
    r2_bucket_name: str
    upload_max_bytes: int = 10 * 1024 * 1024
    upload_url_ttl_seconds: int = 300

    openai_api_key: SecretStr | None = None
    anthropic_api_key: SecretStr | None = None
    voyage_api_key: SecretStr | None = None

    chat_daily_limit_usd: Decimal = Decimal(0)
    embedding_daily_limit_usd: Decimal = Decimal(0)
    rerank_daily_limit_usd: Decimal = Decimal(0)

    library_search_enabled: bool = True
    rewrite_model: str = "claude-haiku-5-5"
    query_log_path: str = "logs/queries.jsonl"

    @property
    def is_production(self) -> bool:
        return self.environment == "production"

    @field_validator("database_url")
    @classmethod
    def check_database_url(cls, value: str) -> str:
        if not value.startswith(("postgresql://", "postgresql+psycopg://")):
            raise ValueError("DATABASE_URL must start with postgresql://")
        return value

    @field_validator("supabase_url", "app_url")
    @classmethod
    def remove_trailing_slash(cls, value: str) -> str:
        return value.rstrip("/")


settings = Settings()
