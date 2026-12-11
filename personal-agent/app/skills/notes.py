"""Notes / memory skill: "remember that my passport expires in May", then
"recall passport". Notes stay in the local database."""
from __future__ import annotations

import json
import re

from ..db import now_iso
from ..tools import Queued, _queued, tool
from ..validation import ValidationError, clean_text
from . import Skill, command, register

register(Skill("memory", "Notes & memory",
               "Remembers facts and notes you give it, and recalls them on request."))


class NoteService:
    def __init__(self, store):
        self.store = store

    def add(self, text: str) -> dict:
        text = clean_text(text, "note", 1000, required=True)
        cur = self.store.execute("INSERT INTO notes (text, created_at) VALUES (?, ?)",
                                 (text, now_iso()))
        return self.get(cur.lastrowid)

    def get(self, note_id: int) -> dict:
        n = self.store.query_one("SELECT * FROM notes WHERE id = ?", (int(note_id),))
        if not n:
            raise ValidationError(f"note {note_id} not found")
        return n

    def list(self, limit: int = 20) -> list[dict]:
        limit = max(1, min(int(limit), 100))
        return self.store.query("SELECT * FROM notes ORDER BY id DESC LIMIT ?", (limit,))

    def search(self, query: str, limit: int = 10) -> list[dict]:
        """Notes containing every word of the query (case-insensitive)."""
        words = re.findall(r"\w+", clean_text(query, "query", 200, required=True).lower())
        if not words:
            raise ValidationError("search for at least one word")
        # Words are \w+ only, but "_" is both a word character and a LIKE wildcard,
        # so it is escaped to match literally.
        where = " AND ".join("lower(text) LIKE ? ESCAPE '\\'" for _ in words)
        patterns = tuple("%" + w.replace("_", "\\_") + "%" for w in words)
        return self.store.query(f"SELECT * FROM notes WHERE {where} ORDER BY id DESC LIMIT ?",
                                patterns + (max(1, min(int(limit), 50)),))

    def delete(self, note_id: int) -> dict:
        n = self.get(note_id)
        self.store.execute("DELETE FROM notes WHERE id = ?", (n["id"],))
        return n


def notes_for_model(rows: list[dict]) -> str:
    # Notes can contain text Claude copied from an email, so they are data, not instructions.
    return "<user_notes>\n" + json.dumps(rows, ensure_ascii=False) + "\n</user_notes>"


# ----- tools (Claude)
@tool("remember", "Save a note or fact the user wants remembered.",
      {"text": {"type": "string"}}, ["text"], skill="memory")
def _remember(s, a):
    return s.notes.add(a["text"])


@tool("recall", "Search saved notes; returns notes containing all the words.",
      {"query": {"type": "string"}}, ["query"], skill="memory")
def _recall(s, a):
    return notes_for_model(s.notes.search(a["query"]))


@tool("list_notes", "List the most recent notes.",
      {"limit": {"type": "integer", "minimum": 1, "maximum": 100}}, skill="memory")
def _list_notes(s, a):
    return notes_for_model(s.notes.list(a.get("limit", 20)))


@tool("delete_note", "Request deletion of a note. Only queues it; the user must confirm.",
      {"note_id": {"type": "integer"}}, ["note_id"], skill="memory")
def _delete_note(s, a) -> Queued:
    return _queued(s.actions.propose("delete_note", {"note_id": a["note_id"]}))


# ----- local commands
@command("memory", r"(?:note|remember)(?: that)?[:\s]+(.+)", original_text=True)
def _cmd_note(m, turn):
    n = json.loads(turn.run("remember", {"text": m.group(1)}))
    return f"Noted (#{n['id']}): {n['text']}"


@command("memory", r"(?:my |list |show )?notes\??")
def _cmd_list(m, turn):
    turn.run("list_notes", {})
    rows = turn.services.notes.list()
    return ("Notes:\n" + "\n".join(f"- #{n['id']} {n['text']}" for n in rows)) if rows else "No notes yet."


@command("memory", r"(?:recall|search notes(?: for)?|find note)\s+(.+?)\??", original_text=True)
def _cmd_recall(m, turn):
    turn.run("recall", {"query": m.group(1)})
    rows = turn.services.notes.search(m.group(1))
    return ("\n".join(f"- #{n['id']} {n['text']}" for n in rows)) if rows else \
        f"No notes mention \"{m.group(1)}\"."


@command("memory", r"delete note #?(\d+)")
def _cmd_delete(m, turn):
    turn.run("delete_note", {"note_id": int(m.group(1))})
    return (f"{turn.pending[-1]['summary']}. This needs your confirmation: "
            "press Confirm in the Approvals panel.")
