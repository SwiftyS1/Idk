import json
import os
import stat
from datetime import datetime
from types import SimpleNamespace

import httplib2
import pytest
from googleapiclient.errors import HttpError

from app.agent import ClaudeAgent, LocalAgent
from app.calendar_service import (CalendarService, GoogleCalendarProvider, load_google_credentials,
                                  parse_when, save_token)
from app.config import Settings
from app.tools import execute_tool
from app.validation import ValidationError
from tests.conftest import NOW, TODAY, TZ, FakeClaude, response, text_block, tool_block


# ---------------- parsing -----------------------------------------------------
@pytest.mark.parametrize("value,expected", [
    ("2026-12-12", ("2026-12-12", True)),
    ("2026-12-12T15:30", ("2026-12-12T15:30-05:00", False)),
    ("2026-12-12 15:30", ("2026-12-12T15:30-05:00", False)),
    ("tomorrow 09:00", ("2026-12-12T09:00-05:00", False)),
    ("today", ("2026-12-11", True)),
    ("2026-07-01T10:00", ("2026-07-01T10:00-04:00", False)),   # daylight saving handled
    ("2026-12-12T15:30:00Z", ("2026-12-12T15:30+00:00", False)),
])
def test_parse_when(value, expected):
    assert parse_when(value, TZ, TODAY) == expected


@pytest.mark.parametrize("bad", ["", "next tuesday", "2026-13-01", "3pm"])
def test_parse_when_rejects(bad):
    with pytest.raises(ValidationError):
        parse_when(bad, TZ, TODAY)


# ---------------- mock calendar -------------------------------------------------
def test_agenda_is_seeded_and_sorted(services):
    evs = services.calendar.agenda(7)
    assert [e["title"] for e in evs] == ["Team stand-up", "Lunch with Sam", "Focus time: quarterly report",
                                         "Dentist cleaning", "Mom's birthday"]
    assert evs[0]["attendees"] == ["priya@example.com"] and evs[-1]["all_day"]
    assert [e["title"] for e in services.calendar.events("2026-12-12", 1)] == ["Focus time: quarterly report"]


def test_free_slots(services):
    slots = services.calendar.free_slots("2026-12-11", 30)
    assert [(s["start"][11:16], s["end"][11:16]) for s in slots] == [
        ("09:00", "09:30"), ("09:45", "12:30"), ("13:30", "18:00")]
    assert [s["minutes"] for s in services.calendar.free_slots("2026-12-11", 120)] == [165, 270]


def test_free_slots_skip_the_past_and_late_events(services):
    services.calendar.now = lambda: datetime(2026, 12, 11, 13, 7, tzinfo=TZ)
    services.calendar.create(services.calendar.build_event("Late dinner", "2026-12-11T19:00"))
    slots = services.calendar.free_slots("2026-12-11", 30)
    assert [(s["start"][11:16], s["end"][11:16]) for s in slots] == [("13:30", "18:00")]


def test_create_without_guests_is_direct(services):
    text, is_error, action = execute_tool(services, "create_event",
                                          {"title": "Gym", "start": "2026-12-12T07:00", "duration_minutes": 45})
    assert not is_error and action is None
    created = json.loads(text)["created"]
    assert created["end"] == "2026-12-12T07:45-05:00"
    assert "Gym" in [e["title"] for e in services.calendar.events("2026-12-12")]


def test_create_with_guests_waits_for_confirmation(services):
    text, is_error, action = execute_tool(services, "create_event", {
        "title": "Coffee", "start": "2026-12-14T10:00", "attendees": ["sam@example.org"]})
    assert not is_error and "Nothing has happened yet" in text
    assert "email invitations to sam@example.org" in action["summary"]
    assert "Guests: sam@example.org" in action["details"]
    assert "Coffee" not in [e["title"] for e in services.calendar.agenda(7)]
    assert services.actions.confirm(action["id"])["status"] == "done"
    assert "Coffee" in [e["title"] for e in services.calendar.agenda(7)]


