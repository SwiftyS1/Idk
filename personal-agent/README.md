# Personal Assistant

A local, single-user AI assistant with a chat box and a dashboard for **tasks**, **calendar**,
**email** and **personal spending**. Claude does the chatting and calls tools. Sending email and anything
that can't be undone wait for you to press **Confirm**. So do calendar invitations to other people.

![Screenshot: chat on the left, approvals, today, inbox and spending panels on the right](docs/screenshot.png)

## What it does

| Area | In chat ("…") | In the panels |
|---|---|---|
| Tasks | "remind me to call the bank Friday, high priority", "plan my day", "mark 3 done" | Today's focus (overdue, due today, high priority), quick add, tick to complete |
| Calendar | "what's on this week?", "find an hour for a call tomorrow", "move lunch to 1pm", "set up coffee with sam@example.org Monday 10am" | Agenda for the next 7 days, grouped by day |
| Email | "summarize my inbox", "draft a reply to Priya saying Thursday works", "send it" | Inbox with gist + flags (urgent / needs reply / money), drafts, request send |
| Money | "I spent $18 on lunch at Chipotle", "how's my spending this month?", "set a $300 dining budget" | Monthly total, bars by category with budget markers, budget alerts, CSV import |

**Confirmation gate.** `send_email`, `delete_task`, `delete_expense` and `delete_event` only create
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

The tests need no network and no credentials. The Claude loop runs against a scripted fake
client, IMAP/SMTP run against fake servers, and the Google Calendar code runs against a fake API client.

## Architecture

```
browser (app/static: HTML + CSS + plain JS)
   │  JSON over HTTP, 127.0.0.1 only
FastAPI (app/main.py) ── security middleware: host allow-list, CSRF header, optional token, CSP
   │
   ├── agent.py    ClaudeAgent: manual tool-use loop on the Messages API (claude-opus-5-5)
   ├── offline_agent.py  LocalAgent: offline fallback, an ordered table of command handlers
   ├── tools.py    23 tools, each schema declared beside its handler (@tool); input validation;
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
- Chat history is kept in memory (lost on restart, last 20 conversations). Very long
  conversations are not compacted.
- No bank connection: money data comes from chat, the API or CSV import. CSV dates must be YYYY-MM-DD.
- Single user. There are no accounts. The optional token is a shared secret.
