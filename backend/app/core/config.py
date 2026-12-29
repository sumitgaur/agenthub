from decimal import Decimal
from functools import lru_cache
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_name: str = "AgentHub API"
    app_env: str = "development"
    debug: bool = True
    api_prefix: str = "/api/v1"
    cors_origins: str | List[str] = ["http://localhost:3000", "http://127.0.0.1:3000"]

    @property
    def parsed_cors_origins(self) -> List[str]:
        if isinstance(self.cors_origins, list):
            return self.cors_origins
        raw = self.cors_origins.strip()
        if raw.startswith("["):
            import json
            try:
                return list(json.loads(raw))
            except Exception:
                pass
        return [item.strip().rstrip("/") for item in raw.split(",") if item.strip()]
    auto_seed: bool = True

    # Database: PostgreSQL in production (postgresql+asyncpg://...)
    database_url: str = "sqlite+aiosqlite:///./agenthub_dev.db"

    # Auth
    jwt_secret_key: str = "agenthub-dev-secret-change-in-production-min-32-bytes-long"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60
    refresh_token_expire_days: int = 14

    # Payments & Marketplace Economics
    payment_mode: str = "sandbox"  # "sandbox" | "razorpay"
    razorpay_key_id: str = ""
    razorpay_key_secret: str = ""
    razorpay_webhook_secret: str = "agenthub-sandbox-webhook-secret"
    default_commission_rate: Decimal = Decimal("0.15")
    payment_processing_fee_rate: Decimal = Decimal("0.02")
    tax_rate: Decimal = Decimal("0.18")
    min_payout_amount_inr: Decimal = Decimal("500.00")

    # AI Engine
    ai_mode: str = "sandbox"  # "sandbox" | "live"
    openai_api_key: str = ""
    gemini_api_key: str = ""
    ai_request_timeout_seconds: int = 30
    max_daily_user_executions: int = 500

    # Security / Rate limiting
    secret_encryption_key: str = "agenthub-dev-encryption-key-replace-in-prod"
    rate_limit_requests_per_minute: int = 240

    @property
    def async_database_url(self) -> str:
        """
        Normalize Neon / Render PostgreSQL URLs for SQLAlchemy asyncpg:
        - postgres:// -> postgresql+asyncpg://
        - postgresql:// -> postgresql+asyncpg://
        - sslmode=require -> ssl=require (asyncpg parameter name)
        - strips channel_binding query param unsupported by asyncpg
        """
        from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

        url = self.database_url.strip()
        if url.startswith("postgres://"):
            url = "postgresql+asyncpg://" + url[len("postgres://"):]
        elif url.startswith("postgresql://") and not url.startswith("postgresql+"):
            url = "postgresql+asyncpg://" + url[len("postgresql://"):]

        if url.startswith("postgresql+asyncpg://"):
            parts = urlsplit(url)
            params = []
            for k, v in parse_qsl(parts.query, keep_blank_values=True):
                if k == "sslmode":
                    params.append(("ssl", v))
                elif k == "channel_binding":
                    continue
                else:
                    params.append((k, v))
            url = urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(params), parts.fragment))
        return url

    @property
    def is_postgres(self) -> bool:
        return self.async_database_url.startswith("postgresql")

    @property
    def is_sqlite(self) -> bool:
        return self.async_database_url.startswith("sqlite")


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
