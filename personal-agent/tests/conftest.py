from datetime import date, datetime
from zoneinfo import ZoneInfo
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app.agent import LocalAgent
from app.config import Settings
from app.main import create_app
from app.services import Services

TODAY = date(2026, 12, 11)  # a Friday
TZ = ZoneInfo("America/New_York")
NOW = datetime(2026, 12, 11, 8, 0, tzinfo=TZ)


@pytest.fixture
def settings(tmp_path):
    return Settings(db_path=str(tmp_path / "test.db"), timezone="America/New_York",
                    allowed_hosts=("127.0.0.1", "localhost", "testserver"))


@pytest.fixture
def services(settings):
    return Services(settings, today=lambda: TODAY, now=lambda: NOW)


def make_client(app):
    c = TestClient(app)
    c.headers.update({"X-Assistant-Client": "1"})
    return c


@pytest.fixture
def client(settings, services):
    return make_client(create_app(settings, services, agent=LocalAgent(services)))


# ---- a scripted stand-in for anthropic.Anthropic() -------------------------
def text_block(text):
    return SimpleNamespace(type="text", text=text)


def tool_block(name, input, id="tu_1"):
    return SimpleNamespace(type="tool_use", id=id, name=name, input=input)


def response(stop_reason, *blocks):
    return SimpleNamespace(stop_reason=stop_reason, content=list(blocks))


class FakeClaude:
    """Returns scripted responses and records every request."""

    def __init__(self, script):
        self.script = list(script)
        self.calls = []
        self.beta = SimpleNamespace(messages=SimpleNamespace(create=self._create))

    def _create(self, **kwargs):
        # snapshot messages: the agent keeps appending to the same list
        self.calls.append({**kwargs, "messages": list(kwargs["messages"])})
        item = self.script.pop(0)
        if isinstance(item, Exception):
            raise item
        return item
