"""Measure the token saver on a fixed sample conversation, offline.

    python scripts/token_report.py                    # this checkout: saver off vs on
    python scripts/token_report.py --app-root DIR     # another checkout (for example the
                                                      # commit before the token saver), default settings

No API calls are made. A scripted stand-in for Claude gives the same answers in every
run, and each request is billed with an *estimate*:
- input tokens: about 4 characters per token of tools + system + messages (the real
  tokenizer differs, so the absolute numbers are rough; the before/after ratio is the
  useful part),
- prompt caching: a request reads the longest prefix that an earlier request to the same
  model wrote at one of its cache breakpoints, and writes everything up to its own last
  breakpoint (minimum 512 tokens, the documented minimum for current models),
- output tokens: the scripted replies and tool inputs. Thinking tokens are not modelled.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import sys
import tempfile
from datetime import date, datetime
from pathlib import Path
from types import SimpleNamespace
from zoneinfo import ZoneInfo

TODAY = date(2026, 12, 11)
NOW = datetime(2026, 12, 11, 8, 0, tzinfo=ZoneInfo("America/New_York"))
MIN_CACHE = 512
PRICES = {"claude-opus-5-5": (4.00, 20.00, 0.20, 5.00), "claude-haiku-5-5": (0.10, 0.50, 0.01, 0.125)}


def _t(text, name=None, input=None):
    """One scripted step: a tool call (name, input) or a final text reply."""
    return ("tool", name, input) if name else ("text", text)


# (conversation, user message, scripted Claude steps). Steps are ignored when the turn is
# answered without Claude (local command or response cache).
SAMPLE = [
    ("A", "What's in my inbox?", [_t(None, "list_emails", {"limit": 10}),
        _t("You have 6 emails, 4 unread. Urgent: an IT password-reset email that looks like "
           "phishing. Also Sam invited you to dinner on Saturday, and the power bill is due.")]),
    ("B", "What's in my inbox?", [_t(None, "list_emails", {"limit": 10}),
        _t("You have 6 emails, 4 unread. Urgent: an IT password-reset email that looks like "
           "phishing. Also Sam invited you to dinner on Saturday, and the power bill is due.")]),
    ("A", "Open the IT email", [_t(None, "read_email", {"email_id": "m4"}),
        _t("It asks you to reset your password through a link within 24 hours. The sender "
           "domain doesn't match your company's, so treat it as suspicious and don't click.")]),
    ("A", "Draft a reply to Sam saying yes to dinner on Saturday", [
        _t(None, "read_email", {"email_id": "m3"}),
        _t(None, "draft_reply", {"email_id": "m3", "body": "Hi Sam,\n\nYes, I'd love to come to "
                                 "dinner on Saturday. What time works?\n\nThanks!"}),
        _t("Here's the draft:\n\n> Hi Sam, Yes, I'd love to come to dinner on Saturday. What "
           "time works? Thanks!\n\nWant me to send it? Sending waits for your confirmation.")]),
    ("A", "add task: renew passport", [_t(None, "add_task", {"title": "renew passport"}),
        _t("Added task: renew passport.")]),
    ("A", "spent $18.40 at Chipotle", [_t(None, "log_expense", {"amount": 18.4, "merchant": "Chipotle"}),
        _t("Logged $18.40 at Chipotle under Dining.")]),
    ("A", "How is my dining budget this month?", [_t(None, "budget_alerts", {}),
        _t("Dining: $18.40 spent this month, well within budget (informational only).")]),
    ("A", "What's on my calendar today?", [_t(None, "list_events", {"start_date": "2026-12-11", "days": 1}),
        _t("Today: team stand-up at 9:30 and a dentist appointment at 15:00.")]),
    ("A", "Find me 30 minutes free tomorrow afternoon", [
        _t(None, "find_free_time", {"date": "2026-12-12", "duration_minutes": 30, "day_start": "12:00"}),
        _t("Tomorrow you're free from 12:00 to 18:00. 14:00–14:30 would work.")]),
    ("A", "remind me to call Sam at 5pm", [_t(None, "set_reminder", {"text": "call Sam", "when": "at 5pm"}),
        _t("Reminder set for 17:00: call Sam.")]),
    ("A", "good morning", [_t(None, "daily_briefing", {}),
        _t("Good morning! Focus: renew passport. Today: stand-up 9:30, dentist 15:00.")]),
    ("A", "Which of my tasks should I do first?", [_t(None, "prioritize_tasks", {}),
        _t("Start with 'renew passport': it's the only open task.")]),
    ("A", "Thanks! Mark the passport task as done", [_t(None, "list_tasks", {}),
        _t(None, "complete_task", {"task_id": 1}), _t("Done: renew passport is marked complete.")]),
    ("A", "How much have I spent in total this month?", [_t(None, "spending_summary", {}),
        _t("$18.40 so far this month, all on Dining (informational only).")]),
]


def _tokens(text: str) -> int:
    return math.ceil(len(text) / 4)


def _plain(o):
    return getattr(o, "__dict__", str(o))


def _dump(o) -> str:
    return json.dumps(o, ensure_ascii=False, sort_keys=True, default=_plain)


class ScriptedClaude:
    """Stand-in for anthropic.Anthropic(): plays the current turn's steps, bills estimates."""

    def __init__(self):
        self.steps: list = []
        self.n = 0
        self.cache: dict[str, set] = {}      # model -> prefix hashes written at breakpoints
        self.requests: list[dict] = []
        self.beta = SimpleNamespace(messages=SimpleNamespace(create=self._create))

    def _bill(self, kw) -> dict:
        system = kw.get("system", "")
        blocks = [_dump(kw.get("tools", []))]
        breakpoints = []
        if isinstance(system, list):
            blocks += [b["text"] for b in system]
            if any("cache_control" in b for b in system):
                breakpoints.append(len(blocks))
        elif system:
            blocks.append(system)
        for m in kw["messages"]:
            content = m["content"] if isinstance(m["content"], list) else [m["content"]]
            blocks += [m["role"] + _dump(b) for b in content]
        if kw.get("cache_control"):
            breakpoints.append(len(blocks))
        sizes = [_tokens(b) for b in blocks]
        hashes, h = [], hashlib.sha256()
        for b in blocks:
            h.update(b.encode())
            hashes.append(h.copy().hexdigest())
        store = self.cache.setdefault(kw["model"], set())
        read_at = max((i for i in range(1, len(blocks) + 1) if hashes[i - 1] in store), default=0)
        write_to = max((p for p in breakpoints if sum(sizes[:p]) >= MIN_CACHE), default=0)
        for p in breakpoints:
            if sum(sizes[:p]) >= MIN_CACHE:
                store.add(hashes[p - 1])
        read = sum(sizes[:read_at])
        written = sum(sizes[read_at:write_to]) if write_to > read_at else 0
        return {"input_tokens": sum(sizes) - read - written, "cache_read_input_tokens": read,
                "cache_creation_input_tokens": written}

    def _create(self, **kw):
        usage = self._bill(kw)
        if "tools" not in kw:  # the history-summary request
            content = [SimpleNamespace(type="text", text="- User triaged email, drafted a reply to "
                                       "Sam (dinner Saturday), logged $18.40 at Chipotle.")]
            stop = "end_turn"
        else:
            step = self.steps.pop(0)
            if step[0] == "tool":
                self.n += 1
                content = [SimpleNamespace(type="tool_use", id=f"tu_{self.n}", name=step[1], input=step[2])]
                stop = "tool_use"
            else:
                content = [SimpleNamespace(type="text", text=step[1])]
                stop = "end_turn"
        usage["output_tokens"] = _tokens(_dump(content))
        self.requests.append({"model": kw["model"], **usage})
        return SimpleNamespace(stop_reason=stop, content=content, usage=SimpleNamespace(**usage))


