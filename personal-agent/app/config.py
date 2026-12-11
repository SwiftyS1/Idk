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


def _path(value: str) -> str:
    """Relative paths are relative to the project folder, not the current directory."""
    p = Path(value)
    return str(p if p.is_absolute() else BASE_DIR / p)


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
    timezone: str = ""                      # IANA name; empty = this machine's zone
    calendar_provider: str = "mock"         # mock | google
    google_client_secrets_file: str = str(BASE_DIR / "data" / "google_client_secret.json")
    google_token_file: str = str(BASE_DIR / "data" / "google_token.json")
    google_calendar_id: str = "primary"
    disabled_skills: str = ""               # comma-separated skill names to start switched off
    # Token saver (see app/token_saver.py). TOKEN_SAVER=off restores the original behaviour.
    token_saver: bool = True
    small_model: str = "claude-haiku-5-5"   # for simple turns; empty = no routing
    max_tokens: int = 8000                  # per response, main model (thinking included)
    small_max_tokens: int = 2048            # per response, small model
    history_turns: int = 6                  # recent turns kept word for word; older ones summarised
    response_cache_ttl: int = 300           # seconds; 0 = no response cache
    # Host names the server answers to (guards against DNS-rebinding attacks).
    allowed_hosts: tuple[str, ...] = ("127.0.0.1", "localhost")

    @classmethod
    def from_env(cls) -> "Settings":
        load_dotenv(BASE_DIR / ".env")
        env = os.environ.get
        return cls(
            db_path=_path(env("APP_DB_PATH", "data/assistant.db")),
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
            timezone=env("APP_TIMEZONE", ""),
            calendar_provider=env("CALENDAR_PROVIDER", "mock").lower(),
            google_client_secrets_file=_path(env("GOOGLE_CLIENT_SECRETS_FILE", "data/google_client_secret.json")),
            google_token_file=_path(env("GOOGLE_TOKEN_FILE", "data/google_token.json")),
            google_calendar_id=env("GOOGLE_CALENDAR_ID", "primary"),
            disabled_skills=env("DISABLED_SKILLS", ""),
            token_saver=env("TOKEN_SAVER", "on").lower() not in ("off", "0", "false", "no"),
            small_model=env("ASSISTANT_SMALL_MODEL", "claude-haiku-5-5"),
            max_tokens=int(env("ASSISTANT_MAX_TOKENS", "8000")),
            small_max_tokens=int(env("ASSISTANT_SMALL_MAX_TOKENS", "2048")),
            history_turns=int(env("HISTORY_TURNS", "6")),
            response_cache_ttl=int(env("RESPONSE_CACHE_TTL", "300")),
        )
