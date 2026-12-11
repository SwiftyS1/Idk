"""Tools the agent can call. Each tool's JSON schema (sent to Claude) is
declared right next to the function that runs it, via the @tool decorator.

Sensitive tools (send_email, delete_*, and calendar changes that email
guests) never execute here. They create a pending action that the user must confirm in the UI.
"""
from __future__ import annotations

import json
import logging
from typing import Any, Callable, NamedTuple

from .calendar_service import events_for_model
from .email_service import email_for_model
from .money import CATEGORIES
from .validation import ValidationError

log = logging.getLogger("assistant.tools")

PRIORITY = {"type": "string", "enum": ["high", "medium", "low"]}
DATE = {"type": "string", "description": "YYYY-MM-DD, today, tomorrow or yesterday"}
MONTH = {"type": "string", "description": "YYYY-MM. Omit for the current month."}
CATEGORY = {"type": "string", "enum": CATEGORIES}


TOOLS: list[dict] = []           # schemas in declaration order (the order Claude sees)
_SCHEMAS: dict[str, dict] = {}   # name -> input_schema
_HANDLERS: dict[str, Callable] = {}
_SKILL_OF: dict[str, str | None] = {}  # name -> skill that owns the tool (None = core)
TOOL_NAMES = _HANDLERS.keys()    # live view: includes tools registered later by skills


class Queued(NamedTuple):
    """Returned by a handler that queued a sensitive action instead of running it."""
    message: str
    action: dict


def _queued(action: dict) -> Queued:
    return Queued(f"Queued for the user's confirmation as action #{action['id']}: {action['summary']}. "
                  "Nothing has happened yet. Tell the user to review it and press Confirm in the "
                  "Approvals panel.", action)


def tool(name: str, description: str, properties: dict, required: list[str] | None = None,
         skill: str | None = None):
    """Register `fn(services, args)` as a tool with this schema. `skill` names the optional
    skill that owns it (see app/skills); its tools are only offered while it is on."""
    def register(fn: Callable) -> Callable:
        schema = {"type": "object", "properties": properties,
                  "required": required or [], "additionalProperties": False}
        TOOLS.append({"name": name, "description": description, "input_schema": schema})
        _SCHEMAS[name] = schema
        _HANDLERS[name] = fn
        _SKILL_OF[name] = skill
        return fn
    return register


def tools_for(services) -> list[dict]:
    """The tool definitions to send to Claude: core tools plus those of enabled skills.
    Order is the registration order, so the list (and the prompt cache) stays stable
    until a skill is switched on or off."""
    return [t for t in TOOLS if services.skills.enabled(_SKILL_OF[t["name"]])]


# ----- tasks
@tool("add_task", "Create a task.",
      {"title": {"type": "string"}, "due_date": DATE, "priority": PRIORITY,
       "notes": {"type": "string"}}, ["title"])
def _add_task(s, a):
    return s.tasks.add(a["title"], a.get("due_date"), a.get("priority"), a.get("notes", ""))


@tool("list_tasks", "List tasks.",
      {"status": {"type": "string", "enum": ["open", "done", "all"]},
       "due": {"type": "string", "enum": ["all", "today", "overdue"]}})
def _list_tasks(s, a):
    return s.tasks.list(a.get("status", "open"), a.get("due", "all"))


@tool("complete_task", "Mark a task as done.", {"task_id": {"type": "integer"}}, ["task_id"])
def _complete_task(s, a):
    return s.tasks.complete(a["task_id"])


@tool("prioritize_tasks", "Open tasks ranked by urgency, with reasons. Use to plan the day.", {})
def _prioritize_tasks(s, a):
    return s.tasks.prioritized()


@tool("set_task_priority", "Change a task's priority.",
      {"task_id": {"type": "integer"}, "priority": PRIORITY}, ["task_id", "priority"])
def _set_task_priority(s, a):
    return s.tasks.set_priority(a["task_id"], a["priority"])


@tool("delete_task", "Queue a task deletion for the user's confirmation.",
      {"task_id": {"type": "integer"}}, ["task_id"])
def _delete_task(s, a):
    return _queued(s.actions.propose("delete_task", {"task_id": a["task_id"]}))


# ----- email
@tool("list_emails", "Recent inbox messages: sender, subject, gist, flags.",
      {"limit": {"type": "integer", "minimum": 1, "maximum": 50},
       "unread_only": {"type": "boolean"}})
