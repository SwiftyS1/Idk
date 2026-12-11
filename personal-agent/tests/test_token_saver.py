"""The token saver: each lever on its own, then the before/after measurement."""
import anthropic
import httpx

from app.agent import SYSTEM_PROMPT, ClaudeAgent
from app.skills.web import WEB_SEARCH_TOOL
from app.token_saver import (ResponseCache, SaverConfig, UsageMeter, cost_usd, estimate_tokens,
                             is_simple, local_summary)
from tests.conftest import FakeClaude, response, text_block, tool_block

ON = SaverConfig()
OFF = SaverConfig.off()


def blocks_of(call, kind):
    return [b for m in call["messages"] if isinstance(m["content"], list)
            for b in m["content"] if (b.get("type") if isinstance(b, dict) else b.type) == kind]


# ---------------------------------------------------------------- 1. local commands
def test_exact_commands_never_reach_claude(services):
    fake = FakeClaude([])
    agent = ClaudeAgent(services, client=fake, saver=ON)
    out = agent.chat("c", "spent $12.50 at Chipotle")
    assert out["answered_by"] == "local" and out["tools_used"] == ["log_expense"]
    assert agent.chat("c", "time")["answered_by"] == "local"
    assert agent.chat("c", "add task: renew passport")["answered_by"] == "local"
    assert fake.calls == [] and out["usage"]["total"]["answered_locally"] == 1


def test_loose_phrasing_still_goes_to_claude(services):
    # "spent 12 on lunch" (no $) is ambiguous enough that Claude should handle it.
    fake = FakeClaude([response("end_turn", text_block("Logged."))])
    out = ClaudeAgent(services, client=fake, saver=ON).chat("c", "I spent 12 on lunch with Sam")
    assert out["answered_by"] == "claude" and len(fake.calls) == 1


def test_local_turns_are_remembered_for_claude(services):
    fake = FakeClaude([response("end_turn", text_block("ok"))])
    agent = ClaudeAgent(services, client=fake, saver=ON)
    agent.chat("c", "add task: renew passport")
    agent.chat("c", "When should I do the passport task?")
    texts = [b["text"] for b in blocks_of(fake.calls[0], "text")]
    assert any("Added task" in t for t in texts) and any("add_task(…)" in t for t in texts)


# ---------------------------------------------------------------- 2. response cache
def test_same_question_same_data_is_answered_from_cache(services):
    fake = FakeClaude([response("tool_use", tool_block("list_tasks", {})),
                       response("end_turn", text_block("No open tasks."))])
    agent = ClaudeAgent(services, client=fake, saver=ON)
    assert agent.chat("a", "What tasks do I have?")["answered_by"] == "claude"
    out = agent.chat("b", "what tasks do I have")       # case and punctuation ignored
    assert out["answered_by"] == "cache" and out["reply"] == "No open tasks."
    assert len(fake.calls) == 2


def test_cache_misses_after_the_data_changes(services):
    fake = FakeClaude([response("end_turn", text_block("No open tasks.")),
                       response("end_turn", text_block("One task: Pay rent."))])
    agent = ClaudeAgent(services, client=fake, saver=ON)
    agent.chat("a", "What tasks do I have?")
    services.tasks.add("Pay rent")
    assert agent.chat("b", "What tasks do I have?")["reply"] == "One task: Pay rent."


def test_turns_that_change_things_are_never_cached(services):
    script = [response("tool_use", tool_block("read_email", {"email_id": "m2"})),
              response("end_turn", text_block("The power bill is $84."))]
    fake = FakeClaude(script + script)
    agent = ClaudeAgent(services, client=fake, saver=ON)
    agent.chat("a", "What does the power bill email say?")   # reading marks it read: a write
    agent.chat("b", "What does the power bill email say?")
    assert len(fake.calls) == 4


def test_cache_expires():
    clock = [0.0]
    c = ResponseCache(ttl=60, clock=lambda: clock[0])
    c.put("k", {"reply": "x"})
    assert c.get("k") == {"reply": "x"}
    clock[0] = 61
    assert c.get("k") is None


