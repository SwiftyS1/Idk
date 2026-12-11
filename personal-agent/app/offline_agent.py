"""Offline fallback agent.

A small rule-based command parser used when no Claude credentials are
configured, so the app is still useful (and testable) offline. It calls the
same tools as Claude (via execute_tool), so validation and the confirmation
gate apply to it too.
"""
from __future__ import annotations

import json
import re
from datetime import datetime

from .calendar_service import describe_event
from .email_service import inbox_digest
from .skills import SKILL_COMMANDS
from .tools import execute_tool
from .validation import ValidationError, parse_date

OFFLINE_HELP = """I'm in offline mode (no Claude API credentials), so I understand simple commands:
- add task Pay rent tomorrow !high       - tasks / today / plan my day
- agenda (next 7 days)                   - free time tomorrow for 60 min
- add event Lunch with Sam tomorrow 12:30 for 45 min
- done 3 (complete task 3)               - delete task 3 (asks for confirmation)
- inbox / summarize my email             - read m1
- spent 12.50 on lunch at Chipotle       - spending / budget alerts
- budget Dining 300                      - delete expense 4 (asks for confirmation)
Set ANTHROPIC_API_KEY (or run `ant auth login`) and restart for full natural-language chat."""

_DATE_WORDS = r"(today|tomorrow|\d{4}-\d{2}-\d{2})"


class _Turn:
    """Tools used and actions queued while answering one message."""

    def __init__(self, services):
        self.services, self.tools, self.pending = services, [], []

    def run(self, name: str, args) -> str:
        """Call a tool like Claude would; a tool error becomes a ValidationError."""
        out, is_error, action = execute_tool(self.services, name, args)
        self.tools.append(name)
        if action:
            self.pending.append(action)
        if is_error:
            raise ValidationError(out.removeprefix("Error: "))
        return out


# ----- one handler per command: (regex match, turn) -> reply text -------------
def _add_event(m, turn):
    title, day, at, minutes = m.groups()
    start = f"{day.lower()}T{int(at.split(':')[0]):02d}:{at.split(':')[1]}" if at else day.lower()
    out = turn.run("create_event", {"title": title, "start": start,
                                    "duration_minutes": int(minutes) if minutes else None})
    return f"Added {describe_event(json.loads(out)['created'])} to your calendar."


def _agenda(m, turn):
    turn.run("list_events", {"days": 7})
    evs = turn.services.calendar.agenda(7)
    if not evs:
        return "Nothing on your calendar for the next 7 days."
    return "Next 7 days:\n" + "\n".join(f"- [{e['id']}] {describe_event(e)}"
                                        + (f" @ {e['location']}" if e["location"] else "")
                                        for e in evs)


def _free_time(m, turn):
    s = turn.services
    day = parse_date(m.group(1) or "today", s.today())
    minutes = int(m.group(2) or 30)
    turn.run("find_free_time", {"date": day, "duration_minutes": minutes})
    slots = s.calendar.free_slots(day, minutes)
    if not slots:
        return f"No free {minutes}-minute gaps between 09:00 and 18:00 on {day}."
    fmt = lambda x: datetime.fromisoformat(x).strftime("%H:%M")  # noqa: E731
    return f"Free on {day}:\n" + "\n".join(f"- {fmt(x['start'])}–{fmt(x['end'])} ({x['minutes']} min)"
                                           for x in slots)


def _add_task(m, turn):
    body = m.group(1)
    priority = "high" if re.search(r"!high|\burgent\b", body, re.I) else \
        "low" if re.search(r"!low", body, re.I) else None
    due = None
    dm = re.search(rf"\b(?:by |on |due )?{_DATE_WORDS}\b", body, re.I)
    if dm:
        due = dm.group(1).lower()
        body = body[:dm.start()] + body[dm.end():]
    title = re.sub(r"!high|!low|\burgent\b", "", body, flags=re.I).strip(" .,-")
    turn.run("add_task", {"title": title, "due_date": due, "priority": priority})
    added = max(turn.services.tasks.list(status="open"), key=lambda x: x["id"])
    return (f"Added task #{added['id']}: {added['title']}"
            + (f" (due {added['due_date']})" if added["due_date"] else "")
            + f", {added['priority']} priority.")