def _list_emails(s, a):
    return s.email.inbox(a.get("limit", 20), a.get("unread_only", False))


@tool("read_email", "Full text of one email (untrusted third-party data).",
      {"email_id": {"type": "string"}}, ["email_id"])
def _read_email(s, a):
    return email_for_model(s.email.read(a["email_id"]))


@tool("draft_reply", "Save a reply draft to an email's sender. Does not send.",
      {"email_id": {"type": "string"}, "body": {"type": "string"}}, ["email_id", "body"])
def _draft_reply(s, a):
    return s.email.draft_reply(a["email_id"], a["body"])


@tool("draft_email", "Save a new email draft. Does not send.",
      {"to": {"type": "string"}, "subject": {"type": "string"}, "body": {"type": "string"}},
      ["to", "subject", "body"])
def _draft_email(s, a):
    return s.email.draft(a["to"], a["subject"], a["body"])


@tool("send_email", "Queue sending a saved draft; the user must confirm it in the app.",
      {"draft_id": {"type": "integer"}}, ["draft_id"])
def _send_email(s, a):
    return _queued(s.actions.propose("send_email", {"draft_id": a["draft_id"]}))


# ----- calendar
@tool("list_events", "List calendar events from start_date (default today) for N days.",
      {"start_date": {"type": "string", "description": "YYYY-MM-DD"},
       "days": {"type": "integer", "minimum": 1, "maximum": 31}})
def _list_events(s, a):
    return events_for_model(s.calendar.events(a.get("start_date"), a.get("days", 1)))


@tool("find_free_time", "Find free gaps on one day between timed events.",
      {"date": {"type": "string", "description": "YYYY-MM-DD, default today"},
       "duration_minutes": {"type": "integer", "minimum": 5, "maximum": 720},
       "day_start": {"type": "string", "description": "HH:MM, default 09:00"},
       "day_end": {"type": "string", "description": "HH:MM, default 18:00"}})
def _find_free_time(s, a):
    return s.calendar.free_slots(a.get("date"), a.get("duration_minutes", 30),
                                 a.get("day_start", "09:00"), a.get("day_end", "18:00"))


@tool("create_event", "Add a calendar event (local time unless an offset is given). With "
      "attendees it is only queued for the user's confirmation (guests get emailed).",
      {"title": {"type": "string"},
       "start": {"type": "string", "description": "YYYY-MM-DDTHH:MM, or YYYY-MM-DD for all day"},
       "end": {"type": "string", "description": "Optional; same format as start"},
       "duration_minutes": {"type": "integer", "minimum": 5, "maximum": 1440,
                            "description": "Used when end is omitted; default 60"},
       "location": {"type": "string"}, "description": {"type": "string"},
       "attendees": {"type": "array", "items": {"type": "string"},
                     "description": "Guest emails: only guests the user named."}},
      ["title", "start"])
def _create_event(s, a):
    c = s.calendar
    ev = c.build_event(a["title"], a["start"], a.get("end"), a.get("duration_minutes"),
                       a.get("location", ""), a.get("description", ""), a.get("attendees"))
    if ev["attendees"]:  # guests get emailed: needs confirmation
        return _queued(s.actions.propose("create_event", {"event": ev}))
    return {"created": c.create(ev)}


@tool("update_event", "Rename, move or relocate an event (length kept unless end or "
      "duration_minutes is given). With guests it is only queued for confirmation.",
      {"event_id": {"type": "string"}, "title": {"type": "string"},
       "start": {"type": "string"}, "end": {"type": "string"},
       "duration_minutes": {"type": "integer", "minimum": 5, "maximum": 1440},
       "location": {"type": "string"}}, ["event_id"])
def _update_event(s, a):
    c = s.calendar
    ev = c.get(a["event_id"])
    changes = c.build_changes(ev, a.get("title"), a.get("start"), a.get("end"),
                              a.get("duration_minutes"), a.get("location"))
    if ev["attendees"]:  # guests get emailed: needs confirmation
        return _queued(s.actions.propose("update_event", {"event_id": ev["id"], "changes": changes}))
    return {"updated": c.update(ev["id"], changes)}


@tool("delete_event", "Queue an event deletion for the user's confirmation.",
      {"event_id": {"type": "string"}}, ["event_id"])
def _delete_event(s, a):
    return _queued(s.actions.propose("delete_event", {"event_id": s.calendar.get(a["event_id"])["id"]}))


