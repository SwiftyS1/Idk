import pytest

from app.tools import execute_tool
from app.validation import ValidationError


def test_send_email_is_only_queued_until_confirmed(services):
    d = services.email.draft("sam@example.org", "Dinner", "Saturday at 7 works!")
    text, is_error, action = execute_tool(services, "send_email", {"draft_id": d["id"]})
    assert not is_error and "Nothing has happened yet" in text
    assert action["status"] == "pending" and action["preview"]["body"] == "Saturday at 7 works!"
    assert services.store.query("SELECT * FROM sent_mail") == []          # nothing sent yet

    result = services.actions.confirm(action["id"])
    assert result["status"] == "done" and result["result"]["provider"] == "mock"
    assert len(services.store.query("SELECT * FROM sent_mail")) == 1
    assert services.email.get_draft(d["id"])["status"] == "sent"


def test_confirm_runs_once(services):
    d = services.email.draft("sam@example.org", "Hi", "x")
    action = services.actions.propose("send_email", {"draft_id": d["id"]})
    services.actions.confirm(action["id"])
    with pytest.raises(ValidationError):
        services.actions.confirm(action["id"])
    assert len(services.store.query("SELECT * FROM sent_mail")) == 1


def test_cancel(services):
    t = services.tasks.add("Keep me")
    _, _, action = execute_tool(services, "delete_task", {"task_id": t["id"]})
    services.actions.cancel(action["id"])
    assert services.tasks.get(t["id"])["title"] == "Keep me"
    with pytest.raises(ValidationError):
        services.actions.confirm(action["id"])


def test_delete_task_and_expense_need_confirmation(services):
    t = services.tasks.add("Old task")
    e = services.money.log_expense(10, "Cafe")
    _, _, a1 = execute_tool(services, "delete_task", {"task_id": t["id"]})
    _, _, a2 = execute_tool(services, "delete_expense", {"expense_id": e["id"]})
    assert services.tasks.get(t["id"]) and services.money.get(e["id"])   # still there
    assert {a["id"] for a in services.actions.pending()} == {a1["id"], a2["id"]}
    services.actions.confirm(a1["id"])
    services.actions.confirm(a2["id"])
    with pytest.raises(ValidationError):
        services.tasks.get(t["id"])
    with pytest.raises(ValidationError):
        services.money.get(e["id"])


def test_cannot_queue_actions_for_missing_targets(services):
    text, is_error, action = execute_tool(services, "delete_task", {"task_id": 404})
    assert is_error and action is None and services.actions.pending() == []


def test_tool_input_validation(services):
    for name, args in [("add_task", {}), ("add_task", {"title": "x", "evil": 1}),
                       ("complete_task", {"task_id": "1; DROP TABLE tasks"}),
                       ("log_expense", {"amount": True}), ("set_task_priority", {"task_id": 1, "priority": "max"}),
                       ("no_such_tool", {}), ("add_task", "not an object")]:
        text, is_error, _ = execute_tool(services, name, args)
        assert is_error, (name, args)
        assert text.startswith("Error:")