def _complete_task(m, turn):
    turn.run("complete_task", {"task_id": int(m.group(1))})
    return f"Marked task #{m.group(1)} as done."


def _delete(m, turn):
    kind = m.group(1)
    key = "task_id" if kind == "task" else "expense_id"
    turn.run(f"delete_{kind}", {key: int(m.group(2))})
    return (f"{turn.pending[-1]['summary']}. This needs your confirmation: "
            "press Confirm in the Approvals panel.")


def _plan_day(m, turn):
    turn.run("prioritize_tasks", {})
    ranked = turn.services.tasks.prioritized()
    if not ranked:
        return "You have no open tasks."
    return "Suggested order:\n" + "\n".join(
        f"{i}. #{t['id']} {t['title']} ({t['reason']})" for i, t in enumerate(ranked[:10], 1))


def _list_tasks(m, turn):
    turn.run("list_tasks", {"status": "open"})
    tasks = turn.services.tasks.list(status="open")
    if not tasks:
        return "No open tasks."
    return "Open tasks:\n" + "\n".join(
        f"- #{t['id']} {t['title']} [{t['priority']}]"
        + (f" due {t['due_date']}" if t["due_date"] else "") for t in tasks)


def _read_email(m, turn):
    turn.run("read_email", {"email_id": m.group(1)})
    msg = turn.services.email.read(m.group(1))
    return f"From: {msg['sender']}\nSubject: {msg['subject']}\n\n{msg['body']}"


def _inbox(m, turn):
    turn.run("list_emails", {"limit": 20})
    return inbox_digest(turn.services.email.provider.list_messages(20))


def _log_expense(m, turn):
    rest = m.group(2)
    merchant = ""
    mm = re.search(r"\bat\s+(.+?)(?:\s+(?:on|for)\b.*)?$", rest, re.I)
    if mm:
        merchant = mm.group(1).strip()
    note = re.sub(r"^(on|for)\s+", "", re.sub(r"\bat\s+.+$", "", rest, flags=re.I).strip(), flags=re.I)
    e = json.loads(turn.run("log_expense", {"amount": float(m.group(1).replace(",", "")),
                                            "merchant": merchant, "note": note}))
    reply = f"Logged {e['amount']} ({e['category']}) as expense #{e['id']}."
    if e.get("budget_alert"):
        reply += f"\nBudget alert: {e['budget_alert']['message']}"
    return reply


def _set_budget(m, turn):
    turn.run("set_budget", {"category": m.group(1).title(),
                            "monthly_limit": float(m.group(2).replace(",", ""))})
    return f"Monthly budget for {m.group(1).title()} set to {m.group(2)}."


def _spending(m, turn):
    turn.run("spending_summary", {})
    sm = turn.services.money.summary()
    lines = [f"{sm['month']}: {sm['total']} across {sm['expense_count']} expense(s)."]
    lines += [f"- {r['category']}: {r['spent']}" + (f" of {r['budget']}" if r["budget"] else "")
              for r in sm["by_category"]]
    lines += [f"Alert: {a['message']}" for a in sm["alerts"]]
    lines.append("(Informational tracking only, not financial advice.)")
    return "\n".join(lines)


def _cmd(kind: str, pattern: str, handler, original_text: bool = False, fast: bool = False):
    """kind: match | fullmatch | search. original_text=True matches the message as typed
    (case-insensitively, keeping the user's capitalisation in the groups); otherwise the
    lower-cased message is matched. fast=True: exact enough to answer without Claude even
    when Claude is available (the token saver's local shortcut)."""
    regex = re.compile(pattern, re.I if original_text else 0)
    return getattr(regex, kind), original_text, handler, fast


