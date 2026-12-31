import secrets
from functools import lru_cache
from typing import Literal

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_PLACEHOLDER_SECRETS = {
    "",
    "change-me-in-production-use-long-random-secret",
}


class Settings(BaseSettings):
    """Application settings loaded from environment / .env file."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "Bank Saathi AI API"
    api_v1_prefix: str = "/api/v1"
    app_env: Literal["development", "staging", "production"] = "development"

    # Primary DB: PostgreSQL 16 + pgvector
    # Local fallback/testing: sqlite:///./banksaathi_dev.db
    database_url: str = "sqlite:///./banksaathi_dev.db"
    use_pgvector: bool = True

    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"

    # Admin JWT authentication (SEC-2, SEC-3)
    # In production, ALWAYS set ADMIN_JWT_SECRET (>=32 chars) in environment variables.
    admin_jwt_secret: str = secrets.token_urlsafe(48)
    admin_jwt_expire_minutes: int = 120
    admin_login_rate_limit_per_min: int = 10
    feedback_rate_limit_per_min: int = 20
    chat_rate_limit_per_min: int = 30
    chat_retrieval_min_score: float = 0.22

    # Replaceable provider flags (NFR-16 — Phase 3+)
    llm_provider: str = "mock"
    embedding_provider: str = "mock"
    stt_provider: str = "browser"
    tts_provider: str = "browser"
    translation_provider: str = "manual"

    @model_validator(mode="after")
    def _normalize_and_validate(self) -> "Settings":
        # Render / Heroku provide postgres:// or postgresql://; SQLAlchemy + psycopg3 expects postgresql+psycopg://
        if self.database_url.startswith("postgres://"):
            self.database_url = "postgresql+psycopg://" + self.database_url[len("postgres://"):]
        elif self.database_url.startswith("postgresql://"):
            self.database_url = "postgresql+psycopg://" + self.database_url[len("postgresql://"):]

        if self.app_env == "production":
            if self.admin_jwt_secret in _PLACEHOLDER_SECRETS or len(self.admin_jwt_secret) < 32:
                raise ValueError(
                    "ADMIN_JWT_SECRET must be set to a strong random value (>=32 chars) in production."
                )
        return self

    @property
    def is_production(self) -> bool:
        return self.app_env == "production"

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
