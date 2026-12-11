"""Reminders skill: "remind me to stretch in 20 minutes". The UI polls for due
reminders and shows them as an alert (and a desktop notification if allowed)."""
from __future__ import annotations

import json
import re
from datetime import datetime, timedelta

from ..db import now_iso
from ..tools import tool
from ..validation import ValidationError, clean_text
from . import Skill, command, register

register(Skill("reminders", "Reminders",
               "Timed reminders that pop up in the app: \"remind me to stretch in 20 minutes\"."))

_UNITS = {"m": 1, "min": 1, "mins": 1, "minute": 1, "minutes": 1,
          "h": 60, "hr": 60, "hrs": 60, "hour": 60, "hours": 60, "day": 1440, "days": 1440}
_CLOCK = r"(\d{1,2})(?::(\d{2}))?\s*(am|pm)?"


def _clock(day: datetime, hour: str, minute: str | None, ampm: str | None) -> datetime:
    h, m = int(hour), int(minute or 0)
    if ampm:
        if not 1 <= h <= 12:
            raise ValidationError("use a 12-hour time with am/pm, e.g. 9am")
        h = h % 12 + (12 if ampm == "pm" else 0)
    if h > 23 or m > 59:
        raise ValidationError("that is not a valid time of day")
    return day.replace(hour=h, minute=m, second=0, microsecond=0)


def parse_when(text: str, now: datetime) -> datetime:
    """Parse a reminder time relative to `now` (an aware datetime in the user's zone).

    Accepts: 'in 20 minutes' / 'in 2 hours' / 'in 1 day', 'at 17:30' / 'at 5pm'
    (today, or tomorrow if that time has passed), 'tomorrow 9am' / 'tomorrow at 09:00',
    'today at 6pm', and 'YYYY-MM-DDTHH:MM' or 'YYYY-MM-DD HH:MM'."""
    t = str(text or "").strip().lower()
    if m := re.fullmatch(r"in\s+(\d{1,4})\s*([a-z]+)", t):
        unit = _UNITS.get(m.group(2))
        if unit is None:
            raise ValidationError("use minutes, hours or days, e.g. 'in 20 minutes'")
        when = now + timedelta(minutes=int(m.group(1)) * unit)
    elif m := re.fullmatch(rf"(?:at\s+)?{_CLOCK}", t):
        when = _clock(now, *m.groups())
        if when <= now:
            when += timedelta(days=1)
    elif m := re.fullmatch(rf"(today|tomorrow)(?:\s+at)?\s+{_CLOCK}", t):
        day = now + timedelta(days=1 if m.group(1) == "tomorrow" else 0)
        when = _clock(day, *m.groups()[1:])
    elif m := re.fullmatch(r"(?:on\s+)?(\d{4}-\d{2}-\d{2})(?:t|\s+(?:at\s+)?)(\d{1,2}:\d{2})", t):
        try:
            naive = datetime.fromisoformat(f"{m.group(1)}T{int(m.group(2).split(':')[0]):02d}:"
                                           f"{m.group(2).split(':')[1]}")
        except ValueError:
            raise ValidationError("that is not a valid date and time")
        when = naive.replace(tzinfo=now.tzinfo)
    else:
        raise ValidationError("I couldn't read that time. Try 'in 20 minutes', 'at 5pm' or "
                              "'tomorrow 9am'.")
    if when <= now:
        raise ValidationError("that time has already passed")
    if when > now + timedelta(days=366):
        raise ValidationError("reminders can be at most a year ahead")
    return when