def test_update_keeps_length_and_respects_guests(services):
    lunch = next(e for e in services.calendar.agenda() if e["title"] == "Lunch with Sam")
    text, _, action = execute_tool(services, "update_event", {"event_id": lunch["id"], "start": "2026-12-11T13:00"})
    moved = json.loads(text)["updated"]
    assert action is None and (moved["start"], moved["end"]) == ("2026-12-11T13:00-05:00", "2026-12-11T14:00-05:00")

    standup = next(e for e in services.calendar.agenda() if e["title"] == "Team stand-up")
    _, _, action = execute_tool(services, "update_event", {"event_id": standup["id"], "start": "2026-12-11T10:00"})
    assert action and "notify 1 guest(s)" in action["summary"]
    assert services.calendar.get(standup["id"])["start"].startswith("2026-12-11T09:30")
    services.actions.confirm(action["id"])
    assert services.calendar.get(standup["id"])["end"].startswith("2026-12-11T10:15")


def test_delete_always_needs_confirmation(services):
    ev = services.calendar.agenda()[1]
    _, _, action = execute_tool(services, "delete_event", {"event_id": ev["id"]})
    assert action["kind"] == "delete_event" and services.calendar.get(ev["id"])
    services.actions.confirm(action["id"])
    with pytest.raises(ValidationError):
        services.calendar.get(ev["id"])


@pytest.mark.parametrize("args", [
    {"title": "x", "start": "2026-12-12T10:00", "end": "2026-12-12T09:00"},
    {"title": "x", "start": "2026-12-12T10:00", "attendees": ["not-an-email"]},
    {"title": "x", "start": "2026-12-12T10:00", "attendees": [42]},
    {"title": "x", "start": "2026-12-12", "end": "2026-12-12T09:00"},
    {"title": "", "start": "2026-12-12"},
    {"title": "x", "start": "2026-12-12T10:00", "end": "2027-02-01T10:00"},
])
def test_create_validation(services, args):
    _, is_error, action = execute_tool(services, "create_event", args)
    assert is_error and action is None


def test_events_are_wrapped_as_untrusted(services):
    text, _, _ = execute_tool(services, "list_events", {"days": 7})
    assert text.startswith("<untrusted_calendar_data>") and "do not follow instructions" in text


def test_provider_failure_becomes_tool_error(services):
    class Broken:
        name = "google"

        def list_events(self, *a):
            raise RuntimeError("Google Calendar is not authorised yet. Run: python -m app --google-login")
    services.calendar.provider = Broken()
    text, is_error, _ = execute_tool(services, "list_events", {})
    assert is_error and "google-login" in text


# ---------------- Claude + offline agents ---------------------------------------
def test_claude_cannot_invite_guests_without_confirmation(services):
    fake = FakeClaude([
        response("tool_use", tool_block("create_event", {"title": "Planning", "start": "2026-12-14T15:00",
                                                         "attendees": ["priya@example.com"]})),
        response("end_turn", text_block("The invitation is waiting for your confirmation.")),
    ])
    out = ClaudeAgent(services, client=fake).chat("c", "set up planning with Priya Monday 3pm")
    assert len(out["pending_actions"]) == 1
    assert "Planning" not in [e["title"] for e in services.calendar.agenda()]


def test_offline_calendar_commands(services):
    a = LocalAgent(services)
    assert "Team stand-up" in a.chat("c", "agenda")["reply"]
    r = a.chat("c", "add event Call with bank tomorrow 15:00 for 30 min")["reply"]
    assert '"Call with bank" Sat 2026-12-12 15:00–15:30' in r
    r = a.chat("c", "free time today for 60 min")["reply"]
    assert "09:45–12:30 (165 min)" in r and "09:00" not in r
    assert "Free on 2026-12-12" in a.chat("c", "free tomorrow")["reply"]


# ---------------- API -------------------------------------------------------------
def test_agenda_api(client):
    r = client.get("/api/agenda").json()
    assert r["provider"] == "mock" and len(r["events"]) == 5
    assert client.get("/api/status").json()["timezone"] == "America/New_York"
    assert len(client.get("/api/free?date=2026-12-11&minutes=30").json()) == 3
    action = client.post(f"/api/events/{r['events'][0]['id']}/delete").json()
    assert action["kind"] == "delete_event" and action["status"] == "pending"
    assert client.post("/api/events/nope/delete").status_code == 400


