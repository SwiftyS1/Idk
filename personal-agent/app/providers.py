"""OpenAI (ChatGPT models) and Google Gemini backends.

They do what ClaudeAgent does, with the same tools, the same confirmation gate
and the same token saver (local commands, response cache, small-model routing,
compact history with a rolling summary, output limits, usage meter). Only the
API calls differ, so the shared part lives in ToolLoopAgent and each provider
adds one method that runs a turn and one that writes a summary.

History between turns is always the compact form (text plus a tool log), even
with TOKEN_SAVER=off: replaying provider-specific items (reasoning items, thought
signatures) across turns is not needed for these tools and would tie the history
to one model.

Choose one with ASSISTANT_PROVIDER=openai or ASSISTANT_PROVIDER=gemini.
"""
from __future__ import annotations

import json
import logging
import threading
from collections import OrderedDict

from .config import PROVIDER_DEFAULTS
from .agent import MAX_CONVERSATIONS, MAX_STEPS, SYSTEM_PROMPT, run_command
from .token_saver import (READ_ONLY_TOOLS, SUMMARY_PROMPT, Conversation, ResponseCache, SaverConfig,
                          UsageMeter, compact_turn, is_simple, local_summary, tool_note, turn_text)
from .tools import execute_tool, tools_for

log = logging.getLogger("assistant.providers")



class TurnFailed(Exception):
    """Raised by a provider's _turn with a message that is safe to show the user."""


class _Progress:
    """What a turn has done so far, kept even if the turn fails halfway."""

    def __init__(self):
        self.tools_used: list[str] = []
        self.notes: list[str] = []
        self.pending: list[dict] = []


