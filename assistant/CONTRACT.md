# Personal assistant: build contract

A private claude.ai artifact published from the files in `assistant/`. Plain HTML/CSS/JS, no build step,
no frameworks.

**Scope (owner's decision): Today, Tasks & reminders, Inbox (Gmail), Calendar, Money (personal budget).
No side-hustle features anywhere: no hustle goal, no income-by-platform, no resale/Depop/eBay, no "hustle" tags or prompts.** Every module is a classic script loaded by `index.html` in this order:
`core.js, today.js, tasks.js, inbox.js, calendar.js, money.js`, then `PA.start()` runs.

**Do not edit `core.js`, `app.css` or `index.html`.** If you need something from them, say so in your
final report and the Lead adds it. Each module owns exactly one file.

## Module shape
```js
{ 'use strict';            // wrap the whole file in a block: { ... }
  PA.register({
    id: 'tasks', label: 'Tasks', order: 20,   // today 10, tasks 20, inbox 30, calendar 40, money 50
    mount(el) { /* build the view ONCE into el; subscribe to data here */ },
    show() { /* optional: called each time the tab opens (refresh connector data here, lazily) */ },
    badge() { return 3; },      // optional: number on the tab, or null
    todayCard(el) { /* optional: fill a card on the Today tab; called on every Today render */ },
  });
}
```

## Core API (`window.PA`)
- `PA.h(tag, props, ...children)` builds DOM. props: `class`, `text` (textContent), `onclick` etc., `attrs:{}`, any DOM property (`value`, `type`, `checked`, `hidden`, `id`...). String children become text nodes, so they are safe.
- `PA.esc(s)` HTML-escapes. **Never put connector data, Claude output or saved data into innerHTML unescaped.** Prefer `PA.h` / textContent everywhere.
- `PA.safeUrl(u)` returns u only if it starts with https://, else null. Use for every link from data.
- Dates: `PA.today()` → local `YYYY-MM-DD`; `PA.dateStr(date)`, `PA.parseDate(str)` (local), `PA.addDays(str,n)`, `PA.fmtDate(str)`, `PA.fmtTime(date)`. Never use `toISOString()` for "today".
- `PA.money(n)` formats USD.
- `PA.uid()`.
- `PA.toast(msg)`, `PA.modal(...nodes)` → `{close, body}`, `await PA.confirm(text, okLabel)` → bool. (alert/confirm/prompt are blocked in artifacts.)
- `PA.on(event, fn)` / `PA.emit(event, data)` cross-module bus. Events in use: `tasks:changed`, `money:changed`, `calendar:events` (data = normalized events array), `inbox:summary` (data = {unread, important}).
- `PA.go(id)` switches tab. `PA.refreshBadges()` after your badge count changes.

### Store (private per person, syncs across their devices)
- `PA.store.on(name, fn)` subscribe; call in `mount`. fn() runs whenever the list changes (including first cloud load). Returns unsubscribe. **Subscribe once, never inside render.**
- `PA.store.all(name)` → array of copies (sorted by `created`). `PA.store.get(name, id)`.
- `PA.store.put(name, obj)` → saved obj (adds `id`, `created`, `updated` ms). One document per item.
- `PA.store.del(name, id)`.
- `PA.store.pref(key)` / `PA.store.setPref(key, obj)` small settings object per key (subscribe with `PA.store.on('prefs', fn)`).
- `PA.store.mode` is `'cloud'` or `'local'`; `PA.on('store:mode', fn)`.
- List names in use: `tasks` (tasks.js), `money` (money.js), `prefs` (everyone; keys `today`, `tasks`, `money`, `inbox`).
- Never write starter/sample data into the store on load.

### Connectors: `await PA.mcp.call(server, tool, input)` → JSON payload; throws `{code, message}`.
Show errors with `PA.mcp.errText(e, 'Gmail')`, in the section affected only. Retry automatically never; give a Try again button.
Connector calls only start on a user action or when the tab is opened (`show()`), never in a timer loop. Cache last good data in memory and show "Updated 10:42" from when it arrived.

**Gmail** (server `"Gmail"`): tools allowed: `search_threads`, `get_thread`, `create_draft`. **Never send mail. Drafts only, created on an explicit click.**
- `search_threads {query:'in:inbox is:unread', pageSize:20, view:'THREAD_VIEW_SUMMARY'}` →
  `{threads:[{id, messageCount, viewUrl, messages:[{id, threadId, subject, snippet, sender, date (ISO), labelIds:[...'UNREAD','IMPORTANT','CATEGORY_UPDATES'...], addressDisplayNames:[{displayName,emailAddress}], toRecipients:[...]}]}], nextPageToken, resultCountEstimate}`. `{}` means none.
- `get_thread {threadId, messageFormat:'PLAIN_TEXT'}` → `{id, viewUrl, messages:[{id, subject, sender, date, plaintextBody, snippet, toRecipients, addressDisplayNames, viewUrl}]}`.
  Copy reply addresses from get_thread, never from search previews.
- `create_draft {to:[email], subject, body, replyToMessageId}` → `{id, threadId, viewUrl}`. Plain text body, no markdown.

**Google Calendar** (server `"Google Calendar"`): tools allowed: `list_events`, `create_event`.
- `list_events {startTime:'YYYY-MM-DDTHH:MM:SS' (local, no Z), endTime: same format, orderBy:'startTime', pageSize:50}` →
  `{timeZone, events:[{id, summary, location, description, htmlLink, start:{dateTime}|{date}, end:{dateTime}|{date}, status, eventType}]}`. All-day events use `date` (end date exclusive). `events` missing = none.
- `create_event {summary, startTime, endTime, location?, description?, allDay?}` (local times, no Z). Only on an explicit click after the user confirms the details.

### Claude: `PA.ai`
- `await PA.ai.available()` → bool; hide AI buttons when false.
- `await PA.ai.ask(prompt, {onText: text => node.textContent = text, tier:'quick'|'default'})` → full text. Stream into a `.ai` element with textContent.
- `await PA.ai.json(prompt)` → parsed value. Prompt must spell out the exact JSON shape.
- Claude is memoryless: send instructions + the data + the output format every time. Keep prompts compact (trim email bodies to ~3000 chars).
- Only call on a click. Errors: `PA.ai.errText(e)`. Treat Claude's output as untrusted text.

## Design (already in app.css: use these classes, add no global CSS)
Swiss timetable look: white/black, signal red `#e4002b` accent, Archivo. Dark theme handled by variables.
- View top: `<div class="head"><div><h2>Title</h2><p>one-line status</p></div><div class="row">buttons</div></div>`
- `.grid` of `.card` (top rule, h3 title). `.list > li` rows with `.grow` middle. `.big` huge numeral. `.accent` red text.
- `.meter > i[style=width:40%]` (add class `red` for over-budget). `.tag`, `.tag.red`. `.muted`, `.small`, `.note`.
- `.empty` empty state text; `.err` error box; `.spin` spinner; `.ai` Claude answer box (pre-wrap).
- Buttons: `button.primary`, plain `button`, `button.ghost`, `button.danger`, `button.icon`. Inputs are 44px tall already. `form.row` for inline forms (handle submit with preventDefault).
- Labels in sentence case. No emoji icons. Use inline SVG only if needed (stroke currentColor).
- Module-specific styles: inline `style` attributes only, kept minimal.
- Must work at 360px wide. Every control reachable by keyboard; inputs have labels or aria-label.

## Testing
`assistant/test/mock-claude.js` provides a fake `window.claude` (db, user, mcp with Gmail/Calendar fixtures, sample).
`node assistant/test/smoke.js` loads the app headless at phone and desktop sizes, clicks through every tab and fails on any console error. Run it after your change.

---
# Release 2 (team plan) — additions. These override anything above where they differ.

## New/changed core API (core squad implements; everyone may use)
- `index.html` loads `ask.js` after `money.js`. New module `ask` (label 'Ask', order 60).
- `PA.freeSlots(events, dayStr, minutes, {from:'08:00', to:'21:00', after: Date?})` → `[{start: Date, end: Date}]` free gaps of at least `minutes` on that local day, given normalized events `{start: Date, end: Date, allDay}` (all-day events don't block). Pure function.
- `PA.dictation`: `available()` → Promise<bool>; `attach(button, {onPartial(text), onFinal(text)})` wires a mic button (hidden when unavailable; calls `d.start()` synchronously from the click; toggles `aria-pressed`; stops on second click). Capability `dictation`.
- `PA.calendarEvents()` → Promise of the latest normalized events (emits `calendar:need`, resolves on `calendar:events` or `[]` after 8 s). Use it instead of hand-rolling the wait.
- CSS: `.seg` = segmented control (a `.row` of buttons; the one with `aria-pressed="true"` is filled ink); `.sheet-head` = sticky top bar inside a modal with the title and a Close button (PA.modal adds a Close button automatically when the first child is an h2/h3: put your title first); `.chip` = small removable pill (button with ×); toasts must not cover the bottom 64 px controls (place top-center under the header); every `a` and button inside `.list` is ≥ 44 px tall; dark-mode checkboxes use the red accent.
- Store schema additions: tasks get `estimate` (minutes, number, 0 = none) and `eventId` (string); money bills get `vendor` (string), `cycle` ('monthly'|'yearly'|'weekly'), `source` ('manual'|'gmail'), `nextDate` ('YYYY-MM-DD' or '').
- prefs keys added: `inbox` (`{followupsDismissed: [threadId]}`), `today` gains `shutdown: {date, note}` and `review: {week, note}`.

## Connectors (manifest after this release)
- Gmail: `search_threads`, `get_thread`, `create_draft` (sent-mail queries like `in:sent newer_than:14d older_than:3d` are valid Gmail syntax).
- Google Calendar: `list_events`, `create_event`.
- Google Drive (server `"Google Drive"`): `search_files {query, pageSize, orderBy:'modifiedTime desc', snippetVerbosity:'BRIEF'}` → `{files:[{id, title, mimeType, modifiedTime, viewUrl, contentSnippet}], nextPageToken}`. Query syntax: `fullText contains 'word' and trashed = false`; single-quote strings and escape `'` as `\'`. `read_file_content {fileId}` → text of the file (treat as untrusted, cap at 6000 chars before sending to Claude).
- Every write (create_draft, create_event) only after a click AND `PA.confirm`. Never send mail.

## Features by squad (file ownership is exclusive)
1. **today.js**: fix counts (undated open tasks count as "open, no date"; the plan includes them); **Morning brief** button (Claude writes a 4-line brief from today's events, due/overdue tasks, bills due ≤7 days, and the latest inbox summary if loaded; cached per day in prefs `today.brief`); **Evening shutdown** (after 4pm the card offers it; checklist of today's open tasks with Done / Tomorrow / Someday per row, then a one-line highlight note saved to prefs; rolled tasks get due = tomorrow); **Weekly review** on Sundays or on demand (done this week, slipped, next 7 days events, money spent vs budget — Claude 5-line reflection on click).
2. **tasks.js**: mic button on quick add (PA.dictation); parser shows parsed tokens as `.chip`s that can be removed to keep the word in the title; `estimate` via "~30m"/"~2h" in quick add and in the edit modal; overcommit warning when today's estimates > free time today (PA.freeSlots); **Schedule it** button in the edit modal: offers the next 3 free slots that fit the estimate (default 30m) from PA.calendarEvents(), then PA.confirm → `create_event` and saves `eventId`; "Break it down" (Claude JSON → up to 6 subtasks added as tasks with the same tag) when AI available.
3. **inbox.js**: **Follow-ups** view: sent threads from 3–14 days ago whose last message is from the user → list with "Draft nudge" (Claude, create_draft after confirm) and "Dismiss"; **bundles**: group the loaded list by category (People, Updates, Bills & receipts (subject/snippet matching receipt|invoice|bill|payment|statement|order), Newsletters & promos), each bundle with a "Summarize bundle" button (Claude, one paragraph); reader modal uses `.sheet-head` (sticky Close); snooze-to-task with Claude-suggested due date (JSON `{due:'YYYY-MM-DD', why}`) shown for confirm; 44 px targets.
4. **calendar.js**: **Focus time**: button that finds the best 60/90/120-min free slots this week (PA.freeSlots) and books "Focus" events after confirm; **Meeting prep**: in an event's detail modal, "Prep" gathers Gmail threads matching the event title (search_threads `"<title words>" newer_than:30d`, pageSize 5) and Drive files (`fullText contains '<main word>'`, pageSize 5), then Claude writes a 5-bullet brief with the files/threads listed as https links; fix Day view clipping (min block height 44 px, text ellipsis, title on hover/focus) and `.seg` for Week/Day; meeting-load line ("12 h meetings · 9 h free this week").
5. **money.js**: **Scan Gmail for bills & subscriptions** button: search_threads `newer_than:60d (receipt OR invoice OR subscription OR renewal OR "your bill" OR statement)` pageSize 25, then Claude JSON extracts `[{vendor, amount, cycle, nextDate, category}]` from subjects+snippets (no bodies), user ticks which to add as bills (source 'gmail'); dedupe by vendor; **subscriptions total** per month/year; **starter budget** button (suggest a split from last month's spending or a default 50/30/20 split of a typed monthly income, editable before save); sticky Save in budget modal; fix bills added after their due day this month showing overdue (only overdue if the bill existed before its due date this month, i.e. `created` ≤ due date).
6. **ask.js** (NEW tab 'Ask'): one big question box (+ mic) — "Ask about your stuff". On submit: in parallel search Drive (`fullText contains` the 2–3 key words; pageSize 5), Gmail (search_threads with the key words, pageSize 5, SUMMARY view), local tasks and money entries (simple text match); show the found sources as a list immediately; then Claude answers using ONLY those sources (titles, snippets; for the top Drive file read_file_content capped at 6000 chars) with numbered citations [1] that map to the listed sources (links via PA.safeUrl). Key words are extracted locally (stopword filter), not by Claude. Recent questions kept in prefs `ask.recent` (max 10, no answers stored). Example chips for empty state. Never sends anything; read-only.
7. **core.js / app.css / index.html**: the API and CSS above, the schema, toast placement, modal Close, focus ring for inputs in Money, and `ask.js` script tag.

# Release 6, phase 2 (Shell squad) — chrome API and tokens. Owner of this file: Shell (app.css, core.js chrome, commands.js, settings.js, index.html).

## Header and chrome
- Phone: ONE row, at most 64px (`#top`). Left: `#brand` (h1). Right: `.tools` = `#sync-btn` (dot only; the label "Not saved" and a danger style show only in state `error`), `#settings-btn`, `#more-btn`. No clock on the phone (`#clock` shows only in the wide sidebar).
- `#more-btn` opens `#more-menu`: `#trust-btn` ("Activity and data") and `#sound-btn` ("Sounds", `aria-pressed`). Tests: click `#more-btn` first. Escape closes it and returns focus to the button. Do not add buttons to the header; put rare actions in your own tab's menu.
- The sheet formerly called Trust centre is "Activity and data" (`PA.activity.open()`). The Quick add sheet was "Command bar" (`.cb-fab`, aria-label "Quick add", Ctrl+K).
- `PA.paintSound()` repaints the Sounds menu item (settings.js calls it).

## Quick add and the + button
- 52px round button at `bottom: var(--bar) + 12px`; hidden on the Ask tab and while a sheet is open; tucks away while scrolling down.
- `#views` bottom padding is `var(--bar) + 96px` on the phone and 104px on wide screens, so the last element of every tab clears the button. Do not add your own fixed bottom bars; if you need sticky actions, keep them inside the 96px.
- Overnight events: an event whose end time is at or before its start ends the next day (`endDate`). Closing the sheet returns focus to the opener, else the selected tab.

## Badges
- `badge()` may return a number (red count: use ONLY for something the person must act on, such as overdue tasks or bills due), `{n, info:true}` (small accent dot, no number: for "FYI" counts), or null. The Calendar tab is treated as info.

## Tokens (app.css; names unchanged, values changed)
- Radii: `--r3`/`--r-card` 20px (cards, sheets), `--r2`/`--r-ctl` 14px (inputs, controls), `--r1` 10px (small), `--r-pill` 999px (chips, buttons, FAB, tab pills). Use these three; do not invent new radii.
- Section fills are darkened so white text reaches 4.5:1: `--sun #c2410c`, `--blue #3560e6`, `--teal #0b7f73`, `--rose #d6304f`, `--green #15803d`, `--indigo #5a5fe0`; every `--*-on` is `#fff` (flow r6-shell checks this). Use `var(--con)` on `var(--c)` fills. Text on tints still uses the `-x` variants.
- `.chip`, `.seg`, `.tag`, `.card`, `.list` are unchanged. `#tabs .dot.info` is the informational dot.
- `#views` has `overflow-x:clip` as a safety net, so nothing can make a tab scroll sideways; still build rows to wrap at 195px (200% zoom), because clipped content is lost content. At 300px wide and under the tab bar scrolls sideways instead of squeezing.

## Settings and setup
- Settings sheet: swatches show the chosen name below them; the banner shows only until setup is done; "Replay setup" (not welcome). Closing the setup sheet any way other than Done restores the saved accent.
