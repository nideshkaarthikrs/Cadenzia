from functools import lru_cache
from pathlib import Path
from urllib.parse import urlsplit

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ROOT / ".env", extra="ignore")

    app_name: str = "APP_NAME"
    database_url: str = "postgresql+asyncpg://cadenzia:cadenzia@127.0.0.1:5432/cadenzia"
    frontend_origin: str = "http://localhost:3000"
    demo_access_key: str = ""
    voice_tool_secret: str = ""
    razorpay_test_key_id: str = ""
    razorpay_test_key_secret: str = ""
    razorpay_test_webhook_secret: str = ""

    @field_validator("frontend_origin")
    @classmethod
    def validate_origin(cls, value: str) -> str:
        url = urlsplit(value)
        local = url.hostname in {"localhost", "127.0.0.1", "::1"}
        if (not url.hostname or "*" in url.netloc or url.username is not None or url.password is not None
            or url.path not in ("", "/") or url.query or url.fragment
            or (url.scheme != "https" and not (local and url.scheme == "http"))):
            raise ValueError("FRONTEND_ORIGIN must be one HTTPS origin or a local HTTP origin")
        _ = url.port
        return value.rstrip("/")


@lru_cache
def settings():
    return Settings()


@lru_cache
def engine():
    return create_async_engine(settings().database_url, pool_size=3, max_overflow=2, pool_pre_ping=True,
                               hide_parameters=True)


@lru_cache
def sessions():
    return async_sessionmaker(engine(), expire_on_commit=False)


async def db_session():
    async with sessions()() as session:
        yield session
        await session.commit()