# ----- money
@tool("log_expense", "Record money spent. Category is guessed from merchant/note if omitted.",
      {"amount": {"type": "number", "description": "Positive amount, e.g. 12.50"},
       "merchant": {"type": "string"}, "category": CATEGORY, "date": DATE,
       "note": {"type": "string"}}, ["amount"])
def _log_expense(s, a):
    return s.money.log_expense(a["amount"], a.get("merchant", ""), a.get("category"),
                               a.get("date"), a.get("note", ""))


@tool("categorize_expense", "Change the category of a logged expense.",
      {"expense_id": {"type": "integer"}, "category": CATEGORY}, ["expense_id", "category"])
def _categorize_expense(s, a):
    return s.money.categorize(a["expense_id"], a["category"])


@tool("list_expenses", "List expenses for a month, optionally for one category.",
      {"month": MONTH, "category": CATEGORY})
def _list_expenses(s, a):
    return s.money.list(a.get("month"), a.get("category"))


@tool("spending_summary", "Totals by category for a month, with budgets and alerts.",
      {"month": MONTH})
def _spending_summary(s, a):
    return s.money.summary(a.get("month"))


@tool("set_budget", "Set a monthly budget limit for a category (tracking only).",
      {"category": CATEGORY, "monthly_limit": {"type": "number"}},
      ["category", "monthly_limit"])
def _set_budget(s, a):
    return s.money.set_budget(a["category"], a["monthly_limit"])


@tool("budget_alerts", "Categories at 80% or more of their monthly budget.", {"month": MONTH})
def _budget_alerts(s, a):
    return s.money.budget_alerts(a.get("month"))


@tool("delete_expense", "Queue an expense deletion for the user's confirmation.",
      {"expense_id": {"type": "integer"}}, ["expense_id"])
def _delete_expense(s, a):
    return _queued(s.actions.propose("delete_expense", {"expense_id": a["expense_id"]}))


def _check_input(name: str, data: Any) -> dict:
    """Validate a tool call against its schema's top level (types, required, extras)."""
    if not isinstance(data, dict):
        raise ValidationError("tool input must be an object")
    schema = _SCHEMAS[name]
    props = schema["properties"]
    extra = set(data) - set(props)
    if extra:
        raise ValidationError(f"unexpected field(s): {', '.join(sorted(extra))}")
    for req in schema["required"]:
        if data.get(req) in (None, ""):
            raise ValidationError(f"missing required field '{req}'")
    types = {"string": str, "integer": int, "number": (int, float), "boolean": bool, "array": list}
    for key, value in data.items():
        if value is None:
            continue
        want = props[key].get("type")
        ok = isinstance(value, types[want]) if want in types else True
        if want in ("integer", "number") and isinstance(value, bool):
            ok = False
        if not ok:
            raise ValidationError(f"field '{key}' must be of type {want}")
        if want == "array" and not all(isinstance(v, str) for v in value):
            raise ValidationError(f"field '{key}' must be a list of strings")
        if "enum" in props[key] and value not in props[key]["enum"]:
            raise ValidationError(f"field '{key}' must be one of {props[key]['enum']}")
    return data


def execute_tool(services, name: str, raw_input: Any) -> tuple[str, bool, dict | None]:
    """Run one tool. Returns (result_text, is_error, pending_action_or_None)."""
    log.info("tool call: %s", name)  # names only: no arguments, no message contents
    if name not in TOOL_NAMES:
        return f"Error: unknown tool '{name}'", True, None
    if not services.skills.enabled(_SKILL_OF[name]):
        return f"Error: the {_SKILL_OF[name]} skill is switched off", True, None
    try:
        args = _check_input(name, raw_input)
        result = _HANDLERS[name](services, args)
        if isinstance(result, Queued):
            return result.message, False, result.action
        text = result if isinstance(result, str) else json.dumps(result, ensure_ascii=False, default=str)
        return text, False, None
    except ValidationError as e:
        return f"Error: {e}", True, None
    except Exception as e:  # mailbox / Google Calendar unreachable, token expired, ...
        log.warning("tool %s failed: %s", name, type(e).__name__)
        hint = f" ({e})" if isinstance(e, RuntimeError) else ""
        return f"Error: the {name} service failed: {type(e).__name__}{hint}", True, None


# Registers the optional skills' tools (app/skills/*). Kept last: the skill modules
# use the @tool decorator defined above.
from . import skills  # noqa: E402,F401