class ReminderService:
    def __init__(self, store, now):
        self.store = store
        self.now = now  # () -> aware datetime in the user's zone

    def add(self, text: str, when: str) -> dict:
        text = clean_text(text, "reminder text", 300, required=True)
        due = parse_when(when, self.now())
        cur = self.store.execute(
            "INSERT INTO reminders (text, due_at, created_at) VALUES (?,?,?)",
            (text, due.isoformat(timespec="minutes"), now_iso()))
        return self.get(cur.lastrowid)

    def get(self, reminder_id: int) -> dict:
        r = self.store.query_one("SELECT * FROM reminders WHERE id = ?", (int(reminder_id),))
        if not r:
            raise ValidationError(f"reminder {reminder_id} not found")
        return r

    def list(self, status: str = "pending") -> list[dict]:
        if status not in ("pending", "all"):
            raise ValidationError("status must be 'pending' or 'all'")
        sql = "SELECT * FROM reminders" + (" WHERE status = 'pending'" if status == "pending" else "")
        rows = self.store.query(sql)
        return sorted(rows, key=lambda r: datetime.fromisoformat(r["due_at"]))

    def cancel(self, reminder_id: int) -> dict:
        r = self.get(reminder_id)
        if r["status"] != "pending":
            raise ValidationError(f"reminder {r['id']} is already {r['status']}")
        self.store.execute("UPDATE reminders SET status = 'cancelled' WHERE id = ?", (r["id"],))
        return self.get(r["id"])

    def due(self) -> list[dict]:
        """Reminders whose time has come. Each is returned once, then marked fired."""
        now = self.now()
        fired = []
        for r in self.store.query("SELECT * FROM reminders WHERE status = 'pending'"):
            if datetime.fromisoformat(r["due_at"]) <= now:
                cur = self.store.execute(  # claim atomically: two tabs never both fire it
                    "UPDATE reminders SET status = 'fired', fired_at = ? "
                    "WHERE id = ? AND status = 'pending'", (now_iso(), r["id"]))
                if cur.rowcount == 1:
                    fired.append(self.get(r["id"]))
        return fired


def describe(r: dict) -> str:
    at = datetime.fromisoformat(r["due_at"])
    return f"#{r['id']} {r['text']} at {at:%a %d %b %H:%M}"


# ----- tools (Claude)
@tool("set_reminder", "Set a reminder that pops up in the app at a time.",
      {"text": {"type": "string"},
       "when": {"type": "string", "description": "'in 20 minutes', 'at 17:30', 'tomorrow 9am' "
                                                 "or 'YYYY-MM-DDTHH:MM' (local time)"}},
      ["text", "when"], skill="reminders")
def _set_reminder(s, a):
    return s.reminders.add(a["text"], a["when"])


@tool("list_reminders", "List reminders.", {"status": {"type": "string", "enum": ["pending", "all"]}},
      skill="reminders")
def _list_reminders(s, a):
    return s.reminders.list(a.get("status", "pending"))


@tool("cancel_reminder", "Cancel a pending reminder.", {"reminder_id": {"type": "integer"}},
      ["reminder_id"], skill="reminders")
def _cancel_reminder(s, a):
    return s.reminders.cancel(a["reminder_id"])


# ----- local commands (no Claude call)
_CLOCK_NC = r"\d{1,2}(?::\d{2})?\s*(?:am|pm)?"  # same as _CLOCK, without capture groups
_WHEN = (rf"in \d{{1,4}}\s*[a-z]+|(?:at )?{_CLOCK_NC}|(?:today|tomorrow)(?: at)? {_CLOCK_NC}"
         r"|(?:on )?\d{4}-\d{2}-\d{2}(?:t|\s+(?:at\s+)?)\d{1,2}:\d{2}")


def _remind(text: str, when: str, turn) -> str:
    r = json.loads(turn.run("set_reminder", {"text": text.strip(" .,"), "when": when}))
    return f"Reminder set: {describe(r)}."


@command("reminders", rf"remind me (?:to )?(.+?) ({_WHEN})[.!]?", "fullmatch", original_text=True)
def _cmd_remind_after(m, turn):
    return _remind(m.group(1), m.group(2), turn)


@command("reminders", rf"remind me ({_WHEN}) (?:to )?(.+?)[.!]?", "fullmatch", original_text=True)
def _cmd_remind_before(m, turn):
    return _remind(m.group(2), m.group(1), turn)


@command("reminders", r"(?:my |list |show )?reminders\??")
def _cmd_list(m, turn):
    turn.run("list_reminders", {})
    rows = turn.services.reminders.list()
    if not rows:
        return "No reminders set."
    return "Reminders:\n" + "\n".join(f"- {describe(r)}" for r in rows)


@command("reminders", r"cancel reminder #?(\d+)")
def _cmd_cancel(m, turn):
    turn.run("cancel_reminder", {"reminder_id": int(m.group(1))})
    return f"Cancelled reminder #{m.group(1)}."