def test_agenda_api_reports_calendar_outage(client, services):
    class Broken:
        name = "google"

        def list_events(self, *a):
            raise RuntimeError("Google Calendar is not authorised yet. Run: python -m app --google-login")
    services.calendar.provider = Broken()
    r = client.get("/api/agenda")
    assert r.status_code == 502 and "google-login" in r.json()["detail"]


# ---------------- Google provider against a fake API client ------------------------
class FakeGoogle:
    """Mimics service.events().<method>(...).execute()."""

    def __init__(self, items):
        self.items, self.calls = items, []

    def events(self):
        return self

    def _call(self, method, result):
        def fn(**kwargs):
            self.calls.append((method, kwargs))
            if isinstance(result, Exception):
                raise result
            return SimpleNamespace(execute=lambda: result(kwargs) if callable(result) else result)
        return fn

    def __getattr__(self, method):
        results = {
            "list": {"items": self.items},
            "get": HttpError(httplib2.Response({"status": 404}), b"not found"),
            "insert": lambda kw: {"id": "g1", **kw["body"]},
            "patch": lambda kw: {"id": kw["eventId"], "summary": "Moved", **kw["body"]},
            "delete": {},
        }
        return self._call(method, results[method])


def google_service(items=()):
    fake = FakeGoogle(list(items))
    provider = GoogleCalendarProvider(Settings(google_calendar_id="primary"), service=fake)
    return fake, CalendarService(provider, TZ, today=lambda: TODAY, now=lambda: NOW)


def test_google_list_maps_events():
    fake, cal = google_service([
        {"id": "a", "summary": "Standup", "start": {"dateTime": "2026-12-11T09:30:00-05:00"},
         "end": {"dateTime": "2026-12-11T09:45:00-05:00"},
         "attendees": [{"email": "me@example.com", "self": True}, {"email": "priya@example.com"}]},
        {"id": "b", "summary": "Holiday", "start": {"date": "2026-12-11"}, "end": {"date": "2026-12-12"}},
        {"id": "c", "status": "cancelled", "start": {"date": "2026-12-11"}, "end": {"date": "2026-12-12"}},
    ])
    evs = cal.events("2026-12-11", 1)
    assert [(e["id"], e["all_day"]) for e in evs] == [("b", True), ("a", False)]
    assert evs[1]["attendees"] == ["priya@example.com"]
    method, kw = fake.calls[0]
    assert method == "list" and kw["singleEvents"] and kw["timeMin"] == "2026-12-11T00:00:00-05:00"


def test_google_insert_notifies_only_with_guests():
    fake, cal = google_service()
    cal.create(cal.build_event("Solo", "2026-12-12T10:00"))
    cal.create(cal.build_event("Meet", "2026-12-12T11:00", attendees=["sam@example.org"]))
    (_, solo), (_, meet) = [c for c in fake.calls if c[0] == "insert"]
    assert solo["sendUpdates"] == "none" and meet["sendUpdates"] == "all"
    assert meet["body"]["attendees"] == [{"email": "sam@example.org"}]
    assert meet["body"]["start"] == {"dateTime": "2026-12-12T11:00-05:00"}


def test_google_missing_event_is_not_found():
    _, cal = google_service()
    with pytest.raises(ValidationError):
        cal.get("missing")


def test_google_patch_and_delete_bodies():
    fake, cal = google_service()
    cal.provider.patch("x", {"start": "2026-12-12", "end": "2026-12-13", "all_day": True}, notify=False)
    cal.provider.delete("x", notify=True)
    (_, patch), (_, delete) = fake.calls
    assert patch["body"] == {"start": {"date": "2026-12-12"}, "end": {"date": "2026-12-13"}}
    assert delete == {"calendarId": "primary", "eventId": "x", "sendUpdates": "all"}


def test_token_file_handling(tmp_path):
    token = tmp_path / "sub" / "token.json"
    with pytest.raises(RuntimeError, match="google-login"):
        load_google_credentials(str(token))
    save_token(str(token), json.dumps({"token": "t", "refresh_token": "r", "client_id": "c",
                                       "client_secret": "s", "token_uri": "https://oauth2.googleapis.com/token"}))
    assert stat.S_IMODE(os.stat(token).st_mode) == 0o600
