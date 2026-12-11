"""Confirmation gate for sensitive actions.

Claude (or the offline agent) can only *propose* a sensitive action. The
proposal is stored as a pending action and shown in the UI. Only a direct
POST from the user's browser to /api/actions/{id}/confirm executes it. No
code path lets the model confirm its own proposal.

Sensitive = sends something outside this machine, or cannot be undone:
- send_email     (leaves the machine)
- delete_task    (irreversible)
- delete_expense (irreversible, money record)
- create_event / update_event when the event has guests (Google emails them)
- delete_event   (irreversible)
- delete_note    (irreversible; notes/memory skill)
"""
from __future__ import annotations

import json
import logging

from .calendar_service import describe_event
from .db import now_iso
from .validation import ValidationError

log = logging.getLogger("assistant.actions")

SENSITIVE_KINDS = ("send_email", "delete_task", "delete_expense",
                   "create_event", "update_event", "delete_event", "delete_note")


class ActionService:
    def __init__(self, services):
        self.services = services  # the Services container (tasks, money, email)
        self.store = services.store

    def propose(self, kind: str, payload: dict) -> dict:
        if kind not in SENSITIVE_KINDS:
            raise ValidationError(f"unknown action kind {kind}")
        summary = self._describe(kind, payload)  # also validates the target exists
        cur = self.store.execute(
            "INSERT INTO pending_actions (kind, payload, summary, created_at) VALUES (?,?,?,?)",
            (kind, json.dumps(payload), summary, now_iso()))
        log.info("proposed action id=%s kind=%s", cur.lastrowid, kind)
        return self.get(cur.lastrowid)

    def _describe(self, kind: str, p: dict) -> str:
        if kind == "send_email":
            d = self.services.email.get_draft(int(p["draft_id"]))
            if d["status"] != "draft":
                raise ValidationError(f"draft {d['id']} was already sent")
            return f"Send email to {d['to_addr']}: \"{d['subject']}\""
        if kind == "delete_task":
            t = self.services.tasks.get(int(p["task_id"]))
            return f"Delete task #{t['id']}: \"{t['title']}\""
        if kind == "delete_note":
            n = self.services.notes.get(int(p["note_id"]))
            return f"Delete note #{n['id']}: \"{n['text'][:80]}\""
        cal = self.services.calendar
        if kind == "create_event":
            ev = p["event"]
            return f"Create {describe_event(ev)} and email invitations to {', '.join(ev['attendees'])}"
        if kind == "update_event":
            ev = cal.get(p["event_id"])
            note = f" and notify {len(ev['attendees'])} guest(s)" if ev["attendees"] else ""
            return f"Change {describe_event(ev)} to {describe_event({**ev, **p['changes']})}{note}"
        if kind == "delete_event":
            ev = cal.get(p["event_id"])
            note = f" and notify {len(ev['attendees'])} guest(s)" if ev["attendees"] else ""
            return f"Delete calendar event {describe_event(ev)}{note}"
        e = self.services.money.get(int(p["expense_id"]))
        return f"Delete expense #{e['id']}: {e['amount']} {e['merchant'] or e['category']} on {e['spent_on']}"

    def get(self, action_id: int) -> dict:
        a = self.store.query_one("SELECT * FROM pending_actions WHERE id = ?", (int(action_id),))
        if not a:
            raise ValidationError(f"action {action_id} not found")
        a["payload"] = json.loads(a["payload"])
        if a["kind"] == "send_email" and a["status"] == "pending":
            # Show the full draft so the user sees exactly what will be sent.
            try:
                a["preview"] = self.services.email.get_draft(int(a["payload"]["draft_id"]))
            except ValidationError:
                a["preview"] = None
        if a["kind"] == "create_event" and a["status"] == "pending":
            ev = a["payload"]["event"]
            a["details"] = "\n".join(x for x in (
                f"Guests: {', '.join(ev['attendees'])}", ev["location"] and f"Where: {ev['location']}",
                ev["description"] and f"\n{ev['description']}") if x)
        return a

    def pending(self) -> list[dict]:
        rows = self.store.query("SELECT id FROM pending_actions WHERE status = 'pending' ORDER BY id")
        return [self.get(r["id"]) for r in rows]

    def confirm(self, action_id: int) -> dict:
        # Atomically claim the action so a double click cannot run it twice.
        cur = self.store.execute(
            "UPDATE pending_actions SET status = 'executing' WHERE id = ? AND status = 'pending'",
            (int(action_id),))
        if cur.rowcount != 1:
            raise ValidationError("this action is no longer pending")
        a = self.get(action_id)
        try:
            result = self._execute(a["kind"], a["payload"])
            status = "done"
        except Exception as e:  # report failure to the user, keep the record
            log.warning("action id=%s failed: %s", action_id, type(e).__name__)
            result, status = {"error": str(e) if isinstance(e, ValidationError) else
                              f"{type(e).__name__}: action failed"}, "failed"
        self.store.execute(
            "UPDATE pending_actions SET status = ?, result = ?, resolved_at = ? WHERE id = ?",
            (status, json.dumps(result), now_iso(), int(action_id)))
        log.info("action id=%s kind=%s -> %s", action_id, a["kind"], status)
        return {"id": int(action_id), "status": status, "result": result}

    def cancel(self, action_id: int) -> dict:
        cur = self.store.execute(
            "UPDATE pending_actions SET status = 'cancelled', resolved_at = ? "
            "WHERE id = ? AND status = 'pending'", (now_iso(), int(action_id)))
        if cur.rowcount != 1:
            raise ValidationError("this action is no longer pending")
        return {"id": int(action_id), "status": "cancelled"}

    def _execute(self, kind: str, p: dict) -> dict:
        if kind == "send_email":
            return self.services.email.send_draft(int(p["draft_id"]))
        if kind == "delete_task":
            return {"deleted_task": self.services.tasks.delete(int(p["task_id"]))}
        if kind == "delete_expense":
            return {"deleted_expense": self.services.money.delete(int(p["expense_id"]))}
        if kind == "delete_note":
            return {"deleted_note": self.services.notes.delete(int(p["note_id"]))}
        cal = self.services.calendar
        if kind == "create_event":
            return {"created_event": cal.create(p["event"])}
        if kind == "update_event":
            return {"updated_event": cal.update(p["event_id"], p["changes"])}
        if kind == "delete_event":
            return {"deleted_event": cal.delete(p["event_id"])}
        raise ValidationError(f"unknown action kind {kind}")
