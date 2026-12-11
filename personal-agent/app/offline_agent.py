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


class LocalAgent:
    mode = "offline"

    def __init__(self, services):
        self.s = services

    def reset(self, conversation_id: str) -> None:
        pass

    def chat(self, conversation_id: str, text: str) -> dict:
        tools: list[str] = []
        pending: list[dict] = []
        try:
            reply = self._handle(text.strip(), tools, pending)
        except ValidationError as e:
            reply = f"Sorry: {e}"
        return {"reply": reply, "tools_used": tools, "pending_actions": pending, "mode": self.mode}

    def _run(self, name, args, tools, pending):
        out, is_error, action = execute_tool(self.s, name, args)
        tools.append(name)
        if action:
            pending.append(action)
        if is_error:
            raise ValidationError(out.removeprefix("Error: "))
        return out

    def _handle(self, text: str, tools, pending) -> str:
        low = text.lower()
        s = self.s

        m = re.match(rf"^(?:add|new|schedule) event\s+(.+?)\s+{_DATE_WORDS}(?:\s+(?:at\s+)?"
                     r"(\d{1,2}:\d{2}))?(?:\s+for\s+(\d+)\s*min(?:utes)?)?$", text, re.I)
        if m:
            title, day, at, minutes = m.groups()
            start = f"{day.lower()}T{int(at.split(':')[0]):02d}:{at.split(':')[1]}" if at else day.lower()
            out = self._run("create_event", {"title": title, "start": start,
                                             "duration_minutes": int(minutes) if minutes else None},
                            tools, pending)
            return f"Added {describe_event(json.loads(out)['created'])} to your calendar."

        if re.fullmatch(r"(my )?(calendar|agenda|schedule|events|what'?s on my calendar\??)", low):
            self._run("list_events", {"days": 7}, tools, pending)
            evs = s.calendar.agenda(7)
            if not evs:
                return "Nothing on your calendar for the next 7 days."
            return "Next 7 days:\n" + "\n".join(f"- [{e['id']}] {describe_event(e)}"
                                                  + (f" @ {e['location']}" if e["location"] else "")
                                                  for e in evs)

        m = re.match(rf"^free(?: time)?(?:\s+(?:on\s+)?{_DATE_WORDS})?(?:\s+for\s+(\d+)\s*min(?:utes)?)?\??$", low)
        if m:
            day = parse_date(m.group(1) or "today", s.today())
            minutes = int(m.group(2) or 30)
            self._run("find_free_time", {"date": day, "duration_minutes": minutes}, tools, pending)
            slots = s.calendar.free_slots(day, minutes)
            if not slots:
                return f"No free {minutes}-minute gaps between 09:00 and 18:00 on {day}."
            fmt = lambda x: datetime.fromisoformat(x).strftime("%H:%M")  # noqa: E731
            return f"Free on {day}:\n" + "\n".join(f"- {fmt(x['start'])}–{fmt(x['end'])} ({x['minutes']} min)"
                                                     for x in slots)

        m = re.match(r"^(?:add task|add|todo|task|remind me to)[:\s]+(.+)$", text, re.I)
        if m:
            body = m.group(1)
            priority = "high" if re.search(r"!high|\burgent\b", body, re.I) else \
                "low" if re.search(r"!low", body, re.I) else None
            due = None
            dm = re.search(rf"\b(?:by |on |due )?{_DATE_WORDS}\b", body, re.I)
            if dm:
                due = dm.group(1).lower()
                body = body[:dm.start()] + body[dm.end():]
            title = re.sub(r"!high|!low|\burgent\b", "", body, flags=re.I).strip(" .,-")
            self._run("add_task", {"title": title, "due_date": due, "priority": priority}, tools, pending)
            t = s.tasks.list(status="open")
            added = max(t, key=lambda x: x["id"])
            return (f"Added task #{added['id']}: {added['title']}"
                    + (f" (due {added['due_date']})" if added["due_date"] else "")
                    + f", {added['priority']} priority.")

        m = re.match(r"^(?:done|complete|finish(?:ed)?)(?: task)?\s+#?(\d+)$", low)
        if m:
            self._run("complete_task", {"task_id": int(m.group(1))}, tools, pending)
            return f"Marked task #{m.group(1)} as done."

        m = re.match(r"^delete (task|expense)\s+#?(\d+)$", low)
        if m:
            kind = m.group(1)
            key = "task_id" if kind == "task" else "expense_id"
            self._run(f"delete_{kind}", {key: int(m.group(2))}, tools, pending)
            return (f"{pending[-1]['summary']}. This needs your confirmation: "
                    "press Confirm in the Approvals panel.")

        if re.search(r"\b(plan my day|prioriti[sz]e|what should i do)\b", low):
            self._run("prioritize_tasks", {}, tools, pending)
            ranked = s.tasks.prioritized()
            if not ranked:
                return "You have no open tasks."
            return "Suggested order:\n" + "\n".join(
                f"{i}. #{t['id']} {t['title']} ({t['reason']})" for i, t in enumerate(ranked[:10], 1))

        if re.fullmatch(r"(my )?(tasks|todos?|to-?do list|today|what'?s on (my list|today)\??)", low):
            self._run("list_tasks", {"status": "open"}, tools, pending)
            tasks = s.tasks.list(status="open")
            if not tasks:
                return "No open tasks."
            return "Open tasks:\n" + "\n".join(
                f"- #{t['id']} {t['title']} [{t['priority']}]"
                + (f" due {t['due_date']}" if t["due_date"] else "") for t in tasks)

        m = re.match(r"^read(?: email)?\s+(\S+)$", low)
        if m:
            self._run("read_email", {"email_id": m.group(1)}, tools, pending)
            msg = s.email.read(m.group(1))
            return f"From: {msg['sender']}\nSubject: {msg['subject']}\n\n{msg['body']}"

        if re.search(r"\b(inbox|e-?mails?|mail)\b", low):
            self._run("list_emails", {"limit": 20}, tools, pending)
            return inbox_digest(s.email.provider.list_messages(20))

        m = re.match(r"^(?:spent|paid|log|expense)\s+\$?([\d,]+(?:\.\d{1,2})?)\s*(.*)$", text, re.I)
        if m:
            rest = m.group(2)
            merchant = ""
            mm = re.search(r"\bat\s+(.+?)(?:\s+(?:on|for)\b.*)?$", rest, re.I)
            if mm:
                merchant = mm.group(1).strip()
            note = re.sub(r"^(on|for)\s+", "", re.sub(r"\bat\s+.+$", "", rest, flags=re.I).strip(), flags=re.I)
            out = self._run("log_expense", {"amount": float(m.group(1).replace(",", "")),
                                            "merchant": merchant, "note": note}, tools, pending)
            e = json.loads(out)
            reply = f"Logged {e['amount']} ({e['category']}) as expense #{e['id']}."
            if e.get("budget_alert"):
                reply += f"\nBudget alert: {e['budget_alert']['message']}"
            return reply

        m = re.match(r"^(?:set )?budget\s+([a-z]+)\s+\$?([\d,]+(?:\.\d{1,2})?)$", low)
        if m:
            self._run("set_budget", {"category": m.group(1).title(),
                                     "monthly_limit": float(m.group(2).replace(",", ""))}, tools, pending)
            return f"Monthly budget for {m.group(1).title()} set to {m.group(2)}."

        if re.search(r"\b(spending|spent|budget|money|expenses?)\b", low):
            self._run("spending_summary", {}, tools, pending)
            sm = s.money.summary()
            lines = [f"{sm['month']}: {sm['total']} across {sm['expense_count']} expense(s)."]
            lines += [f"- {r['category']}: {r['spent']}" + (f" of {r['budget']}" if r["budget"] else "")
                      for r in sm["by_category"]]
            lines += [f"Alert: {a['message']}" for a in sm["alerts"]]
            lines.append("(Informational tracking only, not financial advice.)")
            return "\n".join(lines)

        return OFFLINE_HELP