class ToolLoopAgent:
    mode = ""       # shown in /api/status
    provider = ""
    label = ""      # human name, e.g. "ChatGPT"

    def __init__(self, services, client, model: str, effort: str = "medium",
                 saver: SaverConfig | None = None):
        self.client = client
        self.services = services
        self.model = model
        self.effort = effort
        self.saver = saver or SaverConfig(small_model=PROVIDER_DEFAULTS[self.provider][1])
        self.meter = UsageMeter()
        self.cache = ResponseCache(self.saver.response_cache_ttl)
        self._conversations: "OrderedDict[str, Conversation]" = OrderedDict()
        self._locks: dict[str, threading.Lock] = {}
        self._guard = threading.Lock()

    # ------------------------------------------------------------- per provider
    def _turn(self, history: list[tuple[str, str]], user_text: str, route: dict, cid: str,
              progress: _Progress) -> tuple[str, bool]:
        """Run one user turn (tool calls included). Returns (reply, complete)."""
        raise NotImplementedError

    def _summary_call(self, model: str, prompt: str) -> str:
        """One tool-free request; returns the text."""
        raise NotImplementedError

    # ------------------------------------------------------------- shared
    def reset(self, conversation_id: str) -> None:
        with self._guard:
            self._conversations.pop(conversation_id, None)
        self.meter.forget(conversation_id)

    def _conversation(self, cid: str) -> tuple[Conversation, threading.Lock]:
        with self._guard:
            if cid not in self._conversations:
                self._conversations[cid] = Conversation()
                self._locks[cid] = threading.Lock()
                while len(self._conversations) > MAX_CONVERSATIONS:
                    old, _ = self._conversations.popitem(last=False)
                    self._locks.pop(old, None)
            self._conversations.move_to_end(cid)
            return self._conversations[cid], self._locks[cid]

    def _route(self, text: str) -> dict:
        if self.saver.small_model and is_simple(text):
            return {"model": self.saver.small_model, "max_tokens": self.saver.small_max_tokens,
                    "effort": "low", "small": True}
        return {"model": self.model, "max_tokens": self.saver.max_tokens, "effort": self.effort,
                "small": False}

    def _tool_specs(self) -> list[dict]:
        """The app's tool definitions (name, description, input_schema), skills applied."""
        return tools_for(self.services)

    @staticmethod
    def _history(conv: Conversation) -> list[tuple[str, str]]:
        """Compact history as plain (role, text) pairs; role is "user" or "assistant"."""
        return [(m["role"], "\n".join(b["text"] for b in m["content"] if b.get("type") == "text"))
                for m in conv.prefix()]

    def _run_tool(self, name: str, args, progress: _Progress) -> tuple[str, bool]:
        if not isinstance(args, dict):
            out, is_error = "Error: tool arguments must be a JSON object.", True
        else:
            out, is_error, action = execute_tool(self.services, name, args)
            if action:
                progress.pending.append(action)
        progress.tools_used.append(name)
        progress.notes.append(tool_note(name, args, out, is_error))
        return out, is_error

    def chat(self, conversation_id: str, text: str) -> dict:
        conv, lock = self._conversation(conversation_id)
        today = self.services.today()
        user_text = f"(Today is {today:%A, %Y-%m-%d}.)\n\n{text}"
        with lock:
            if self.saver.local_commands:
                local = run_command(self.services, text, fast_only=True)
                if local:
                    self.meter.record_skip(conversation_id, "local")
                    self._remember(conv, user_text, local["reply"], [f"{t}(…)" for t in local["tools_used"]])
                    return self._result(local["reply"], local["tools_used"], local["pending_actions"],
                                        conversation_id, answered_by="local")
            cache_key = None
            if self.saver.enabled and self.cache.ttl > 0:
                cache_key = ResponseCache.key(
                    text, [turn_text(t) for t in conv.turns] + [conv.summary],
                    self.services.store.version, today.isoformat(),
                    ",".join(t["name"] for t in self._tool_specs()))
                hit = self.cache.get(cache_key)
                if hit:
                    self.meter.record_skip(conversation_id, "cache")
                    self._remember(conv, user_text, hit["reply"], hit["notes"])
                    return self._result(hit["reply"], hit["tools_used"], [], conversation_id,
                                        answered_by="cache")
            version_before = self.services.store.version
            route = self._route(text)
            if route["small"]:
                self.meter.record_small(conversation_id)
            progress = _Progress()
            try:
                reply, complete = self._turn(self._history(conv), user_text, route, conversation_id, progress)
            except TurnFailed as e:
                msg = str(e)
                if progress.tools_used:
                    msg += " Some actions may already have run: check the panels."
                return self._result(msg, progress.tools_used, progress.pending, conversation_id, route=route)
            self._remember(conv, user_text, reply, progress.notes)
            if (cache_key and complete and not progress.pending
                    and set(progress.tools_used) <= READ_ONLY_TOOLS
                    and self.services.store.version == version_before):
                self.cache.put(cache_key, {"reply": reply, "tools_used": progress.tools_used,
                                           "notes": progress.notes})
            return self._result(reply, progress.tools_used, progress.pending, conversation_id, route=route)

    def _remember(self, conv: Conversation, user_text: str, reply: str, notes: list[str]) -> None:
        conv.turns.append(compact_turn(user_text, reply, notes))
        keep, fold = self.saver.history_turns, self.saver.fold_turns
        if len(conv.turns) >= keep + fold:
            old, conv.turns = conv.turns[:fold], conv.turns[fold:]
            conv.summary = self._summarise(conv.summary, old)

    def _summarise(self, summary: str, turns: list) -> str:
        transcript = "\n\n".join(turn_text(t) for t in turns)
        prompt = (f"{SUMMARY_PROMPT}\n\n<current_summary>\n{summary or '(none)'}\n</current_summary>\n\n"
                  f"<new_turns>\n{transcript}\n</new_turns>")
        try:
            text = self._summary_call(self.saver.small_model or self.model, prompt)
        except TurnFailed as e:
            log.warning("summary request failed (%s); using a local extract", e)
            return local_summary(summary, turns)
        return text[:4000] or local_summary(summary, turns)

    def _result(self, reply: str, tools_used: list, pending: list, cid: str,
                answered_by: str = "model", route: dict | None = None) -> dict:
        out = {"reply": reply, "tools_used": tools_used, "pending_actions": pending,
               "mode": self.mode, "answered_by": answered_by,
               "model": route["model"] if route else None, "usage": self.meter.snapshot(cid)}
        log.info("turn answered_by=%s model=%s requests_total=%s", answered_by, out["model"],
                 out["usage"]["total"]["requests"])  # counts only, never content
        return out


def _loads(raw: str):
    try:
        return json.loads(raw or "{}")
    except (TypeError, ValueError):
        return None


