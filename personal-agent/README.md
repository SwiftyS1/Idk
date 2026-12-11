# Personal Assistant

A local, single-user AI assistant with a chat box and a dashboard for **tasks**, **email** and
**personal spending**. Claude does the chatting and calls tools. Sending email and anything
that can't be undone wait for you to press **Confirm**.

![Screenshot: chat on the left, approvals, today, inbox and spending panels on the right](docs/screenshot.png)

## What it does

| Area | In chat ("…") | In the panels |
|---|---|---|
| Tasks | "remind me to call the bank Friday, high priority", "plan my day", "mark 3 done" | Today's focus (overdue, due today, high priority), quick add, tick to complete |
| Email | "summarize my inbox", "draft a reply to Priya saying Thursday works", "send it" | Inbox with gist + flags (urgent / needs reply / money), drafts, request send |
| Money | "I spent $18 on lunch at Chipotle", "how's my spending this month?", "set a $300 dining budget" | Monthly total, bars by category with budget markers, budget alerts, CSV import |

**Confirmation gate.** `send_email`, `delete_task` and `delete_expense` only create a *pending
action*. It appears in **Waiting for your approval** with a full preview (for email: recipient,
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

## Run

```bash
python -m app            # http://127.0.0.1:8000
python -m app --demo     # same, after adding sample tasks, expenses and budgets to an empty database
```

Open http://127.0.0.1:8000. The header shows **Claude (model)** or **Offline mode**.

Offline commands: `add task Pay rent tomorrow !high`, `tasks`, `plan my day`, `done 3`,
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
client, and IMAP/SMTP run against fake servers.

## Architecture

```
browser (app/static: HTML + CSS + plain JS)
   │  JSON over HTTP, 127.0.0.1 only
FastAPI (app/main.py) ── security middleware: host allow-list, CSRF header, optional token, CSP
   │
   ├── agent.py    ClaudeAgent: manual tool-use loop on the Messages API (claude-opus-5-5)
   │               LocalAgent: offline rule-based fallback
   ├── tools.py    18 tool schemas + validating dispatcher (sensitive tools only *queue*)
   ├── actions.py  pending-action queue: propose / confirm (atomic, once) / cancel
   ├── tasks.py    TaskService     ─┐
   ├── money.py    MoneyService     ├── db.py: one local SQLite file (data/assistant.db)
   └── email_service.py EmailService (Mock or IMAP/SMTP provider) ─┘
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
- IMAP opens the mailbox **read-only** and fetches with `BODY.PEEK`, so reading never changes your mail.
- Tool inputs are validated (types, enums, lengths, email header injection, amount limits).

## Known limitations

- Gmail access uses an App Password over IMAP/SMTP. That works, but it gives full mailbox
  access. The Gmail API with OAuth scopes `gmail.readonly` + `gmail.send` would be tighter.
- Outlook/Microsoft 365 accounts generally block password-based IMAP, so they would need
  Microsoft Graph with OAuth (not implemented).
- Chat history is kept in memory (lost on restart, last 20 conversations). Very long
  conversations are not compacted.
- No bank connection: money data comes from chat, the API or CSV import. CSV dates must be YYYY-MM-DD.
- Single user. There are no accounts. The optional token is a shared secret.
