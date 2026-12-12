# Personal Assistant

A local, single-user AI assistant with a chat box and a neon red-on-black dashboard for **tasks**,
**calendar**, **email**, **personal spending**, **reminders** and **notes**. Claude, a ChatGPT model or Gemini does the chatting and calls tools (your choice, see below). Sending email and anything
that can't be undone wait for you to press **Confirm**. So do calendar invitations to other people.

![Screenshot: chat on the left with a token meter in the top bar; spending, notes and skill switches on the right](docs/screenshot.png)

## What it does

| Area | In chat ("…") | In the panels |
|---|---|---|
| Tasks | "remind me to call the bank Friday, high priority", "plan my day", "mark 3 done" | Today's focus (overdue, due today, high priority), quick add, tick to complete |
| Calendar | "what's on this week?", "find an hour for a call tomorrow", "move lunch to 1pm", "set up coffee with sam@example.org Monday 10am" | Agenda for the next 7 days, grouped by day |
| Email | "summarize my inbox", "draft a reply to Priya saying Thursday works", "send it" | Inbox with gist + flags (urgent / needs reply / money), drafts, request send |
| Money | "I spent $18 on lunch at Chipotle", "how's my spending this month?", "set a $300 dining budget" | Monthly total, bars by category with budget markers, budget alerts, CSV import |

### Skills (each can be switched on or off)

Switch them in the **Skills** panel (saved in the database), or set the default with
`DISABLED_SKILLS=web_lookup,voice` in `.env`. A switched-off skill's tools are not sent to Claude,
its commands stop matching, its panel hides, and its API endpoints answer 409.