# =================================================================== OpenAI
class OpenAIAgent(ToolLoopAgent):
    """ChatGPT models through the OpenAI Responses API, with a manual function-call loop."""
    mode = "openai"
    provider = "openai"
    label = "ChatGPT"

    def __init__(self, services, client=None, **kw):
        if client is None:
            import openai
            client = openai.OpenAI()  # reads OPENAI_API_KEY
        super().__init__(services, client, **kw)

    def _tools(self) -> list[dict]:
        return [{"type": "function", "name": t["name"], "description": t["description"],
                 "parameters": t["input_schema"], "strict": False} for t in self._tool_specs()]

    def _create(self, items: list, route: dict | None, max_tokens: int | None = None, model: str | None = None):
        import openai
        kwargs = dict(model=model or route["model"], instructions=SYSTEM_PROMPT, input=items,
                      max_output_tokens=max_tokens or route["max_tokens"],
                      store=False,                       # nothing kept on OpenAI's side
                      include=["reasoning.encrypted_content"],  # needed to pass reasoning back with store=False
                      prompt_cache_key="personal-assistant")    # same prefix, same cache
        if route is not None:
            kwargs["tools"] = self._tools()
            kwargs["reasoning"] = {"effort": route["effort"]}
        try:
            return self.client.responses.create(**kwargs)
        except openai.AuthenticationError:
            raise TurnFailed("OpenAI rejected the API key. Check OPENAI_API_KEY.")
        except openai.RateLimitError:
            raise TurnFailed("OpenAI is rate-limiting requests right now. Please try again in a minute.")
        except openai.APIStatusError as e:
            log.warning("OpenAI API error status=%s", e.status_code)
            raise TurnFailed(f"OpenAI API error ({e.status_code}). Please try again.")
        except openai.APIConnectionError:
            raise TurnFailed("Could not reach the OpenAI API. Check your internet connection.")

    def _usage(self, resp) -> dict:
        u = getattr(resp, "usage", None)
        if u is None:
            return {}
        d = getattr(u, "input_tokens_details", None)
        cached = int(getattr(d, "cached_tokens", 0) or 0)
        written = int(getattr(d, "cache_write_tokens", 0) or 0)
        # OpenAI's input_tokens includes the cached part; the meter keeps them apart.
        return {"input_tokens": max(0, int(u.input_tokens or 0) - cached - written),
                "cache_read_input_tokens": cached, "cache_creation_input_tokens": written,
                "output_tokens": int(u.output_tokens or 0)}

    @staticmethod
    def _as_input(item) -> dict:
        """An output item, as an input item for the next request (same turn only)."""
        return item.to_dict() if hasattr(item, "to_dict") else dict(item)

    @staticmethod
    def _text(resp) -> tuple[str, bool]:
        """(reply text, refused) from a response's message items."""
        texts, refused = [], False
        for item in resp.output:
            if getattr(item, "type", "") != "message":
                continue
            for part in getattr(item, "content", None) or []:
                if part.type == "output_text":
                    texts.append(part.text)
                elif part.type == "refusal":
                    refused = True
        return "\n".join(texts).strip(), refused

    def _turn(self, history, user_text, route, cid, progress):
        items = [{"role": role, "content": text} for role, text in history]
        items.append({"role": "user", "content": user_text})
        for _ in range(MAX_STEPS):
            resp = self._create(items, route)
            self.meter.record(cid, route["model"], self._usage(resp))
            calls = [i for i in resp.output if getattr(i, "type", "") == "function_call"]
            items += [self._as_input(i) for i in resp.output]
            if not calls:
                text, refused = self._text(resp)
                reason = getattr(getattr(resp, "incomplete_details", None), "reason", None)
                if refused or reason == "content_filter":
                    return "Sorry, I can't help with that request.", False
                if getattr(resp, "status", "completed") == "incomplete" and reason == "max_output_tokens":
                    return (text or "(no reply)") + "\n\n(Reply was cut off because it hit the length limit.)", False
                return text or "(no reply)", True
            for c in calls:
                out, is_error = self._run_tool(c.name, _loads(c.arguments), progress)
                items.append({"type": "function_call_output", "call_id": c.call_id, "output": out})
        return "I stopped after several steps without finishing. Could you narrow the request?", False

    def _summary_call(self, model, prompt):
        resp = self._create([{"role": "user", "content": prompt}], None, max_tokens=1024, model=model)
        self.meter.record("_summaries", model, self._usage(resp))
        return self._text(resp)[0]


