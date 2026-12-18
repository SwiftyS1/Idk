# Subscription tracker: build contract (Lead)

A private claude.ai artifact, built as a phone-first single page. It uses plain JS classic scripts, no frameworks and no build step.
It is a separate app from the personal assistant: its own data and its own artifact. Patterns are copied from ../assistant/ (core.js, tests).

## Capabilities (declared on the artifact)
- db: per-user cloud storage
- sample: Claude
- mcp:
  - Gmail: search_threads, get_thread, create_draft
  - Google Calendar: list_events, create_event

## Safety rules (never break)
- Never send email. Cancellation emails are saved only with Gmail create_draft, after a click and a PA.confirm that shows the recipient, subject and the words "It will not be sent".
- create_event only after a click and a PA.confirm that shows the title, date and time.
- Connector and Claude calls only follow a user action. No calls at page load.
- Connector data, saved data and Claude output are untrusted:
  - No innerHTML, insertAdjacentHTML or outerHTML. Use PA.h and textContent.
  - Links only through PA.safeUrl, and only https.
  - Untrusted text goes into prompts through PA.ai.data, inside a <tag>, with PA.ai.DATA_NOTE.
  - Claude JSON is strictly validated and capped.
- Cancel links: only from the curated vendor list (with source URLs) or from https links found in the user's own email. Mark them clearly ("from your email" / "official help page").
- Keep the user's private data out of the repo, mocks and reports.

## Data model (list 'subs'; one record per subscription)
| Field | Meaning |
|---|---|
| id, created, updated | set by the store |
| name | ≤60 chars |
| vendor | normalised domain or brand, ≤60 |
| amount | integer cents; > 0 and < 100000000 |
| currency | 'USD' by default (ISO 4217, 3 letters) |
| cycle | 'weekly' \| 'monthly' \| 'quarterly' \| 'yearly' |
| nextDate | 'YYYY-MM-DD' (next renewal) |
| startDate | 'YYYY-MM-DD' or '' |
| category | one of: Streaming, Music, Software, Cloud storage, News, Fitness, Gaming, Shopping, Food, Education, Phone & internet, Other |
| status | 'active' \| 'trial' \| 'paused' \| 'cancelled' |
| trialEnd | 'YYYY-MM-DD' or '' (required when status is 'trial') |
| cancelUrl | https URL or '' |
| cancelSource | 'curated' \| 'email' \| 'user' \| '' |
| notes | ≤500 |
| sourceThreadIds | up to 10 Gmail thread ids |
| priceHistory | [{date, amount}], up to 24, newest last |
| usage | 'often' \| 'sometimes' \| 'rarely' \| '' (set by the user) |
| calendarEventId | '' |
| cancelledAt | 'YYYY-MM-DD' or '' |

## Prefs
- `settings`: {currency, remindDays (default 3), monthlyBudget (cents or 0)}
- `scan`: {lastScan, dismissed: [vendor keys]}

## Screens (tab bar on phone, sidebar on wide screens)
1. **Overview:** monthly and yearly totals, upcoming renewals (next 30 days), trials ending, insight cards.
2. **Subscriptions:** list with filter and sort; tap a row to open the detail sheet (edit, price history, cancel helper, remind me).
3. **Find:** the Gmail scan with a review list. Nothing is saved until approved.
4. **Insights:** charts (spend by category, 12-month projection, price increases, unused, duplicates, savings if cancelled).

## Tests
- test/mock-claude.js: a fake runtime.
- test/smoke.js and test/flows.js, with Playwright (preinstalled).
- Run `node test/smoke.js && node test/flows.js` with 0 failed.

## Release 1 squad wiring (Lead decisions)
- `vendors.js` (after fx.js) sets `PA.vendors` (frozen array: key, name, domains, category, cancelUrl, cancelSteps, source). Match with `PA.subs.vendorKey`. Cancel links come ONLY from here (cancelSource 'curated'), from https links found in the user's own email ('email'), or typed by the user ('user'); always show which.
- **list.js owns the add/edit form and detail sheet**:
  - `PA.subs.openEdit(fieldsOrNull)` opens the add form, prefilled when given fields.
  - `PA.subs.open(id)` opens the detail sheet, which includes the cancel helper.
  - Other screens call these; they never build their own.
- **find.js owns the scan**. It saves accepted subscriptions with `PA.store` 'subs' and remembers dismissed vendor keys in prefs 'scan'. When finished it fires `document.dispatchEvent(new CustomEvent('scan:done'))`.
- overview.js owns renewal reminders to Google Calendar (create_event after a click and PA.confirm; stores calendarEventId).
- insights.js owns charts (follow the dataviz skill) and savings cards.
- **settings.js** (new, after insights.js) defines `PA.settings.open()`. Its sheet covers:
  - currency
  - remind days
  - monthly budget
  - export as CSV/JSON, copied to the clipboard
  - import JSON (validated through newSub)
  - clear all, with confirm
- Every squad adds flows to test/flows.js `ALL` as `<screen>-*` named functions, in its own block, and edits no other squad's file.
- Read team/design.md (look), team/research.md (patterns), team/gmail-study.md (real data) and team/API.md (helpers) before coding.

## Live artifact
- Slug 724c0d41-1fcb-4dbe-b566-fb533d3a92e0, https://claude.ai/artifact/F7c8Nx5iJrqHUgL3h2rCjR (private). Capabilities: db, sample, Gmail (search_threads, get_thread, create_draft), Google Calendar (list_events, create_event).
