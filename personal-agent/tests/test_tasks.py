import pytest

from app.validation import ValidationError


def test_add_list_complete(services):
    t = services.tasks.add("Pay rent", "tomorrow", "high")
    assert t["due_date"] == "2026-12-12" and t["priority"] == "high" and t["status"] == "open"
    assert [x["id"] for x in services.tasks.list()] == [t["id"]]
    done = services.tasks.complete(t["id"])
    assert done["status"] == "done" and done["completed_at"]
    assert services.tasks.list() == []
    assert len(services.tasks.list(status="done")) == 1


def test_validation(services):
    with pytest.raises(ValidationError):
        services.tasks.add("   ")
    with pytest.raises(ValidationError):
        services.tasks.add("x", priority="extreme")
    with pytest.raises(ValidationError):
        services.tasks.add("x", due_date="next blursday")
    with pytest.raises(ValidationError):
        services.tasks.complete(999)


def test_prioritize_orders_overdue_and_today_first(services):
    later = services.tasks.add("Someday high", "2027-01-30", "high")
    low_overdue = services.tasks.add("Overdue low", "2026-12-01", "low")
    today = services.tasks.add("Today medium", "today", "medium")
    none = services.tasks.add("No date medium")
    ranked = services.tasks.prioritized()
    assert [t["id"] for t in ranked] == [low_overdue["id"], today["id"], later["id"], none["id"]]
    assert "overdue by 10 day(s)" in ranked[0]["reason"]


def test_today_view(services):
    services.tasks.add("Far away", "2027-03-01", "medium")
    a = services.tasks.add("Due today", "today")
    b = services.tasks.add("Important", None, "high")
    assert {t["id"] for t in services.tasks.today_view()} == {a["id"], b["id"]}