# =================================================================== Gemini
class GeminiAgent(ToolLoopAgent):
    """Google Gemini through the google-genai SDK, with automatic function calling off
    so every call goes through the app's own checks and confirmation gate."""
    mode = "gemini"
    provider = "gemini"
    label = "Gemini"

    BLOCKED = {"SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "RECITATION"}

    def __init__(self, services, client=None, **kw):
        if client is None:
            from google import genai
            client = genai.Client()  # reads GEMINI_API_KEY (or GOOGLE_API_KEY)
        super().__init__(services, client, **kw)

    def _config(self, route: dict | None, max_tokens: int | None = None):
        from google.genai import types
        cfg = dict(system_instruction=SYSTEM_PROMPT, max_output_tokens=max_tokens or route["max_tokens"])
        if route is not None:
            cfg["tools"] = [types.Tool(function_declarations=[
                types.FunctionDeclaration(name=t["name"], description=t["description"],
                                          parameters_json_schema=t["input_schema"])
                for t in self._tool_specs()])]
            cfg["automatic_function_calling"] = types.AutomaticFunctionCallingConfig(disable=True)
            cfg["thinking_config"] = types.ThinkingConfig(thinking_level=route["effort"].upper())
        return types.GenerateContentConfig(**cfg)

    def _generate(self, model: str, contents: list, config):
        import httpx
        from google.genai import errors
        try:
            return self.client.models.generate_content(model=model, contents=contents, config=config)
        except errors.APIError as e:
            code = getattr(e, "code", None)
            log.warning("Gemini API error status=%s", code)
            if code in (401, 403):
                raise TurnFailed("Gemini rejected the API key. Check GEMINI_API_KEY.")
            if code == 429:
                raise TurnFailed("Gemini is rate-limiting requests right now. Please try again in a minute.")
            raise TurnFailed(f"Gemini API error ({code}). Please try again.")
        except (httpx.TransportError, OSError):  # network failures
            raise TurnFailed("Could not reach the Gemini API. Check your internet connection.")

    @staticmethod
    def _usage(resp) -> dict:
        u = getattr(resp, "usage_metadata", None)
        if u is None:
            return {}
        cached = int(u.cached_content_token_count or 0)
        prompt = int(u.prompt_token_count or 0) + int(u.tool_use_prompt_token_count or 0)
        return {"input_tokens": max(0, prompt - cached), "cache_read_input_tokens": cached,
                "cache_creation_input_tokens": 0,
                "output_tokens": int(u.candidates_token_count or 0) + int(u.thoughts_token_count or 0)}

    @staticmethod
    def _finish(cand) -> str:
        r = getattr(cand, "finish_reason", None)
        return str(getattr(r, "value", r) or "")

    @staticmethod
    def _text(content) -> str:
        return "\n".join(p.text for p in (content.parts or []) if p.text and not p.thought).strip()

    def _turn(self, history, user_text, route, cid, progress):
        from google.genai import types
        contents = [types.Content(role="model" if role == "assistant" else "user", parts=[types.Part(text=text)])
                    for role, text in history]
        contents.append(types.Content(role="user", parts=[types.Part(text=user_text)]))
        config = self._config(route)
        for _ in range(MAX_STEPS):
            resp = self._generate(route["model"], contents, config)
            self.meter.record(cid, route["model"], self._usage(resp))
            cand = resp.candidates[0] if resp.candidates else None
            if cand is None or self._finish(cand) in self.BLOCKED or cand.content is None:
                return "Sorry, I can't help with that request.", False
            # Passed back unchanged, so thought signatures stay valid within the turn.
            contents.append(cand.content)
            calls = [p.function_call for p in (cand.content.parts or []) if p.function_call]
            if not calls:
                text = self._text(cand.content) or "(no reply)"
                if self._finish(cand) == "MAX_TOKENS":
                    return text + "\n\n(Reply was cut off because it hit the length limit.)", False
                return text, True
            parts = []
            for c in calls:
                out, is_error = self._run_tool(c.name, c.args or {}, progress)
                parts.append(types.Part.from_function_response(
                    name=c.name, response={"error": out} if is_error else {"result": out}, id=c.id))
            contents.append(types.Content(role="user", parts=parts))
        return "I stopped after several steps without finishing. Could you narrow the request?", False

    def _summary_call(self, model, prompt):
        from google.genai import types
        resp = self._generate(model, [types.Content(role="user", parts=[types.Part(text=prompt)])],
                              self._config(None, max_tokens=1024))
        self.meter.record("_summaries", model, self._usage(resp))
        cand = resp.candidates[0] if resp.candidates else None
        return self._text(cand.content) if cand and cand.content else ""
