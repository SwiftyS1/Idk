"""Characterization tests: pin the exact current behaviour of the tool layer
and the offline agent, so refactors can prove they changed nothing.

The golden files were generated from the code before the agent/tools refactor.
To regenerate after an *intended* behaviour change:
    UPDATE_GOLDEN=1 python -m pytest tests/test_characterization.py
then review the diff of tests/golden/ carefully.
"""
import json
import os
import re
from pathlib import Path

from app.agent import LocalAgent
from app.tools import TOOL_NAMES, TOOLS, execute_tool

GOLDEN = Path(__file__).parent / "golden"


def normalize(value, ids: dict):
    """Mask values that change between runs: wall-clock timestamps and random event ids."""
    text = json.dumps(value, ensure_ascii=False, indent=1, sort_keys=False)
    text = re.sub(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?![-+:\d])", "<now>", text)
    return re.sub(r"ev_[0-9a-f]{10}", lambda m: ids.setdefault(m.group(0), f"ev#{len(ids) + 1}"), text)


def check(name: str, value, ids: dict):
    path = GOLDEN / f"{name}.json"
    actual = normalize(value, ids)
    if os.environ.get("UPDATE_GOLDEN"):
        path.write_text(actual + "\n", encoding="utf-8")
    assert actual == path.read_text(encoding="utf-8").rstrip("\n"), f"{name} changed"


def test_tool_definitions_unchanged():
    # Exact schemas *and order*: this list is sent to Claude on every request.
    check("tool_definitions", TOOLS, {})
    assert TOOL_NAMES == {t["name"] for t in TOOLS}


# Every tool, success and error paths, in an order where state builds up.
TOOL_SCRIPT = [
    ("add_task", {"title": "Pay rent", "due_date": "tomorrow", "priority": "high", "notes": "online"}),
    ("add_task", {"title": "Old thing", "due_date": "2026-12-01"}),
    ("add_task", {"title": "No date"}),
    ("add_task", {}),
    ("add_task", {"title": "x", "extra": 1}),
    ("add_task", {"title": "x", "priority": "max"}),
    ("add_task", "not an object"),
    ("list_tasks", {}),
    ("list_tasks", {"status": "all", "due": "overdue"}),
    ("list_tasks", {"due": "today"}),
    ("prioritize_tasks", {}),
    ("set_task_priority", {"task_id": 3, "priority": "low"}),
    ("set_task_priority", {"task_id": True, "priority": "low"}),
    ("complete_task", {"task_id": 2}),
    ("complete_task", {"task_id": 2}),
    ("complete_task", {"task_id": 99}),
    ("complete_task", {"task_id": "1"}),
    ("delete_task", {"task_id": 3}),
    ("delete_task", {"task_id": 404}),
    ("list_emails", {"limit": 3}),
    ("list_emails", {"unread_only": True}),
    ("read_email", {"email_id": "m5"}),
    ("read_email", {"email_id": "zz"}),
    ("draft_reply", {"email_id": "m1", "body": "Thursday works."}),
    ("draft_reply", {"email_id": "m2", "body": "ok"}),
    ("draft_email", {"to": "sam@example.org", "subject": "Hi", "body": "Hello"}),
    ("draft_email", {"to": "bad", "subject": "Hi", "body": "Hello"}),
    ("draft_email", {"to": "a@b.com", "subject": "Hi\nBcc: x@y.com", "body": "Hello"}),
    ("send_email", {"draft_id": 2}),
    ("send_email", {"draft_id": 77}),
    ("log_expense", {"amount": 12.5, "merchant": "Chipotle"}),
    ("log_expense", {"amount": 30, "merchant": "Mystery", "category": "Gifts", "date": "yesterday", "note": "bday"}),
    ("log_expense", {"amount": 0}),
    ("log_expense", {"amount": True}),
    ("log_expense", {"amount": 5, "category": "Yachts"}),
    ("log_expense", {"amount": 9, "date": "2026-11-30"}),
    ("set_budget", {"category": "Dining", "monthly_limit": 10}),
    ("set_budget", {"category": "Dining", "monthly_limit": -1}),
    ("log_expense", {"amount": 1, "merchant": "cafe"}),
    ("categorize_expense", {"expense_id": 1, "category": "Gifts"}),
    ("categorize_expense", {"expense_id": 99, "category": "Gifts"}),
    ("list_expenses", {}),
    ("list_expenses", {"month": "2026-11"}),
    ("list_expenses", {"category": "Gifts"}),
    ("list_expenses", {"month": "Nov"}),
    ("spending_summary", {}),
    ("budget_alerts", {}),
    ("delete_expense", {"expense_id": 2}),
    ("delete_expense", {"expense_id": 99}),
    ("list_events", {}),
    ("list_events", {"start_date": "2026-12-12", "days": 7}),
    ("find_free_time", {}),
    ("find_free_time", {"date": "2026-12-12", "duration_minutes": 90, "day_start": "08:00", "day_end": "20:00"}),
    ("find_free_time", {"day_start": "nine"}),
    ("create_event", {"title": "Gym", "start": "2026-12-12T07:00", "duration_minutes": 45, "location": "Y"}),
    ("create_event", {"title": "Holiday", "start": "2026-12-24"}),
    ("create_event", {"title": "Coffee", "start": "2026-12-14T10:00", "attendees": ["sam@example.org", "sam@example.org"]}),
    ("create_event", {"title": "Bad", "start": "2026-12-14T10:00", "end": "2026-12-14T09:00"}),
    ("create_event", {"title": "Bad", "start": "3pm"}),
    ("create_event", {"title": "Bad", "start": "2026-12-14T10:00", "attendees": [1]}),
    ("list_events", {"days": 3}),
    ("delete_event", {"event_id": "missing"}),
    ("nope", {}),
]


