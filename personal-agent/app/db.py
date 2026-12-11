"""SQLite storage. Everything stays in one local file (privacy by default)."""
from __future__ import annotations

import sqlite3
import threading
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path
from typing import Iterator

SCHEMA = """
CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    due_date TEXT,                         -- YYYY-MM-DD or NULL
    priority INTEGER NOT NULL DEFAULT 2,   -- 1 high, 2 medium, 3 low
    status TEXT NOT NULL DEFAULT 'open',   -- open | done
    created_at TEXT NOT NULL,
    completed_at TEXT
);
CREATE TABLE IF NOT EXISTS expenses (
    id INTEGER PRIMARY KEY,
    amount_cents INTEGER NOT NULL,         -- integer cents: no float rounding errors
    category TEXT NOT NULL,
    merchant TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    spent_on TEXT NOT NULL,                -- YYYY-MM-DD
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS budgets (
    category TEXT PRIMARY KEY,
    monthly_limit_cents INTEGER NOT NULL
);
-- Sample inbox used by the mock email provider.
CREATE TABLE IF NOT EXISTS mock_emails (
    id TEXT PRIMARY KEY,
    sender TEXT NOT NULL,
    subject TEXT NOT NULL,
    body TEXT NOT NULL,
    received_at TEXT NOT NULL,
    is_read INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS drafts (
    id INTEGER PRIMARY KEY,
    to_addr TEXT NOT NULL,
    subject TEXT NOT NULL,
    body TEXT NOT NULL,
    in_reply_to TEXT,
    status TEXT NOT NULL DEFAULT 'draft',  -- draft | sent
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sent_mail (
    id INTEGER PRIMARY KEY,
    draft_id INTEGER,
    to_addr TEXT NOT NULL,
    subject TEXT NOT NULL,
    provider TEXT NOT NULL,
    sent_at TEXT NOT NULL
);
-- Sample calendar used by the mock calendar provider.
CREATE TABLE IF NOT EXISTS calendar_events (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    start TEXT NOT NULL,                   -- ISO datetime with offset, or YYYY-MM-DD if all_day
    end TEXT NOT NULL,                     -- exclusive end (all-day: the following date)
    all_day INTEGER NOT NULL DEFAULT 0,
    location TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    attendees TEXT NOT NULL DEFAULT '[]'   -- JSON list of email addresses
);
-- Reminders skill: fire once at due_at (ISO datetime with offset).
CREATE TABLE IF NOT EXISTS reminders (
    id INTEGER PRIMARY KEY,
    text TEXT NOT NULL,
    due_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending', -- pending | fired | cancelled
    created_at TEXT NOT NULL,
    fired_at TEXT
);
-- Notes / memory skill: things the user asked the assistant to remember.
CREATE TABLE IF NOT EXISTS notes (
    id INTEGER PRIMARY KEY,
    text TEXT NOT NULL,
    created_at TEXT NOT NULL
);
-- Small key/value settings (for example which skills are switched on).
CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
-- Sensitive actions wait here until the user presses Confirm in the UI.
CREATE TABLE IF NOT EXISTS pending_actions (
    id INTEGER PRIMARY KEY,
    kind TEXT NOT NULL,
    payload TEXT NOT NULL,                 -- JSON
    summary TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',-- pending | executing | done | cancelled | failed
    result TEXT,
    created_at TEXT NOT NULL,
    resolved_at TEXT
);
"""


def now_iso() -> str:
    return datetime.now().isoformat(timespec="seconds")


class Store:
    """Thin wrapper around a SQLite file. One connection per operation."""

    def __init__(self, path: str | Path):
        self.path = str(path)  # a file path (":memory:" is not supported: one connection per call)
        Path(self.path).parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()  # serialises writes from the threadpool
        # Bumped on every execute() (every write). The response cache keys on it, so a
        # cached answer is never served after the underlying data changed.
        self.version = 0
        with self.connect() as conn:
            conn.executescript(SCHEMA)

    @contextmanager
    def connect(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(self.path, timeout=10)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        try:
            with self._lock:
                yield conn
                conn.commit()
        finally:
            conn.close()

    def query(self, sql: str, params: tuple = ()) -> list[dict]:
        with self.connect() as conn:
            return [dict(r) for r in conn.execute(sql, params).fetchall()]

    def query_one(self, sql: str, params: tuple = ()) -> dict | None:
        rows = self.query(sql, params)
        return rows[0] if rows else None

    def execute(self, sql: str, params: tuple = ()) -> sqlite3.Cursor:
        with self.connect() as conn:
            cur = conn.execute(sql, params)
            self.version += 1  # inside the lock: no lost increments
            return cur
