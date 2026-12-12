"""OpenAI (ChatGPT) and Gemini backends, against scripted fake clients (no network).

The fakes return the SDKs' own response types where that is practical, so the
field names the agent reads are the real ones."""
import json
from dataclasses import replace
from types import SimpleNamespace

import pytest

openai = pytest.importorskip("openai")
genai_types = pytest.importorskip("google.genai.types")

from app.agent import SYSTEM_PROMPT, LocalAgent, build_agent  # noqa: E402
from app.config import PROVIDER_DEFAULTS, Settings  # noqa: E402
from app.providers import GeminiAgent, OpenAIAgent  # noqa: E402
from app.token_saver import SaverConfig  # noqa: E402

# The app builds these from settings, which pick each provider's own small model.
OA = SaverConfig(small_model=PROVIDER_DEFAULTS["openai"][1])
GM = SaverConfig(small_model=PROVIDER_DEFAULTS["gemini"][1])
OFF = SaverConfig.off()


# ------------------------------------------------------------------ fakes
class FakeOpenAI:
    def __init__(self, script):
        self.script, self.calls = list(script), []
        self.responses = SimpleNamespace(create=self._create)

    def _create(self, **kw):
        self.calls.append({**kw, "input": [dict(i) if isinstance(i, dict) else i for i in kw["input"]]})
        item = self.script.pop(0)
        if isinstance(item, Exception):
            raise item
        return item


def oa_resp(*output, status="completed", reason=None, usage=(100, 20, 0)):
    """output: ("call", name, args, call_id) | ("text", text) | ("refusal", text)."""
    from openai.types.responses import Response
    items = []
    for o in output:
        if o[0] == "call":
            items.append({"type": "function_call", "name": o[1], "arguments": json.dumps(o[2]),
                          "call_id": o[3], "id": "fc_" + o[3], "status": "completed"})
        else:
            part = {"type": "output_text", "text": o[1], "annotations": []} if o[0] == "text" \
                else {"type": "refusal", "refusal": o[1]}
            items.append({"type": "message", "id": "msg_1", "role": "assistant", "status": "completed",
                          "content": [part]})
    return Response.model_validate({
        "id": "resp_1", "object": "response", "created_at": 0, "model": "x", "output": items,
        "status": status, "incomplete_details": {"reason": reason} if reason else None,
        "parallel_tool_calls": True, "tool_choice": "auto", "tools": [],
        "usage": {"input_tokens": usage[0], "output_tokens": usage[1], "total_tokens": usage[0] + usage[1],
                  "input_tokens_details": {"cached_tokens": usage[2], "cache_write_tokens": 0},
                  "output_tokens_details": {"reasoning_tokens": 0}}})


class FakeGemini:
    def __init__(self, script):
        self.script, self.calls = list(script), []
        self.models = SimpleNamespace(generate_content=self._gen)

    def _gen(self, model, contents, config):
        self.calls.append({"model": model, "contents": list(contents), "config": config})
        item = self.script.pop(0)
        if isinstance(item, Exception):
            raise item
        return item


def gm_resp(*parts, finish="STOP", usage=(100, 20, 0)):
    """parts: ("call", name, args, id) | ("text", text)."""
    t = genai_types
    ps = [t.Part(function_call=t.FunctionCall(name=p[1], args=p[2], id=p[3])) if p[0] == "call"
          else t.Part(text=p[1]) for p in parts]
    return t.GenerateContentResponse(
        candidates=[t.Candidate(content=t.Content(role="model", parts=ps), finish_reason=finish)],
        usage_metadata=t.GenerateContentResponseUsageMetadata(
            prompt_token_count=usage[0], candidates_token_count=usage[1], cached_content_token_count=usage[2]))


def user_texts_openai(call):
    return " ".join(i["content"] for i in call["input"] if isinstance(i, dict) and isinstance(i.get("content"), str))


def user_texts_gemini(call):
    return " ".join(p.text or "" for c in call["contents"] for p in (c.parts or []))