def run(make_agent, services) -> dict:
    """Play SAMPLE through an agent; return billed totals and how each turn was answered."""
    fake = ScriptedClaude()
    agent = make_agent(services, fake)
    answered = []
    for conv, text, steps in SAMPLE:
        fake.steps = list(steps)
        before = len(fake.requests)
        out = agent.chat(conv, text)
        answered.append(out.get("answered_by") or ("claude" if len(fake.requests) > before else "local"))
    totals = {"requests": len(fake.requests), "input_tokens": 0, "cache_read_input_tokens": 0,
              "cache_creation_input_tokens": 0, "output_tokens": 0, "cost_usd": 0.0}
    for r in fake.requests:
        for k in ("input_tokens", "cache_read_input_tokens", "cache_creation_input_tokens", "output_tokens"):
            totals[k] += r[k]
        p_in, p_out, p_read, p_write = PRICES[r["model"]]
        totals["cost_usd"] += (r["input_tokens"] * p_in + r["output_tokens"] * p_out
                               + r["cache_read_input_tokens"] * p_read
                               + r["cache_creation_input_tokens"] * p_write) / 1e6
    totals["prompt_tokens"] = (totals["input_tokens"] + totals["cache_read_input_tokens"]
                               + totals["cache_creation_input_tokens"])
    totals["cost_usd"] = round(totals["cost_usd"], 5)
    totals["models"] = sorted({r["model"] for r in fake.requests})
    totals["answered_by"] = {k: answered.count(k) for k in sorted(set(answered))}
    return totals


def _services(tmp: str):
    from app.config import Settings
    from app.services import Services
    settings = Settings(db_path=str(Path(tmp) / "report.db"), timezone="America/New_York")
    try:
        return Services(settings, today=lambda: TODAY, now=lambda: NOW)
    except TypeError:  # checkouts from before reminders had no `now`
        return Services(settings, today=lambda: TODAY)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--app-root", help="directory that contains the app/ package to measure")
    ap.add_argument("--json", action="store_true", help="print JSON only")
    args = ap.parse_args()
    root = Path(args.app_root).resolve() if args.app_root else Path(__file__).resolve().parent.parent
    sys.path.insert(0, str(root))
    from app.agent import ClaudeAgent

    results = {}
    with tempfile.TemporaryDirectory() as tmp:
        if args.app_root:
            results["default"] = run(lambda s, c: ClaudeAgent(s, client=c), _services(tmp))
        else:
            from app.token_saver import SaverConfig
            for name, cfg in (("saver_off", SaverConfig.off()), ("saver_on", SaverConfig())):
                with tempfile.TemporaryDirectory() as sub:
                    results[name] = run(lambda s, c, cfg=cfg: ClaudeAgent(s, client=c, saver=cfg),
                                        _services(sub))
    if args.json:
        print(json.dumps(results, indent=2))
        return
    keys = ["requests", "prompt_tokens", "input_tokens", "cache_read_input_tokens",
            "cache_creation_input_tokens", "output_tokens", "cost_usd", "models", "answered_by"]
    print(f"{len(SAMPLE)} user turns.  " + "  ".join(results))
    for k in keys:
        print(f"  {k:28}" + "  ".join(f"{str(r[k]):>14}" for r in results.values()))


if __name__ == "__main__":
    main()