def test_every_tool_output_unchanged(services):
    ids, transcript = {}, []
    for name, args in TOOL_SCRIPT:
        text, is_error, action = execute_tool(services, name, args)
        transcript.append({"call": [name, args], "is_error": is_error, "text": text,
                           "action": action})
    # update_event needs ids that only exist at runtime: run it against the seeded events.
    agenda = services.calendar.agenda(7)
    by_title = {e["title"]: e["id"] for e in agenda}
    for title, args in [("Lunch with Sam", {"start": "2026-12-11T13:00"}),
                        ("Lunch with Sam", {"title": "Lunch w/ Sam", "location": "Cafe"}),
                        ("Team stand-up", {"start": "2026-12-11T10:00", "duration_minutes": 30}),
                        ("Gym", {}), ("Mom's birthday", {"start": "2026-12-18"})]:
        text, is_error, action = execute_tool(services, "update_event", {"event_id": by_title[title], **args})
        transcript.append({"call": ["update_event", title, args], "is_error": is_error, "text": text,
                           "action": action})
    text, is_error, action = execute_tool(services, "delete_event", {"event_id": by_title["Gym"]})
    transcript.append({"call": ["delete_event", "Gym"], "is_error": is_error, "text": text, "action": action})
    check("tool_transcript", transcript, ids)


# Offline commands, including odd inputs whose current handling is pinned as-is.
OFFLINE_SCRIPT = [
    "help", "", "   ", "tasks", "plan my day",
    "add task Pay rent tomorrow !high", "add task call mom urgent", "add Water plants !low",
    "todo: renew passport by 2026-12-20", "remind me to stretch today", "task list",
    "add task", "add task !high", "What's on today?", "my todos", "what should I do",
    "done 1", "complete task #2", "finished 3", "done 999", "delete task 4", "delete expense 9",
    "inbox", "Summarize my e-mails", "read m4", "read email m1", "read zz",
    "spent $12.50 on lunch at Chipotle", "paid 1,200 for rent", "log 5", "expense 3.333 coffee",
    "spent 20 at Shell on the way home", "budget dining 10", "set budget groceries $1,000",
    "budget food 400", "spent 1 at cafe", "spending", "how much money?", "budget alerts",
    "agenda", "my calendar", "What's on my calendar?", "free", "free time today for 60 min",
    "free on 2026-12-12 for 90 minutes", "free tomorrow?", "free 2026-13-01",
    "add event Call with bank tomorrow 15:00 for 30 min", "schedule event Review today at 9:05",
    "new event Party 2026-12-24", "add event Bad tomorrow 25:00", "add event No date here",
    "DONE 5", "what's the weather?",
]


def test_offline_agent_replies_unchanged(services):
    agent, ids = LocalAgent(services), {}
    transcript = []
    for text in OFFLINE_SCRIPT:
        r = agent.chat("c", text)
        transcript.append({"in": text, "reply": r["reply"], "tools_used": r["tools_used"],
                           "pending": [a["summary"] for a in r["pending_actions"]], "mode": r["mode"]})
    check("offline_transcript", transcript, ids)