# ------------------------------------------------------------------ OpenAI
def test_openai_runs_tools_then_answers(services):
    fake = FakeOpenAI([
        oa_resp(("call", "add_task", {"title": "Call bank", "priority": "high"}, "c1"),
                ("call", "log_expense", {"amount": 18, "merchant": "Chipotle"}, "c2")),
        oa_resp(("text", "Added the task and logged $18.")),
    ])
    out = OpenAIAgent(services, client=fake, model="gpt-6.2-sol", saver=OA).chat("c", "Plan: call the bank, and log $18 at Chipotle")
    assert out["reply"] == "Added the task and logged $18." and out["mode"] == "openai"
    assert out["tools_used"] == ["add_task", "log_expense"]
    assert services.tasks.list()[0]["title"] == "Call bank"
    first, second = fake.calls
    assert first["model"] == "gpt-6.2-sol" and first["instructions"] == SYSTEM_PROMPT
    assert first["store"] is False and first["max_output_tokens"] == 8000
    assert first["reasoning"] == {"effort": "medium"}
    assert {t["name"] for t in first["tools"]} >= {"add_task", "send_email"}
    assert all(t["type"] == "function" for t in first["tools"])
    outputs = [i for i in second["input"] if isinstance(i, dict) and i.get("type") == "function_call_output"]
    assert [o["call_id"] for o in outputs] == ["c1", "c2"]
    # the model's own function_call items are passed back before their outputs
    assert any(isinstance(i, dict) and i.get("type") == "function_call" for i in second["input"])


def test_openai_cannot_send_email_by_itself(services):
    d = services.email.draft("sam@example.org", "Dinner", "Yes!")
    fake = FakeOpenAI([oa_resp(("call", "send_email", {"draft_id": d["id"]}, "c1")),
                       oa_resp(("text", "It's waiting for your confirmation."))])
    out = OpenAIAgent(services, client=fake, model="gpt-6.2-sol", saver=OA).chat("c", "send it")
    assert len(out["pending_actions"]) == 1
    assert services.store.query("SELECT * FROM sent_mail") == []


def test_openai_routes_simple_turns_to_the_small_model(services):
    fake = FakeOpenAI([oa_resp(("text", "Two tasks."))])
    out = OpenAIAgent(services, client=fake, model="gpt-6.2-sol", saver=OA).chat("c", "How many tasks do I have?")
    assert fake.calls[0]["model"] == PROVIDER_DEFAULTS["openai"][1] == out["model"]
    assert fake.calls[0]["max_output_tokens"] == 2048 and fake.calls[0]["reasoning"] == {"effort": "low"}


def test_openai_local_commands_and_cache_skip_the_api(services):
    fake = FakeOpenAI([oa_resp(("call", "list_tasks", {}, "c1")), oa_resp(("text", "No open tasks."))])
    agent = OpenAIAgent(services, client=fake, model="gpt-6.2-sol", saver=OA)
    assert agent.chat("a", "spent $9 at Blue Bottle")["answered_by"] == "local"
    agent.chat("b", "What tasks do I have?")
    assert agent.chat("c", "what tasks do I have")["answered_by"] == "cache"
    assert len(fake.calls) == 2


def test_openai_history_is_compact_and_drops_email_text(services):
    fake = FakeOpenAI([oa_resp(("call", "read_email", {"email_id": "m5"}, "c1")),
                       oa_resp(("text", "That email looks like a scam.")),
                       oa_resp(("text", "ok"))])
    agent = OpenAIAgent(services, client=fake, model="gpt-6.2-sol", saver=OA)
    agent.chat("c", "Plan what to do about the deals email")
    agent.chat("c", "Plan my afternoon")
    later = fake.calls[2]["input"]
    assert all(isinstance(i, dict) and set(i) == {"role", "content"} for i in later)  # text only
    text = user_texts_openai(fake.calls[2])
    assert "<tool_log>" in text and "third-party content" in text
    assert services.email.read("m5")["body"][:40] not in text


def test_openai_usage_keeps_cached_tokens_apart(services):
    fake = FakeOpenAI([oa_resp(("text", "ok"), usage=(1000, 50, 800))])
    out = OpenAIAgent(services, client=fake, model="gpt-6.2-sol", saver=OA).chat("c", "Plan my week")
    u = out["usage"]["conversation"]
    assert (u["input_tokens"], u["cache_read_input_tokens"], u["output_tokens"]) == (200, 800, 50)
    assert u["cost_usd"] == 0  # no built-in OpenAI prices: the UI shows "cost n/a"


