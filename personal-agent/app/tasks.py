"""Daily tasks: add, list, complete, prioritise."""
from __future__ import annotations

from datetime import date

from .db import Store, now_iso
from .validation import ValidationError, clean_text, parse_date

PRIORITY_TO_INT = {"high": 1, "medium": 2, "low": 3}
INT_TO_PRIORITY = {v: k for k, v in PRIORITY_TO_INT.items()}


def _parse_priority(value: str | None) -> int:
    if value is None or value == "":
        return 2
    p = str(value).strip().lower()
    if p not in PRIORITY_TO_INT:
        raise ValidationError("priority must be high, medium or low")
    return PRIORITY_TO_INT[p]


def _present(row: dict) -> dict:
    row = dict(row)
    row["priority"] = INT_TO_PRIORITY.get(row["priority"], "medium")
    return row


class TaskService:
    def __init__(self, store: Store, today=date.today):
        self.store = store
        self.today = today  # injectable for tests

    def add(self, title: str, due_date: str | None = None, priority: str | None = None,
            notes: str = "") -> dict:
        title = clean_text(title, "title", max_len=200, required=True)
        notes = clean_text(notes or "", "notes", max_len=2000)
        due = parse_date(due_date, self.today()) if due_date else None
        cur = self.store.execute(
            "INSERT INTO tasks (title, notes, due_date, priority, created_at) VALUES (?,?,?,?,?)",
            (title, notes, due, _parse_priority(priority), now_iso()),
        )
        return self.get(cur.lastrowid)

    def get(self, task_id: int) -> dict:
        row = self.store.query_one("SELECT * FROM tasks WHERE id = ?", (int(task_id),))
        if not row:
            raise ValidationError(f"task {task_id} not found")
        return _present(row)

    def list(self, status: str = "open", due: str = "all") -> list[dict]:
        sql, params = "SELECT * FROM tasks WHERE 1=1", []
        if status in ("open", "done"):
            sql += " AND status = ?"
            params.append(status)
        today = self.today().isoformat()
        if due == "today":
            sql += " AND due_date = ?"
            params.append(today)
        elif due == "overdue":
            sql += " AND due_date < ? AND status = 'open'"
            params.append(today)
        sql += " ORDER BY status, priority, COALESCE(due_date, '9999-12-31'), id"
        return [_present(r) for r in self.store.query(sql, tuple(params))]

    def complete(self, task_id: int) -> dict:
        task = self.get(task_id)
        if task["status"] == "done":
            return task
        self.store.execute(
            "UPDATE tasks SET status = 'done', completed_at = ? WHERE id = ?",
            (now_iso(), int(task_id)),
        )
        return self.get(task_id)

    def set_priority(self, task_id: int, priority: str) -> dict:
        self.get(task_id)
        self.store.execute("UPDATE tasks SET priority = ? WHERE id = ?",
                           (_parse_priority(priority), int(task_id)))
        return self.get(task_id)

    def delete(self, task_id: int) -> dict:
        """Irreversible. Only called after the user confirms (see actions.py)."""
        task = self.get(task_id)
        self.store.execute("DELETE FROM tasks WHERE id = ?", (int(task_id),))
        return task

    def prioritized(self) -> list[dict]:
        """Open tasks ranked by a simple, explainable score.

        Lower score = do sooner. Overdue and due-today tasks jump the queue,
        then the user's own priority, then how soon the task is due.
        """
        today = self.today()
        ranked = []
        for t in self.list(status="open"):
            score = PRIORITY_TO_INT[t["priority"]] * 10
            reason = [f"{t['priority']} priority"]
            if t["due_date"]:
                days = (date.fromisoformat(t["due_date"]) - today).days
                if days < 0:
                    score -= 30
                    reason.append(f"overdue by {-days} day(s)")
                elif days == 0:
                    score -= 20
                    reason.append("due today")
                elif days <= 3:
                    score -= 10
                    reason.append(f"due in {days} day(s)")
                else:
                    score += min(days, 30) / 10
            else:
                score += 5
                reason.append("no due date")
            ranked.append({**t, "score": round(score, 1), "reason": ", ".join(reason)})
        ranked.sort(key=lambda t: (t["score"], t["id"]))
        return ranked

    def today_view(self) -> list[dict]:
        """What the 'Today' panel shows: overdue, due today, or high priority."""
        today = self.today().isoformat()
        return [t for t in self.prioritized()
                if (t["due_date"] and t["due_date"] <= today) or t["priority"] == "high"]