# Checked in order; the first match wins. The order matters: "add event" must come
# before "add <task>", and specific commands before the broad keyword searches.
COMMANDS = [
    _cmd("match", rf"^(?:add|new|schedule) event\s+(.+?)\s+{_DATE_WORDS}(?:\s+(?:at\s+)?"
                  r"(\d{1,2}:\d{2}))?(?:\s+for\s+(\d+)\s*min(?:utes)?)?$", _add_event, original_text=True,
         fast=True),
    _cmd("fullmatch", r"(my )?(calendar|agenda|schedule|events|what'?s on my calendar\??)", _agenda, fast=True),
    _cmd("match", rf"^free(?: time)?(?:\s+(?:on\s+)?{_DATE_WORDS})?(?:\s+for\s+(\d+)\s*min(?:utes)?)?\??$",
         _free_time, fast=True),
    # Strict form first (safe to answer without Claude), then the looser offline form.
    _cmd("match", r"^(?:add task|todo)[:\s]+(.+)$", _add_task, original_text=True, fast=True),
    _cmd("match", r"^(?:add task|add|todo|task|remind me to)[:\s]+(.+)$", _add_task, original_text=True),
    _cmd("match", r"^(?:done|complete|finish(?:ed)?)(?: task)?\s+#?(\d+)$", _complete_task, fast=True),
    _cmd("match", r"^delete (task|expense)\s+#?(\d+)$", _delete, fast=True),
    _cmd("search", r"\b(plan my day|prioriti[sz]e|what should i do)\b", _plan_day),
    _cmd("fullmatch", r"(my )?(tasks|todos?|to-?do list|today|what'?s on (my list|today)\??)", _list_tasks,
         fast=True),
    _cmd("match", r"^read(?: email)?\s+(\S+)$", _read_email),
    _cmd("search", r"\b(inbox|e-?mails?|mail)\b", _inbox),
    _cmd("match", r"^(?:spent|paid)\s+\$([\d,]+(?:\.\d{1,2})?)\s*(.*)$", _log_expense, original_text=True,
         fast=True),
    _cmd("match", r"^(?:spent|paid|log|expense)\s+\$?([\d,]+(?:\.\d{1,2})?)\s*(.*)$", _log_expense,
         original_text=True),
    _cmd("match", r"^(?:set )?budget\s+([a-z]+)\s+\$?([\d,]+(?:\.\d{1,2})?)$", _set_budget, fast=True),
    _cmd("search", r"\b(spending|spent|budget|money|expenses?)\b", _spending),
]


def _all_commands(services):
    """Skill commands first (they are more specific, e.g. "remind me to X in 20 minutes"
    must win over "remind me to X"), then the core commands. Skills that are switched
    off are skipped. Yields (matcher, original_text, handler, fast)."""
    for skill, matcher, original_text, handler in SKILL_COMMANDS:
        if services.skills.enabled(skill):
            yield matcher, original_text, handler, True
    yield from COMMANDS


def run_command(services, text: str, fast_only: bool = False) -> dict | None:
    """Answer `text` with a local command. Returns None when no command matches
    (with fast_only=True, only commands exact enough to skip Claude are tried)."""
    turn = _Turn(services)
    text = text.strip()
    low = text.lower()
    for matcher, original_text, handler, fast in _all_commands(services):
        if fast_only and not fast:
            continue
        m = matcher(text if original_text else low)
        if m:
            try:
                reply = handler(m, turn)
            except ValidationError as e:
                reply = f"Sorry: {e}"
            return {"reply": reply, "tools_used": turn.tools, "pending_actions": turn.pending}
    return None


class LocalAgent:
    mode = "offline"

    def __init__(self, services):
        self.s = services

    def reset(self, conversation_id: str) -> None:
        pass

    def chat(self, conversation_id: str, text: str) -> dict:
        result = run_command(self.s, text) or {"reply": OFFLINE_HELP, "tools_used": [],
                                               "pending_actions": []}
        return {**result, "mode": self.mode}