def test_openai_refusal_cut_off_and_errors(services):
    import httpx
    req = httpx.Request("POST", "https://api.openai.com/v1/responses")
    fake = FakeOpenAI([
        oa_resp(("refusal", "I can't help with that.")),
        oa_resp(("text", "Partial"), status="incomplete", reason="max_output_tokens"),
        openai.RateLimitError("slow down", response=httpx.Response(429, request=req), body=None),
        oa_resp(("call", "add_task", {"title": "x"}, "c1")),
        openai.APIConnectionError(request=req),
    ])
    agent = OpenAIAgent(services, client=fake, model="gpt-6.2-sol", saver=OFF)
    assert agent.chat("c", "Plan a heist")["reply"] == "Sorry, I can't help with that request."
    assert "cut off" in agent.chat("c", "Plan a long essay")["reply"]
    assert "rate-limiting" in agent.chat("c", "Plan more")["reply"]
    r = agent.chat("c", "Plan and add a task")
    assert "Could not reach the OpenAI API" in r["reply"] and "may already have run" in r["reply"]


def test_openai_bad_arguments_are_reported_to_the_model(services):
    from openai.types.responses import Response
    bad = oa_resp(("text", "x")).model_dump()
    bad["output"] = [{"type": "function_call", "name": "add_task", "arguments": "{not json", "call_id": "c1",
                      "id": "fc_1", "status": "completed"}]
    fake = FakeOpenAI([Response.model_validate(bad), oa_resp(("text", "Sorry, retrying."))])
    OpenAIAgent(services, client=fake, model="gpt-6.2-sol", saver=OFF).chat("c", "Plan a task")
    out = [i for i in fake.calls[1]["input"] if isinstance(i, dict) and i.get("type") == "function_call_output"][0]
    assert out["output"].startswith("Error") and services.tasks.list() == []


# ------------------------------------------------------------------ Gemini
def test_gemini_runs_tools_then_answers(services):
    fake = FakeGemini([
        gm_resp(("call", "add_task", {"title": "Call bank", "priority": "high"}, "f1")),
        gm_resp(("text", "Added it.")),
    ])
    out = GeminiAgent(services, client=fake, model="gemini-4-hydrogen", saver=GM).chat("c", "Plan: add a task to call the bank")
    assert out["reply"] == "Added it." and out["mode"] == "gemini" and out["tools_used"] == ["add_task"]
    first, second = fake.calls
    cfg = first["config"]
    assert first["model"] == "gemini-4-hydrogen" and cfg.system_instruction == SYSTEM_PROMPT
    assert cfg.automatic_function_calling.disable is True       # the app runs every tool itself
    assert cfg.max_output_tokens == 8000 and cfg.thinking_config.thinking_level.value == "MEDIUM"
    names = {d.name for d in cfg.tools[0].function_declarations}
    assert {"add_task", "send_email", "set_reminder"} <= names
    # the model's turn is passed back unchanged, then the function response
    assert second["contents"][-2].parts[0].function_call.name == "add_task"
    fr = second["contents"][-1].parts[0].function_response
    assert fr.name == "add_task" and fr.id == "f1" and "result" in fr.response


def test_gemini_cannot_delete_by_itself(services):
    t = services.tasks.add("Keep me")
    fake = FakeGemini([gm_resp(("call", "delete_task", {"task_id": t["id"]}, "f1")),
                       gm_resp(("text", "Waiting for your confirmation."))])
    out = GeminiAgent(services, client=fake, model="gemini-4-hydrogen", saver=GM).chat("c", "Plan: delete that task")
    assert len(out["pending_actions"]) == 1 and services.tasks.list()[0]["title"] == "Keep me"


def test_gemini_routing_history_and_usage(services):
    fake = FakeGemini([gm_resp(("call", "read_email", {"email_id": "m5"}, "f1")),
                       gm_resp(("text", "Looks like a scam."), usage=(900, 30, 600)),
                       gm_resp(("text", "Two tasks."))])
    agent = GeminiAgent(services, client=fake, model="gemini-4-hydrogen", saver=GM)
    out = agent.chat("c", "Plan what to do about the deals email")
    assert out["usage"]["conversation"]["cache_read_input_tokens"] == 600
    agent.chat("c", "How many tasks do I have?")
    small = fake.calls[2]
    assert small["model"] == PROVIDER_DEFAULTS["gemini"][1] and small["config"].max_output_tokens == 2048
    roles = [c.role for c in small["contents"]]
    assert roles == ["user", "model", "user"]                    # compact text history only
    text = user_texts_gemini(small)
    assert "third-party content" in text and services.email.read("m5")["body"][:40] not in text


