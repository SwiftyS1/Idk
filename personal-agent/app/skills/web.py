"""Web lookup skill: lets Claude search the web (Anthropic's server-side web
search tool) for current information. Needs Claude; queries leave this machine."""
from __future__ import annotations

from . import Skill, register

register(Skill("web_lookup", "Web lookup",
               "Lets Claude search the web for current facts (news, opening hours, prices). "
               "Search queries are sent to Anthropic's web search; at most 3 searches per message.",
               claude_only=True))

# Server tool: Anthropic runs it, so there is no handler here. Results come back as
# web_search_tool_result blocks inside Claude's reply. Web pages are untrusted content.
WEB_SEARCH_TOOL = {"type": "web_search_20260318", "name": "web_search", "max_uses": 3}
