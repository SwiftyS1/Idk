"""Optional "skills": features that can be switched on and off independently.

Every skill plugs in through the same three hooks:
- tools:          registered with @tool(..., skill=NAME) in app/tools.py's registry.
                  A disabled skill's tools are not sent to Claude and refuse to run.
- local commands: registered here with @command(NAME, ...). They answer simple, exact
                  commands without calling Claude (and power the offline mode).
- the UI:         GET /api/skills lists every skill; POST /api/skills/{name} toggles it.

Core features (tasks, email, calendar, money) are not skills: they are always on.
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Callable


@dataclass(frozen=True)
class Skill:
    name: str
    title: str
    description: str
    default_enabled: bool = True
    claude_only: bool = False   # needs Claude (no offline equivalent)
    client_only: bool = False   # runs in the browser; the server only stores the switch


SKILLS: dict[str, Skill] = {}
# (skill name, matcher, matches original text?, handler(match, turn) -> reply)
SKILL_COMMANDS: list[tuple[str, Callable, bool, Callable]] = []


def register(skill: Skill) -> Skill:
    SKILLS[skill.name] = skill
    return skill


def command(skill: str, pattern: str, kind: str = "fullmatch", original_text: bool = False):
    """Register a local command for `skill`. Patterns are matched against the lower-cased
    message unless original_text=True (then case-insensitively against the message as typed,
    so captured text keeps the user's capitalisation)."""
    regex = re.compile(pattern, re.I if original_text else 0)

    def wrap(fn: Callable) -> Callable:
        SKILL_COMMANDS.append((skill, getattr(regex, kind), original_text, fn))
        return fn
    return wrap


class SkillManager:
    """Which skills are on. Stored in the database so the UI switches survive restarts.
    DISABLED_SKILLS (comma-separated names) sets the starting state for skills the user
    has never toggled."""

    def __init__(self, store, disabled_by_env: str = ""):
        self.store = store
        self.env_off = {n.strip() for n in disabled_by_env.split(",") if n.strip()}

    def enabled(self, name: str | None) -> bool:
        if name is None:  # core tools belong to no skill
            return True
        skill = SKILLS.get(name)
        if skill is None:
            return False
        row = self.store.query_one("SELECT value FROM app_settings WHERE key = ?", (f"skill:{name}",))
        if row is not None:
            return row["value"] == "on"
        return skill.default_enabled and name not in self.env_off

    def set(self, name: str, on: bool) -> dict:
        from ..validation import ValidationError
        if name not in SKILLS:
            raise ValidationError(f"unknown skill '{name}'")
        self.store.execute(
            "INSERT INTO app_settings (key, value) VALUES (?, ?) "
            "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            (f"skill:{name}", "on" if on else "off"))
        return self.describe(SKILLS[name])

    def describe(self, s: Skill) -> dict:
        return {"name": s.name, "title": s.title, "description": s.description,
                "enabled": self.enabled(s.name), "claude_only": s.claude_only,
                "client_only": s.client_only}

    def list(self) -> list[dict]:
        return [self.describe(s) for s in SKILLS.values()]


# Importing the skill modules registers their tools and commands. Order = UI order.
from . import reminders, notes, briefing, quick, web, voice  # noqa: E402,F401