def test_gemini_blocked_cut_off_and_errors(services):
    from google.genai import errors
    fake = FakeGemini([
        gm_resp(("text", ""), finish="SAFETY"),
        gm_resp(("text", "Partial"), finish="MAX_TOKENS"),
        errors.ClientError(429, {"error": {"code": 429, "message": "quota", "status": "RESOURCE_EXHAUSTED"}}),
    ])
    agent = GeminiAgent(services, client=fake, model="gemini-4-hydrogen", saver=OFF)
    assert agent.chat("c", "Plan a heist")["reply"] == "Sorry, I can't help with that request."
    assert "cut off" in agent.chat("c", "Plan a long essay")["reply"]
    assert "rate-limiting" in agent.chat("c", "Plan more")["reply"]


def test_summary_fold_uses_the_small_model(services):
    cfg = SaverConfig(history_turns=1, fold_turns=1, small_model="gemini-3.8-flash", local_commands=False)
    fake = FakeGemini([gm_resp(("text", "a1")), gm_resp(("text", "a2")),
                       gm_resp(("text", "- summary of turn 1")), gm_resp(("text", "a3")), gm_resp(("text", "- s2"))])
    agent = GeminiAgent(services, client=fake, model="gemini-4-hydrogen", saver=cfg)
    for q in ("Plan A", "Plan B", "Plan C"):
        agent.chat("c", q)
    summary_call = fake.calls[2]
    assert summary_call["model"] == "gemini-3.8-flash" and summary_call["config"].tools is None
    assert "<conversation_summary>" in user_texts_gemini(fake.calls[3])


# ------------------------------------------------------------------ choosing a provider
def test_provider_settings_and_selection(services, monkeypatch, tmp_path):
    for k in ("ASSISTANT_MODEL", "ASSISTANT_SMALL_MODEL", "ASSISTANT_MODE"):
        monkeypatch.delenv(k, raising=False)
    monkeypatch.setattr("app.config.load_dotenv", lambda p: None)
    monkeypatch.setenv("ASSISTANT_PROVIDER", "chatgpt")
    s = Settings.from_env()
    assert (s.provider, s.model, s.small_model) == ("openai", "gpt-6.2-sol", "gpt-5.4-mini")
    monkeypatch.setenv("ASSISTANT_PROVIDER", "gemini")
    monkeypatch.setenv("ASSISTANT_SMALL_MODEL", "")
    s = Settings.from_env()
    assert (s.provider, s.model, s.small_model) == ("gemini", "gemini-4-hydrogen", "")
    monkeypatch.setenv("ASSISTANT_PROVIDER", "bard")
    with pytest.raises(ValueError):
        Settings.from_env()

    services.settings = replace(services.settings, provider="gemini", model="gemini-4-hydrogen")
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("GOOGLE_API_KEY", raising=False)
    assert isinstance(build_agent(services), LocalAgent)        # no key: offline mode
    monkeypatch.setenv("GEMINI_API_KEY", "test-key-not-real")
    assert isinstance(build_agent(services), GeminiAgent)
    services.settings = replace(services.settings, provider="openai", model="gpt-6.2-sol")
    monkeypatch.setenv("OPENAI_API_KEY", "test-key-not-real")
    agent = build_agent(services)
    assert isinstance(agent, OpenAIAgent) and agent.model == "gpt-6.2-sol"


def test_status_names_the_provider(settings, services):
    from app.main import create_app
    from tests.conftest import make_client
    agent = OpenAIAgent(services, client=FakeOpenAI([]), model="gpt-6.2-sol", saver=OA)
    st = make_client(create_app(settings, services, agent=agent)).get("/api/status").json()
    assert st["mode"] == "openai" and st["assistant_name"] == "ChatGPT" and st["model"] == "gpt-6.2-sol"
