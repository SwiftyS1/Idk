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
