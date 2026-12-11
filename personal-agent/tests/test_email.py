from email.message import EmailMessage

import pytest

from app.config import Settings
from app.email_service import ImapSmtpProvider, inbox_digest, quick_summary
from app.validation import ValidationError


def test_mock_inbox_and_flags(services):
    inbox = services.email.inbox()
    assert len(inbox) == 6
    by_id = {m["id"]: m for m in inbox}
    assert "urgent" in by_id["m4"]["flags"]
    assert "needs reply" in by_id["m1"]["flags"]
    assert "money" in by_id["m2"]["flags"]


def test_digest_groups_messages(services):
    text = inbox_digest(services.email.provider.list_messages())
    assert text.startswith("6 message(s), 6 unread.")
    assert text.index("Urgent:") < text.index("IT Desk")


def test_reading_marks_read(services):
    services.email.read("m3")
    assert next(m for m in services.email.inbox() if m["id"] == "m3")["is_read"]
    with pytest.raises(ValidationError):
        services.email.read("nope")


def test_draft_reply_addresses_sender_and_does_not_send(services):
    d = services.email.draft_reply("m1", "Thursday 3pm works. I'll review section 3.")
    assert d["to_addr"] == "priya@example.com" and d["subject"] == "Re: Quarterly report draft"
    assert d["status"] == "draft"
    assert services.store.query("SELECT * FROM sent_mail") == []


@pytest.mark.parametrize("to,subject", [
    ("not-an-address", "Hi"), ("a@b.com\nBcc: evil@x.com", "Hi"), ("a@b.com", "Hi\r\nBcc: evil@x.com"),
])
def test_draft_rejects_header_injection(services, to, subject):
    with pytest.raises(ValidationError):
        services.email.draft(to, subject, "body")


# ---- IMAP/SMTP provider, exercised against fake servers -------------------
def _raw(subject, body):
    m = EmailMessage()
    m["From"] = "Ana <ana@example.com>"
    m["To"] = "me@example.com"
    m["Subject"] = subject
    m["Date"] = "Thu, 10 Dec 2026 09:00:00 +0000"
    m["Message-ID"] = "<abc@example.com>"
    m.set_content(body)
    return m.as_bytes()


class FakeIMAP:
    instances = []

    def __init__(self, host, port, ssl_context=None):
        self.selected = None
        FakeIMAP.instances.append(self)

    def login(self, user, pw):
        self.user = user

    def select(self, box, readonly=False):
        self.selected = (box, readonly)

    def uid(self, cmd, *args):
        if cmd == "SEARCH":
            return "OK", [b"101 102"]
        uid = args[0]
        assert "PEEK" in args[1]  # must not mark messages as read
        return "OK", [(b"1 (UID " + uid + b" FLAGS (\\Seen))", _raw(f"Hello {uid.decode()}", "Body text."))]

    def logout(self):
        pass


class FakeSMTP:
    sent = []

    def __init__(self, host, port, context=None):
        pass

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def login(self, u, p):
        pass

    def send_message(self, msg):
        FakeSMTP.sent.append(msg)


def test_imap_provider_reads_read_only():
    s = Settings(email_address="me@example.com", email_app_password="app-pw")
    p = ImapSmtpProvider(s, imap_factory=FakeIMAP, smtp_factory=FakeSMTP)
    msgs = p.list_messages(limit=5)
    assert [m["id"] for m in msgs] == ["102", "101"]
    assert msgs[0]["subject"] == "Hello 102" and msgs[0]["body"].strip() == "Body text."
    assert msgs[0]["is_read"] == 1
    assert FakeIMAP.instances[-1].selected == ("INBOX", True)
    assert quick_summary(msgs[0])["gist"] == "Body text."
    assert p.get_message("abc") is None  # non-numeric ids never reach the server


def test_smtp_send_sets_reply_headers():
    s = Settings(email_address="me@example.com", email_app_password="app-pw")
    p = ImapSmtpProvider(s, imap_factory=FakeIMAP, smtp_factory=FakeSMTP)
    p.send("ana@example.com", "Re: Hi", "Thanks!", in_reply_to="<abc@example.com>")
    msg = FakeSMTP.sent[-1]
    assert msg["To"] == "ana@example.com" and msg["In-Reply-To"] == "<abc@example.com>"


def test_imap_provider_requires_credentials():
    with pytest.raises(RuntimeError):
        ImapSmtpProvider(Settings())


def test_gist_skips_short_greeting(services):
    m1 = next(m for m in services.email.inbox() if m["id"] == "m1")
    assert m1["gist"].startswith("Hi! Could you review the quarterly report draft")