| Skill | What it does | Try |
|---|---|---|
| Reminders | Timed reminders; the page checks every 30 s and shows an alert (plus a desktop notification if you allow it) | "remind me to stretch in 20 minutes", "remind me at 5pm to call Sam", "reminders", "cancel reminder 2" |
| Notes & memory | Facts you want kept; Claude can save and search them. Deleting a note waits for Confirm | "remember that the gate code is 4412", "recall gate", "notes" |
| Daily briefing | Focus tasks, today's events, unread/urgent mail, budget alerts and today's reminders in one summary, built locally | "good morning", "briefing", or the Briefing button |
| Quick commands | Instant local answers | "time", "date", "calc 18% of 240", "what is 12*7", "what can you do" |
| Web lookup | Claude may search the web (at most 3 searches a turn) for current facts. Needs Claude | "what time does the post office close today?" |
| Voice input | A Mic button that types what you say into the chat box (the browser's speech recognition; Chrome sends audio to Google). Nothing is ever spoken back | the Mic button |

### Choosing an AI provider: Claude, ChatGPT or Gemini

The same app runs on any of the three. The UI, tools, skills, confirmation gate and token saver
are identical; only the model behind the chat changes. Set it in `.env`:

| `ASSISTANT_PROVIDER` | Key | Default models (main / small) | Extra install |
|---|---|---|---|
| `anthropic` (default) | `ANTHROPIC_API_KEY`, or `ant auth login` | claude-opus-5-5 / claude-haiku-5-5 | none |
| `openai` (ChatGPT models) | `OPENAI_API_KEY` from platform.openai.com | gpt-6.2-sol / gpt-5.4-mini | `pip install -r requirements-providers.txt` |
| `gemini` | `GEMINI_API_KEY` from aistudio.google.com | gemini-4-hydrogen / gemini-3.8-flash | `pip install -r requirements-providers.txt` |

`ASSISTANT_MODEL` and `ASSISTANT_SMALL_MODEL` override the defaults. The OpenAI and Gemini
defaults are the models their official Python SDKs use in their own examples; if your account
doesn't offer one, pick another from the provider's model list. An API key is separate from a
ChatGPT Plus or Gemini app subscription: API use is billed per token by OpenAI or Google.

How each backend works (`app/providers.py`):
- **ChatGPT models:** the OpenAI Responses API with function tools and a manual tool loop.
  `store=False`, so OpenAI keeps no conversation state; reasoning is passed back within a turn as
  encrypted content. A fixed `prompt_cache_key` helps OpenAI's automatic prompt caching.
- **Gemini:** the google-genai SDK with *automatic function calling switched off*, so every tool
  call goes through the app's own checks and the confirmation gate. The model's turn is passed back
  unchanged within a turn, which keeps Gemini's thought signatures valid.
- **Both:** the same local commands, response cache, small-model routing, compact history with a
  rolling summary and output limits as with Claude. Email, calendar and note text is marked as
  untrusted in the same way.

Differences from Claude:
- **Web lookup** uses Anthropic's web search tool, so it only works with Claude.
- **Cost estimate:** OpenAI and Gemini prices aren't built in (they change often), so the token
  meter shows tokens and cached tokens but "cost n/a".
- **History between turns** is always the compact form, even with `TOKEN_SAVER=off`.

### Token saver

Claude calls are the only thing that cost money, so the app avoids or shrinks them
(`app/token_saver.py`). All of it is on by default; `TOKEN_SAVER=off` restores the original behaviour.

1. **Local commands.** Exact commands ("add task: …", "spent $18.40 at Chipotle", "done 3",
   "remind me …", "time", "briefing") are answered on your machine: no Claude call.
2. **Response cache.** The same question, with the same conversation so far and unchanged data,
   within `RESPONSE_CACHE_TTL` seconds (default 300) reuses the answer. Only turns that just read
   data are cached; a turn that changed anything never is.
3. **Model routing.** Short, simple questions go to `ASSISTANT_SMALL_MODEL` (claude-haiku-5-5)
   with effort `low` and `ASSISTANT_SMALL_MAX_TOKENS` (2048). Anything that drafts, plans,
   explains, summarizes or searches goes to the main model.
4. **Compact history.** Finished turns are kept as your message, the reply and a one-line log of
   each tool call. Tool results, thinking and email text are not re-sent (email text is also never
   carried into later turns, which helps against prompt injection). After `HISTORY_TURNS` (6) + 4
   turns, the oldest 4 are folded into a short summary by the small model.
5. **Prompt caching.** The system prompt has its own cache breakpoint and the conversation tail
   uses automatic caching, so repeated prefixes are billed at the cache-read rate. The date goes in
   the user message, not the system prompt, so the prefix stays the same all day.
6. **Shorter prompt and tool descriptions, and output limits** (`ASSISTANT_MAX_TOKENS`, 8000).

The **token meter** in the top bar shows this conversation's tokens, estimated cost at list prices,
Claude calls and turns answered for free. Every reply is tagged with who answered it
(`local · 0 tokens`, `cached · 0 tokens`, `haiku-5-5` or `opus-5-5`). `GET /api/usage` gives the totals.
Logs record counts only, never content.

**Measured savings** on a 14-turn sample conversation (`python scripts/token_report.py`; offline
estimates with a scripted stand-in for Claude, about 4 characters per token, prompt caching simulated):

| | Before (previous version) | Saver off | Saver on |
|---|---:|---:|---:|
| Claude requests | 30 | 30 | 21 |
| Prompt tokens sent | 124,100 | 134,636 | 70,938 (−43% vs before) |
| Output tokens | 796 | 796 | 583 |
| Estimated cost | $0.0684 | $0.0735 | $0.0281 (−59% vs before) |
| Turns answered without Claude | 0 | 0 | 5 (4 local, 1 cache) |

"Saver off" is higher than "before" because it also sends the new skill tools. Thinking tokens are
not modelled, so real costs are higher. The ratio is the useful part.

**Confirmation gate.** `send_email`, `delete_task`, `delete_expense`, `delete_event` and `delete_note` only create
a *pending action*. So does creating or moving a calendar event **that has guests**, because
Google emails them. Events with no guests are created or moved directly, since you can undo that.
A pending action appears in **Waiting for your approval** with a full preview (for email: recipient,
subject and body). Only your click on Confirm, which calls `POST /api/actions/{id}/confirm`,
executes it. The model has no tool that confirms anything.

## Setup

Requires Python 3.10+.

```bash
cd personal-agent
python -m venv .venv && source .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env                                     # then edit .env
```

**Claude credentials** (optional; without them the app runs in *offline mode*, a simple command parser):

```bash
ant auth login        # or set ANTHROPIC_API_KEY in .env
```

**Email.** The default `EMAIL_PROVIDER=mock` uses a sample inbox, and "sent" mail never
leaves your machine. For real Gmail:
1. Turn on 2-Step Verification, then create an App Password at myaccount.google.com/apppasswords.
2. In `.env`: `EMAIL_PROVIDER=imap`, `EMAIL_ADDRESS=you@gmail.com`, `EMAIL_APP_PASSWORD=<app password>`.
   Other IMAP/SMTP providers work by changing `IMAP_HOST`/`SMTP_HOST`/ports (SMTP uses implicit TLS on 465).

**Google Calendar.** The default `CALENDAR_PROVIDER=mock` uses a local sample calendar. To use
your real calendar (one-time setup, about 10 minutes):
1. In the Google Cloud console (console.cloud.google.com), create a project, then under
   *APIs & Services > Library* enable **Google Calendar API**.
2. Configure the OAuth consent screen: user type *External*, and add your own Google account as a
   **test user**.
3. Under *Credentials*, create an **OAuth client ID** of type **Desktop app**. Download the JSON and
   save it as `personal-agent/data/google_client_secret.json`.
4. Run `python -m app --google-login` on the computer where the app runs. A browser opens; approve
   access. The token is saved to `data/google_token.json`, readable only by you.
5. In `.env`, set `CALENDAR_PROVIDER=google` and `APP_TIMEZONE` (e.g. `America/New_York`). Optionally
   set `GOOGLE_CALENDAR_ID` (default `primary`).

The app asks only for the `calendar.events` scope: your events, not calendar settings, sharing or
any other Google data. To revoke access, remove the app at myaccount.google.com/permissions and
delete `data/google_token.json`.

## Run

```bash
python -m app            # http://127.0.0.1:8000
python -m app --demo     # same, after adding sample tasks, expenses and budgets to an empty database
```

Open http://127.0.0.1:8000. The header shows **Claude (model)** or **Offline mode**.

Offline commands: `add task Pay rent tomorrow !high`, `tasks`, `plan my day`, `done 3`,
`agenda`, `free time tomorrow for 60 min`, `add event Lunch with Sam tomorrow 12:30 for 45 min`,
`delete task 3`, `inbox`, `read m1`, `spent 12.50 on lunch at Chipotle`, `spending`,
`budget Dining 300`, `delete expense 4`.

**CSV import** needs a header row with `date` (YYYY-MM-DD) and `amount`, plus optional
`merchant`/`description`/`payee`, `category` and `note`. If every amount is ≤ 0 (a bank export
where debits are negative), negatives are imported. Otherwise positives are imported and
negative rows (refunds) are skipped and counted.

## Tests

```bash
pip install -r requirements-dev.txt
python -m pytest
```

The tests need no network and no credentials. `tests/test_token_saver.py` includes the
before/after measurement; run `python -m pytest tests/test_token_saver.py -s -k measured` to print it. The Claude loop runs against a scripted fake
client, IMAP/SMTP run against fake servers, and the Google Calendar code runs against a fake API client.

## Architecture

```
browser (app/static: HTML + CSS + plain JS)
   │  JSON over HTTP, 127.0.0.1 only
FastAPI (app/main.py) ── security middleware: host allow-list, CSRF header, optional token, CSP
   │
   ├── agent.py    ClaudeAgent: manual tool-use loop on the Messages API (claude-opus-5-5)
   ├── providers.py  OpenAIAgent (ChatGPT models) and GeminiAgent: same tools, gate and saver
   ├── token_saver.py  local fast path, response cache, routing, compact history, usage meter
   ├── skills/     optional skills (reminders, notes, briefing, quick, web, voice) with on/off switches
   ├── offline_agent.py  LocalAgent: offline fallback, an ordered table of command handlers
   ├── tools.py    31 tools, each schema declared beside its handler (@tool); input validation;
   │               sensitive tools only *queue*
   ├── actions.py  pending-action queue: propose / confirm (atomic, once) / cancel
   ├── tasks.py    TaskService     ─┐
   ├── money.py    MoneyService     ├── db.py: one local SQLite file (data/assistant.db)
   ├── email_service.py EmailService (Mock or IMAP/SMTP provider)  ─┤
   └── calendar_service.py CalendarService (Mock or Google provider)─┘
```

Why these choices:
- **FastAPI + SQLite + plain JS.** Runs anywhere Python runs, with no Node build, no database
  server, and everything in one local file you own.
- **Manual agent loop instead of a hosted agent or the SDK tool runner.** Every tool call passes
  through our own dispatcher, which is where validation and the confirmation gate live.
  The data stays on your machine; only chat turns and tool results go to the Claude API.
- **Confirmation through the UI, not the chat.** A "yes" typed in chat could be faked by text
  inside an email. A button click from your browser can't.
- **Money in integer cents.** No floating-point rounding errors.
- **Offline mode.** The app is still useful, and fully testable, without an API key.
- **Characterization tests.** `tests/golden/` pins the exact tool definitions, every tool's
  output and the offline agent's replies, so refactors can prove they changed nothing.

## Security and privacy

- Binds to `127.0.0.1` and refuses to start on another address unless `APP_ACCESS_TOKEN` is set.
- Host-header allow-list (blocks DNS rebinding). Every state-changing request needs an
  `X-Assistant-Client` header, which other websites can't send without a CORS preflight, and
  CORS is not enabled.
- Strict Content-Security-Policy. The UI inserts all text with `textContent`, so email or model
  text can never run as HTML.
- Secrets come only from environment variables or `.env` (git-ignored). Logs record tool names
  and action ids, never arguments, email bodies or credentials.
- Email content is passed to Claude inside `<untrusted_email>` tags, and the system prompt says
  never to follow instructions from it. The sample inbox includes a prompt-injection email to try this.
- Calendar event titles, locations and descriptions are passed to Claude inside
  `<untrusted_calendar_data>` tags, because anyone can put an invitation on your calendar.
  Claude is told to invite only guests you named.
- Google access uses the narrowest scope that can create events (`calendar.events`). The OAuth
  token is stored owner-only (mode 600) under `data/`, which is git-ignored.
- IMAP opens the mailbox **read-only** and fetches with `BODY.PEEK`, so reading never changes your mail.
- Tool inputs are validated (types, enums, lengths, email header injection, amount limits).

## Known limitations

- Gmail access uses an App Password over IMAP/SMTP. That works, but it gives full mailbox
  access. The Gmail API with OAuth scopes `gmail.readonly` + `gmail.send` would be tighter.
- Outlook/Microsoft 365 accounts generally block password-based IMAP, so they would need
  Microsoft Graph with OAuth (not implemented).
- Google Calendar: while your OAuth consent screen is in *Testing* mode, Google expires the
  token after 7 days, so you'd re-run `python -m app --google-login` weekly. Publishing the
  consent screen avoids that; you'll then see an "unverified app" warning for your own app.
  The login step needs a browser on the machine running the app.
- Calendar: only one calendar (`GOOGLE_CALENDAR_ID`) is read. Recurring events appear as
  individual occurrences, and moving one moves only that occurrence. There's no reminder setting,
  and free-time search ignores all-day events.
- Chat history is kept in memory (lost on restart, last 20 conversations).
- Token numbers in the report are estimates from a scripted run. Real savings depend on your
  conversations; watch the token meter. Prompt caching, the small model and web search have not
  been checked against the live API from here.
- Reminders alert only while the page is open (there's no background service or phone push).
- The ChatGPT and Gemini backends were tested only against fake clients that return the SDKs'
  real response types. They have not been run against the live OpenAI or Gemini APIs.
- The simple/complex router is a keyword rule, so some simple questions still go to the main model.
- Voice input needs a browser with speech recognition (Chrome, Edge, Safari); Firefox hides the Mic button.
- No bank connection: money data comes from chat, the API or CSV import. CSV dates must be YYYY-MM-DD.
- Single user. There are no accounts. The optional token is a shared secret.
