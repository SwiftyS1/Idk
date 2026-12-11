import io
import re
from pathlib import Path

from app.agent import LocalAgent
from app.config import Settings
from app.main import create_app
from tests.conftest import make_client


def test_status_and_ui(client):
    st = client.get("/api/status").json()
    assert st["mode"] == "offline" and st["email_provider"] == "mock" and st["today"] == "2026-12-11"
    page = client.get("/")
    assert page.status_code == 200 and "Personal Assistant" in page.text
    assert "script-src 'self'" in page.headers["content-security-policy"]
    assert client.get("/static/app.js").status_code == 200


def test_chat_creates_task_and_panels_update(client):
    r = client.post("/api/chat", json={"message": "add task Renew passport today"}).json()
    assert "Renew passport" in r["reply"]
    today = client.get("/api/tasks/today").json()
    assert [t["title"] for t in today] == ["Renew passport"]


def test_task_endpoints(client):
    t = client.post("/api/tasks", json={"title": "Water plants", "priority": "low"}).json()
    assert client.post(f"/api/tasks/{t['id']}/complete").json()["status"] == "done"
    assert client.post("/api/tasks", json={"title": "x", "priority": "nope"}).status_code == 400
    assert client.post("/api/tasks", json={"title": ""}).status_code == 422


def test_inbox_and_drafts(client):
    inbox = client.get("/api/inbox").json()
    assert inbox["provider"] == "mock" and len(inbox["messages"]) == 6
    assert client.get("/api/drafts").json() == []


def test_spending_flow_and_csv(client):
    client.post("/api/budgets", json={"category": "Dining", "monthly_limit": 20})
    client.post("/api/expenses", json={"amount": 25, "merchant": "Sushi restaurant"})
    s = client.get("/api/spending").json()
    assert s["total"] == "$25.00" and s["alerts"][0]["level"] == "over"
    csv = b"date,amount,merchant\n2026-12-02,10,Trader Joe's\n"
    r = client.post("/api/expenses/import", files={"file": ("x.csv", io.BytesIO(csv), "text/csv")}).json()
    assert r["imported"] == 1
    assert client.get("/api/spending").json()["total_cents"] == 3500
    assert client.post("/api/expenses", json={"amount": -3}).status_code == 422


def test_send_via_api_requires_confirm(client, services):
    d = services.email.draft("sam@example.org", "Hi", "Hello")
    action = client.post(f"/api/drafts/{d['id']}/send").json()
    assert action["status"] == "pending"
    assert client.get("/api/actions").json()[0]["id"] == action["id"]
    assert services.store.query("SELECT * FROM sent_mail") == []
    assert client.post(f"/api/actions/{action['id']}/confirm").json()["status"] == "done"
    assert client.get("/api/actions").json() == []
    assert client.post(f"/api/actions/{action['id']}/confirm").status_code == 400


# ---------------- security -----------------------------------------------------
def test_mutations_need_client_header(client):
    r = client.post("/api/tasks", json={"title": "x"}, headers={"X-Assistant-Client": ""})
    assert r.status_code == 403


def test_unknown_host_rejected(settings, services):
    c = make_client(create_app(settings, services, agent=LocalAgent(services)))
    assert c.get("/api/status", headers={"Host": "evil.example"}).status_code == 400


def test_access_token(tmp_path):
    s = Settings(db_path=str(tmp_path / "t.db"), access_token="s3cret",
                 allowed_hosts=("testserver",))
    c = make_client(create_app(s))
    assert c.get("/api/status").status_code == 401
    assert c.get("/api/status", headers={"Authorization": "Bearer wrong"}).status_code == 401
    assert c.get("/api/status", headers={"Authorization": "Bearer s3cret"}).status_code == 200


def test_no_secrets_in_source():
    root = Path(__file__).resolve().parent.parent
    pattern = re.compile(r"sk-ant-[A-Za-z0-9_\-]{10,}|EMAIL_APP_PASSWORD[ \t]*=[ \t]*\S+|ANTHROPIC_API_KEY[ \t]*=[ \t]*\S+")
    for path in list((root / "app").rglob("*")) + [root / ".env.example"]:
        if path.is_file() and path.suffix in (".py", ".js", ".html", ".css", ".example", ""):
            assert not pattern.search(path.read_text(encoding="utf-8")), path
    assert ".env" in (root / ".gitignore").read_text().split()
