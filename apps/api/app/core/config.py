from decimal import Decimal
from typing import Literal
from urllib.parse import urlsplit

from pydantic import SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=(".env", ".env.local"), env_ignore_empty=True, extra="ignore")

    environment: Literal["development", "production"] = "production"
    app_url: str = "http://localhost:3000"
    api_docs_enabled: bool = False

    neon_auth_base_url: str
    database_url: str

    r2_account_id: str
    r2_access_key_id: str
    r2_secret_access_key: SecretStr
    r2_bucket_name: str
    upload_max_bytes: int = 25 * 1024 * 1024
    upload_url_ttl_seconds: int = 300

    openai_api_key: SecretStr | None = None
    anthropic_api_key: SecretStr | None = None
    voyage_api_key: SecretStr | None = None
    openrouter_api_key: SecretStr | None = None

    global_daily_limit_usd: Decimal = Decimal(0)
    personal_credits_enabled: bool = True

    chat_requests_per_minute: int = 30
    uploads_per_hour: int = 100
    index_retries_per_hour: int = 30

    embedding_provider: Literal["voyage", "ollama"] = "voyage"
    rerank_provider: Literal["voyage", "ollama"] = "voyage"
    library_search_enabled: bool = True

    indexing_queue_url: str | None = None
    aws_region: str = "us-east-2"

    tracing_enabled: bool = True
    langfuse_public_key: str | None = None
    langfuse_secret_key: SecretStr | None = None
    langfuse_base_url: str = "https://cloud.langfuse.com"

    @property
    def neon_auth_origin(self) -> str:
        return urlsplit(self.neon_auth_base_url)._replace(path="", query="", fragment="").geturl()

    @property
    def is_production(self) -> bool:
        return self.environment == "production"

    @model_validator(mode="after")
    def check_local_providers(self) -> "Settings":
        uses_ollama = "ollama" in (self.embedding_provider, self.rerank_provider)
        if self.is_production and uses_ollama:
            raise ValueError("Ollama embeddings and reranking are only available outside production.")
        return self

    @model_validator(mode="after")
    def check_indexing_queue(self) -> "Settings":
        is_missing_queue = self.is_production and self.indexing_queue_url is None
        if is_missing_queue:
            raise ValueError("INDEXING_QUEUE_URL must be set in production.")
        return self

    @field_validator("database_url")
    @classmethod
    def check_database_url(cls, value: str) -> str:
        if not value.startswith(("postgresql://", "postgresql+psycopg://")):
            raise ValueError("DATABASE_URL must start with postgresql://")
        return value

    @field_validator("neon_auth_base_url", "app_url")
    @classmethod
    def remove_trailing_slash(cls, value: str) -> str:
        return value.rstrip("/")


settings = Settings()