# ---------------------------------------------------------------- 3. routing + 6. limits
def test_simple_turns_go_to_the_small_model(services):
    fake = FakeClaude([response("end_turn", text_block("Two tasks."))])
    out = ClaudeAgent(services, client=fake, saver=ON).chat("c", "How many tasks do I have?")
    call = fake.calls[0]
    assert call["model"] == "claude-haiku-5-5" and out["model"] == "claude-haiku-5-5"
    assert call["max_tokens"] == 2048 and call["output_config"] == {"effort": "low"}
    assert "fallbacks" not in call and "betas" not in call
    assert WEB_SEARCH_TOOL not in call["tools"]


def test_writing_and_research_go_to_the_main_model(services):
    fake = FakeClaude([response("end_turn", text_block("Draft: ..."))])
    ClaudeAgent(services, client=fake, saver=ON).chat("c", "Draft a reply to Sam about dinner")
    call = fake.calls[0]
    assert call["model"] == "claude-opus-5-5" and call["max_tokens"] == 8000
    assert call["fallbacks"] == "default" and WEB_SEARCH_TOOL in call["tools"]


def test_is_simple():
    assert is_simple("what's on my calendar tomorrow?")
    assert not is_simple("why is my dining spending so high?")
    assert not is_simple("search the web for flights to Lisbon")
    assert not is_simple("word " * 17)
    assert not is_simple("")


def test_switched_off_web_lookup_is_not_offered(services):
    services.skills.set("web_lookup", False)
    fake = FakeClaude([response("end_turn", text_block("ok"))])
    ClaudeAgent(services, client=fake, saver=ON).chat("c", "Plan my week around the gym")
    assert WEB_SEARCH_TOOL not in fake.calls[0]["tools"]


# ---------------------------------------------------------------- 5. prompt caching
def test_system_prompt_carries_its_own_cache_breakpoint(services):
    fake = FakeClaude([response("end_turn", text_block("ok"))])
    ClaudeAgent(services, client=fake, saver=ON).chat("c", "Plan my week")
    call = fake.calls[0]
    assert call["system"] == [{"type": "text", "text": SYSTEM_PROMPT, "cache_control": {"type": "ephemeral"}}]
    assert call["cache_control"] == {"type": "ephemeral"}
    assert "2026" not in SYSTEM_PROMPT  # the date is in the user message, so the prefix stays stable


# ---------------------------------------------------------------- 4. compact history
def test_history_keeps_no_tool_blocks_thinking_or_email_text(services):
    thinking = type("B", (), {"type": "thinking", "thinking": "", "signature": "sig"})()
    fake = FakeClaude([
        response("tool_use", thinking, tool_block("read_email", {"email_id": "m5"})),
        response("end_turn", text_block("That email looks like a scam.")),
        response("end_turn", text_block("ok")),
    ])
    agent = ClaudeAgent(services, client=fake, saver=ON)
    agent.chat("c", "Plan what to do about the deals email")
    # within the turn, the thinking block and tool result are passed back unchanged
    assert blocks_of(fake.calls[1], "thinking") and blocks_of(fake.calls[1], "tool_result")
    agent.chat("c", "Plan my afternoon")
    later = fake.calls[2]
    assert not blocks_of(later, "tool_use") and not blocks_of(later, "tool_result")
    assert not blocks_of(later, "thinking")
    text = " ".join(b["text"] for b in blocks_of(later, "text"))
    assert "<tool_log>" in text and "read_email" in text and "That email looks like a scam." in text
    m5 = services.email.read("m5")["body"]
    assert m5[:40] not in text                     # the injected email text is not carried forward
    assert "third-party content" in text


def test_old_turns_fold_into_a_summary(services):
    cfg = SaverConfig(history_turns=2, fold_turns=2, small_model="")
    script = [response("end_turn", text_block(f"reply {i}")) for i in range(4)]
    script.insert(4, response("end_turn", text_block("- user asked four planning questions")))
    script.append(response("end_turn", text_block("reply 5")))
    fake = FakeClaude(script)
    agent = ClaudeAgent(services, client=fake, saver=cfg)
    for i in range(5):
        agent.chat("c", f"Plan step {i}")
    summary_call = fake.calls[4]
    assert "tools" not in summary_call and "<new_turns>" in summary_call["messages"][0]["content"][0]["text"]
    last = fake.calls[5]["messages"]
    assert "<conversation_summary>" in last[0]["content"][0]["text"]
    assert "four planning questions" in last[0]["content"][0]["text"]
    assert len(last) == 2 + 2 * 2 + 1               # summary pair + kept turns + new message


