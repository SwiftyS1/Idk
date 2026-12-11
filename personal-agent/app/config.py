"""Settings, read from environment variables (and an optional local .env file).

Secrets (API keys, the mailbox app password) only ever come from the
environment. They are never written to the database or to logs.
"""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent


def load_dotenv(path: Path) -> None:
    """Tiny .env loader (KEY=VALUE lines). Real environment variables win."""
    if not path.is_file():
        return
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        key, value = key.strip(), value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


@dataclass
class Settings:
    db_path: str = "data/assistant.db"
    currency: str = "USD"
    host: str = "127.0.0.1"
    port: int = 8000
    access_token: str = ""
    model: str = "claude-opus-5-5"
    effort: str = "medium"
    email_provider: str = "mock"
    imap_host: str = "imap.gmail.com"
    imap_port: int = 993
    smtp_host: str = "smtp.gmail.com"
    smtp_port: int = 465
    email_address: str = ""
    email_app_password: str = field(default="", repr=False)  # never shown in repr/logs
    # Host names the server answers to (guards against DNS-rebinding attacks).
    allowed_hosts: tuple[str, ...] = ("127.0.0.1", "localhost")

    @classmethod
    def from_env(cls) -> "Settings":
        load_dotenv(BASE_DIR / ".env")
        env = os.environ.get
        db_path = Path(env("APP_DB_PATH", "data/assistant.db"))
        if not db_path.is_absolute():  # relative paths are relative to the project folder
            db_path = BASE_DIR / db_path
        return cls(
            db_path=str(db_path),
            currency=env("APP_CURRENCY", "USD"),
            host=env("APP_HOST", "127.0.0.1"),
            port=int(env("APP_PORT", "8000")),
            access_token=env("APP_ACCESS_TOKEN", ""),
            model=env("ASSISTANT_MODEL", "claude-opus-5-5"),
            effort=env("ASSISTANT_EFFORT", "medium"),
            email_provider=env("EMAIL_PROVIDER", "mock").lower(),
            imap_host=env("IMAP_HOST", "imap.gmail.com"),
            imap_port=int(env("IMAP_PORT", "993")),
            smtp_host=env("SMTP_HOST", "smtp.gmail.com"),
            smtp_port=int(env("SMTP_PORT", "465")),
            email_address=env("EMAIL_ADDRESS", ""),
            email_app_password=env("EMAIL_APP_PASSWORD", ""),
        )