def test_failed_summary_falls_back_to_a_local_extract(services):
    cfg = SaverConfig(history_turns=1, fold_turns=1, small_model="")
    req = httpx.Request("POST", "https://api.anthropic.com/v1/messages")
    fake = FakeClaude([response("end_turn", text_block("first answer")),
                       response("end_turn", text_block("second answer")),
                       anthropic.APIConnectionError(request=req),   # the summary request
                       response("end_turn", text_block("third answer")),
                       response("end_turn", text_block("- summary"))])  # the next fold
    agent = ClaudeAgent(services, client=fake, saver=cfg)
    for q in ("Plan A", "Plan B", "Plan C"):
        agent.chat("c", q)
    first = fake.calls[3]["messages"][0]["content"][0]["text"]
    assert first.startswith("<conversation_summary>") and "first answer" in first
    assert "Plan A" in local_summary("", [({"content": [{"type": "text", "text": "Plan A"}]},
                                           {"content": [{"type": "text", "text": "x"}]})])


# ---------------------------------------------------------------- usage counter
def test_usage_is_counted_per_conversation_and_in_total(services):
    usage = type("U", (), {"input_tokens": 100, "output_tokens": 20,
                           "cache_read_input_tokens": 1000, "cache_creation_input_tokens": 0})()
    r = response("end_turn", text_block("ok"))
    r.usage = usage
    agent = ClaudeAgent(services, client=FakeClaude([r]), saver=ON)
    out = agent.chat("c", "Plan my week")
    conv = out["usage"]["conversation"]
    assert conv["requests"] == 1 and conv["input_tokens"] == 100 and conv["total_tokens"] == 1120
    assert conv["cost_usd"] == round(cost_usd("claude-opus-5-5", vars(usage) | {
        "input_tokens": 100, "output_tokens": 20, "cache_read_input_tokens": 1000}), 6)
    agent.reset("c")
    assert agent.meter.snapshot("c")["conversation"]["requests"] == 0
    assert agent.meter.snapshot()["total"]["requests"] == 1


def test_meter_and_estimates():
    m = UsageMeter()
    m.record("x", "claude-haiku-5-5", {"input_tokens": 1_000_000})
    assert m.snapshot()["total"]["cost_usd"] == 0.1
    assert estimate_tokens("abcd" * 10) == 10


def test_saver_off_restores_the_original_request(services):
    fake = FakeClaude([response("end_turn", text_block("ok"))])
    ClaudeAgent(services, client=fake, saver=OFF).chat("c", "time")
    call = fake.calls[0]
    assert call["system"] == SYSTEM_PROMPT and call["max_tokens"] == 16000
    assert call["model"] == "claude-opus-5-5"


def test_saver_settings_come_from_the_environment(settings):
    from dataclasses import replace
    assert SaverConfig.from_settings(replace(settings, token_saver=False)) == OFF
    cfg = SaverConfig.from_settings(replace(settings, history_turns=3, response_cache_ttl=0))
    assert cfg.history_turns == 3 and cfg.response_cache_ttl == 0


# ---------------------------------------------------------------- before / after
def test_measured_savings_on_the_sample_conversation(services, tmp_path, settings):
    """Same 14-turn sample, same scripted answers, saver off vs on (scripts/token_report.py)."""
    from dataclasses import replace

    from app.services import Services
    from scripts.token_report import run
    from tests.conftest import NOW, TODAY

    other = Services(replace(settings, db_path=str(tmp_path / "other.db")),
                     today=lambda: TODAY, now=lambda: NOW)
    off = run(lambda s, c: ClaudeAgent(s, client=c, saver=OFF), services)
    on = run(lambda s, c: ClaudeAgent(s, client=c, saver=ON), other)
    print(f"\nsaver off: {off}\nsaver on:  {on}")
    assert on["requests"] < off["requests"]
    assert on["prompt_tokens"] < 0.6 * off["prompt_tokens"]
    assert on["cost_usd"] < 0.5 * off["cost_usd"]
    assert on["answered_by"] == {"cache": 1, "claude": 9, "local": 4}
