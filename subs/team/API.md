# Subscriptions: API for the screen squads (foundation squad)

Everything lives on `window.PA`, built by `core.js` (copied from `../assistant/core.js`; the store/sync code is unchanged).
Script order (index.html): `core.js, icons.js, sounds.js, fx.js, overview.js, list.js, find.js, insights.js`, then `PA.start()`.
Each screen owns exactly one file. Do not edit `core.js`, `app.css`, `index.html` or the tests' shared harness parts. Ask the Lead instead.
Safety rules: see `CONTRACT.md`. They are not repeated here, but every one applies.

## Screen module
```js
{ 'use strict';
  PA.register({
    id: 'overview' | 'list' | 'find' | 'insights', label, order: 10 | 20 | 30 | 40,
    mount(el) {},                 // build once; subscribe here: PA.store.on('subs', render)
    show() {},                    // optional; runs every time the tab opens. No connector calls here (CONTRACT: user action only)
    badge() { return null; },     // optional: number (red, act on it) | {n, info:true} (dot) | null
  });
}
```
- `PA.go(id)` switches tabs (hash routing: `#find`). `PA.isActive(id)` tells you whether a tab is showing.
- `PA.lazy(id, render)` returns `fn`. `fn()` renders now if the tab is showing; otherwise it renders when the tab is next opened. `fn.now()` always renders now.
- `PA.refreshBadges()`: call it after your badge count changes.
- Tab icons: overview=`home`, list=`list`, find=`search`, insights=`pie`. Every view gets `--c/--ct/--cx/--con` = violet.
- A settings gear shows in the header only if a module defines `PA.settings = {open()}` before `PA.start()` runs.

## DOM and UI
- `PA.h(tag, props, ...children)`
  - props: `class`, `text`, `for`, `attrs:{}`, `onclick` (etc.) and DOM properties.
  - `href`/`src` only pass through `PA.safeUrl`, or `#`/`mailto:`.
  - `innerHTML`, `outerHTML`, `srcdoc` and `insertAdjacentHTML` throw.
  - String children become text.
- `PA.safeUrl(u)` returns the trimmed URL when it starts with `https://`, otherwise `null`.
- `PA.esc(s)`, `PA.uid()`, `PA.debounce(fn, ms)` (has `.cancel()`).
- `PA.toast(msg, {action:{label, onClick}}?)`
- `PA.modal(...nodes)` returns `{close, body, onclose}`.
  - Put an `h2`/`h3` first: it gets a sticky head and a Close button.
  - Only one modal is open at a time. Focus is trapped while open and goes back to the opener on close.
- `await PA.confirm(text, okLabel)` returns `true` or `false`.
  - Write confirms: create_draft must show the recipient, the subject and "It will not be sent". create_event must show the title, date and time.
- `PA.menuKeys(menuEl, close)` and `PA.menuFocusFirst(menuEl)`: keyboard support for popup menus.
- `PA.ring(value0to1, {size, label})`: an SVG progress ring.
- `PA.icon(name, size = 20)` returns an SVG.
  - Icons copied from the assistant: `home list search pie repeat bell calendar calendar-plus mail check check-circle plus x edit trash chevron-* more alert info star tag link arrow-up-right refresh undo trend-up trend-down eye-off coins wallet receipt sparkle clock filter settings file user` …
  - New icons: `credit-card scissors chart gift hourglass mail-search pause piggy-bank copy play note grid cloud heart gamepad bag fork book signal`.
  - `PA.icons` lists every name.
- `PA.sound(name)` plays one of: `tap tick toggle add complete allDone undo delete open close error notify send coin spend event ready`. Also `PA.sound.enabled()`, `PA.sound.set(on)` and `PA.haptic(kind)`.
- `PA.fx.confetti(o)`, `burst(el)`, `shake(el)`, `pop(el)`, `countUp(el, from, to, ms, fmt)`, `stagger(container)`. All of them respect reduced motion.
- `PA.on(ev, fn)` returns an unsubscribe function. `PA.emit(ev, data)`.
  - Core events: `route` (id), `store:mode`, `store:sync`, `store:synced` (list name), `store:error`, `activity`.
  - Suggested squad events (agree with the Lead): `subs:open` (id) asks list.js to open the detail sheet; `scan:done` ({added}) from find.js.

## CSS (app.css, Daylight classes)
- `.head` (h2 + p, `.row` of buttons), `.grid`, `.card`, `.list > li` (with `.grow`), `.big`, `.accent`, `.muted`, `.small`, `.note`, `.tag` / `.tag.red`, `.chip`, `.seg` (buttons with `aria-pressed`), `.meter > i` (`.red`), `.empty`, `.err`, `.spin`, `.skeleton`, `.ai`, `.ring`, `.ic`, `.stack-v`, `.row`, `.sheet-head`.
- Buttons: `button.primary`, `button.ghost`, `button.danger`, `button.icon`.
- Tokens:
  - `--violet / --violet-t / --violet-x / --violet-on` (this is also `--c/--ct/--cx/--con`).
  - `--warnx / --warnt`, `--danger / --dangerx / --dangert`, `--green-x`.
  - Radii: `--r1/--r2/--r3`, `--r-pill`.
- Category colours: `var(--cat-<slug>-x)` (text, icons, bars) and `var(--cat-<slug>-t)` (tint). Get the slug with `PA.subs.catSlug(category)`. Values are in `team/design.md`.
- Add no global CSS. Use inline `style` only, and keep it minimal.

## Dates and money (local time only)
- `PA.today()` returns local `'YYYY-MM-DD'`. Never use `toISOString()` for a day.
- `PA.dateStr(d)`, `PA.parseDate(s)`, `PA.addDays(s, n)`, `PA.fmtDate(s)` ('Fri, Dec 18'), `PA.fmtTime(d)`.
- `PA.date`:
  - `isYmd(s)`, `parseYmd(s)` (returns null when invalid), `dayDiff(a, b)` (b − a in days), `addDays`, `ym`, `dim(ym)`, `ymd`, `today`, `isToday`, `hm`, `fmtHM`, `DAY_MS`.
- `PA.money(dollars, cur)`, `PA.money.cents(str)` (returns cents or null), `PA.money.parse(str)` and `PA.money.fmt(n, {short})` are dollar-based helpers kept from the assistant. For subscriptions use `PA.subs.fmt` and `PA.subs.parseAmount`.

## Text (untrusted data)
- `PA.text.clean(s, max = 2000)` returns one line of display-safe text:
  - decodes `&amp; &#39; &#NN; &#xNN;` (as text, never markup);
  - applies NFKC;
  - drops zero-width and preheader padding (U+034F, U+200B–D, U+2060, U+FEFF, U+00AD) and bidi overrides;
  - removes control characters, collapses whitespace and caps the length.
  - Use it for every snippet, subject and display name.
- `PA.text.redact(s, max = 20000)` masks personal details and keeps line breaks. Run it on every email body before it goes into a prompt. Never store raw bodies.
  - `BILLED TO / Bill to / Ship to / Billing address … ` → `BILLED TO [address]`, up to the next `|` or line end.
  - Email addresses → `[email]`.
  - Card numbers (13–19 digits, or 4-4-4-4) → `[card]`.
  - `ending in 1234`, `Visa •••• 4242`, `Visa-4242`, `MasterCard ....5555`, `Payment method - Visa 1234`, `Credit Card: 1234` → `####`.
  - Phone numbers (`+1 415-555-0134`, `(555) 010-4477`) → `[phone]`.
  - Street lines (`123 Example Street …`), `City, ST 12345` and `PO Box` → `[address]`.
  - Kept: prices, dates, `Renews <date>` lines, order ids such as `SOP.3312-…..6` and `112-3344556-7788990`.
- `PA.text.fold(s)` returns lower case after NFKC, with Cyrillic and Greek look-alike letters swapped for Latin ones (`Nеtflix` with a Cyrillic е becomes `netflix`). Use it for comparing only. Show the original text with textContent.

## PA.subs (pure helpers: no DOM, no writes)
Constants: `PA.subs.CATEGORIES` (12, in contract order), `CYCLES` `['weekly','monthly','quarterly','yearly']`, `STATUSES` `['active','trial','paused','cancelled']`, `CANCEL_SOURCES` `['curated','email','user']`, `USAGES` `['often','sometimes','rarely']`, `MAX_CENTS` 99999999.

### `PA.subs.newSub(fields)` → `{ok, sub, errors}`
Validates every contract field. When `ok` is true, `sub` is the clean record for `PA.store.put('subs', sub)`. Otherwise `sub` is null, and `errors` maps each bad field to a sentence the user can read.

Required fields:
- `name`: cleaned and capped at 60; must not be empty.
- `amount`: a **number** of integer cents (rounded), > 0 and < 100000000. A string is refused: use `parseAmount` first.
- `cycle`: one of `CYCLES`.
- `nextDate`: a real `YYYY-MM-DD`.

Checked when present (each failure gives an error):
- `currency`: default `'USD'`; upper-cased; must be a valid ISO 4217 code.
- `startDate`: `''` or a real date.
- `status`: default `'active'`.
- `trialEnd`: `''` or a real date. **Required when the status is `'trial'`.**
- `cancelUrl`: `''` or an https URL (no credentials). It is normalised with `new URL().href`.

Coerced silently:
- `vendor`: `vendorKey(vendor || name)`.
- `category`: matched case-insensitively; anything else becomes `'Other'`.
- `cancelSource`: one of `CANCEL_SOURCES`. If `cancelUrl` is set and the source is missing, it becomes `'user'`. Without `cancelUrl` it is `''`.
- `notes`: multi-line, capped at 500.
- `sourceThreadIds`: id-like strings only (`[A-Za-z0-9_-]`), de-duplicated, first 10 kept.
- `priceHistory`: valid `{date, amount}` entries only, sorted by date, last 24 kept.
- `usage`: one of `USAGES`, otherwise `''`.
- `calendarEventId`: a string capped at 200.
- `cancelledAt`: a real date, or today when the status is `'cancelled'`, otherwise `''`.

Other notes:
- Unknown keys are dropped. `id` and `created` are kept if you pass them, so `newSub({...old, ...edits})` works for edits.
- With Claude output in dollars: `newSub({...item, amount: Math.round(item.amount * 100)})`.

### Other helpers
- `PA.subs.parseAmount(text)` → `{c}` or `{err}`.
  - Accepts `'12.50'`, `'$1,250.75'`, `'US$ 9.99'` and `'€12,50'` (decimal comma).
  - Refuses negatives, words and amounts ≥ 1,000,000.00.
- `PA.subs.monthly(sub)` returns cents per month:
  - weekly: `amount×52/12`;
  - monthly: `amount`;
  - quarterly: `amount/3`;
  - yearly: `amount/12`.
  - Rounding: `Math.round` once per sub. A bad amount gives 0; an unknown cycle is treated as monthly.
- `PA.subs.yearly(sub)` returns cents per year: weekly ×52, monthly ×12, quarterly ×4, yearly ×1. These are exact.
- `PA.subs.totals(subs, {currency}?)` → `{currency, monthly, yearly, count, active, trial, other:[{currency, monthly, yearly, count}]}`.
  - Only `active` and `trial` subs count.
  - Totals are sums of the per-sub values, so `monthly×12` can differ from `yearly` by rounding. Show yearly from `yearly`.
  - The currency defaults to `settings().currency`. Subs in other currencies are summed apart in `other` and never converted.
- Renewal dates. The series is `nextDate + k cycles` (k ≥ 0).
  - `PA.subs.nextOnOrAfter(sub, ymd = today)` → the first date ≥ ymd (`''` if `nextDate` is invalid).
  - `PA.subs.nextAfter(sub, ymd = today)` → the first date > ymd.
  - `PA.subs.dates(sub, from, to)` → every date in [from, to], at most 400.
  - Month cycles keep the anchor day and clamp it in short months: Jan 31 → Feb 28 (Feb 29 in leap years) → Mar 31. A yearly Feb 29 → Feb 28 → … → Feb 29.
  - Anchor day: `nextDate`'s day, or `startDate`'s day when `nextDate` sits on a clamped month end.
- `PA.subs.roll(sub, today?)` returns a copy with `nextDate` moved to `nextOnOrAfter(today)`. If `startDate` was empty, it is set to the old `nextDate` so the anchor survives. Save the result if you roll.
- `PA.subs.upcoming(subs, days = 30, from = today, {once}?)` → `[{sub, date, inDays, kind:'renewal'|'trial-end'}]`.
  - The window is [from, from+days], sorted by date; `trial-end` comes first on the same day.
  - Active subs give every renewal in the window, or only the first with `{once:true}`.
  - Trial subs give only their `trialEnd`. Paused and cancelled subs give nothing.
- `PA.subs.vendorKey(x)` returns a matching key (≤ 60 chars, `[a-z0-9]`), or `''`.
  - Input can be a name, domain, email, `"Name <a@b.c>"` or URL.
  - Domains reduce to the registrable label: `info@mailer.netflix.com` → `netflix`, `bbc.co.uk` → `bbc`.
  - Names drop corporate and plan words (inc, llc, premium, plus, subscription, membership…) and join the rest: `Spotify Premium` → `spotify`, `Apple Music` → `applemusic`, `Disney+` → `disney`.
  - Text is NFKC-normalised and confusable-folded.
  - Note (gmail-study §5): App Store, Google Play and Stripe mail must **not** be keyed on the sender. Key them on the product name, the Play order base, or `acct_<id>`.
- `PA.subs.fmt(cents, currency = 'USD', {short}?)` → `'$15.99'` (Intl, user locale). `short` drops `.00`. An invalid currency falls back to USD.
- `PA.subs.cycleLabel(c)` → `Weekly | Monthly | Every 3 months | Yearly`. `PA.subs.per(c)` → `/wk | /mo | /qtr | /yr`. `PA.subs.catSlug(cat)` → `'cloud-storage'` and so on.
- `PA.subs.priceChange(sub)` → `{from, to, diff, pct (1 decimal), date}` for the newest change in `priceHistory`, or `null`.
- `PA.subs.settings()` → `{currency:'USD', remindDays:3, monthlyBudget:0 (cents)}`. It reads pref `settings`, validates it and fills defaults. To write, use `PA.store.setPref('settings', {...PA.store.pref('settings'), ...changes})`, because `sound` lives there too.

## Store
- Lists:
  - `subs`: one record per subscription (CONTRACT data model).
  - `prefs`, with keys `settings` and `scan` (`{lastScan, dismissed:[vendor keys]}`).
- The local mirror is `localStorage['subs:<list>']`. The cloud copy is `data/users/<id>/lists/<list>/<id>`.
- `PA.store.on(name, fn)` returns an unsubscribe function. Subscribe once, in `mount`. It also fires on the first cloud load.
- `PA.store.all(name)` returns copies sorted by `created`. Reads coerce types: strings, numbers, arrays.
- `PA.store.get(name, id)`, `PA.store.put(name, obj)` (returns the saved copy with `id/created/updated`), `PA.store.del(name, id)`, `PA.store.clear(name)`.
- `PA.store.pref(key)` returns `{}` when unset. `PA.store.setPref(key, obj)` **replaces** the whole object, so spread the old one first.
- `PA.store.mode` (`'cloud'|'local'`), `PA.store.ready` (await it for the mode), `PA.store.ready('subs')` (waits for the first cloud snapshot; gate automatic writes on it), `PA.store.isSynced(n)`, `PA.store.syncState()`, `PA.store.unsaved()`.
- Never write sample or starter data on load.

## Connectors: `await PA.mcp.call(server, tool, input)`
- Returns the JSON payload, or rejects with `{code, message, server}`. Show errors with `PA.mcp.errText(e, 'Gmail')` in the affected section, and offer a Try again button. Never retry automatically.
- Every call is logged in Activity and data.

**Gmail** (server `'Gmail'`): `search_threads`, `get_thread`, `create_draft`. Never send.
- `search_threads {query, pageSize ≤ 50, pageToken?, view:'THREAD_VIEW_SUMMARY'}` → `{threads:[{id, messageCount, viewUrl, messages:[{id, threadId, subject, snippet?, sender, date (ISO UTC), labelIds:[…'CATEGORY_UPDATES'], addressDisplayNames:[{displayName, emailAddress}], toRecipients}]}], nextPageToken?, resultCountEstimate}`.
  - No results is `{}`.
  - `snippet` can be **missing**, and it is entity-encoded and padded: always pass it through `PA.text.clean`.
  - `resultCountEstimate` is unreliable. Never show it.
- `get_thread {threadId, messageFormat:'PLAIN_TEXT'}` → `{id, viewUrl, messages:[{…, plaintextBody}]}`. Run `PA.text.redact` on the body before any prompt.
- `create_draft {to:[email], subject, body}` → `{id, threadId, viewUrl}`. Only after a click and a `PA.confirm`.

**Google Calendar** (server `'Google Calendar'`): `list_events`, `create_event`.
- `list_events {startTime, endTime}` (local `YYYY-MM-DDTHH:MM:SS`) → `{timeZone, events:[{id, summary, start:{dateTime, timeZone}|{date}, end, htmlLink, status}]}`. An empty result is `{}`.
- `create_event {summary, startTime, endTime, description?, allDay?}` → the event. Only after a click and a `PA.confirm`.

## Claude: `PA.ai`
- `await PA.ai.available()`: hide the AI buttons when it is false.
- `await PA.ai.ask(prompt, {onText, tier})` → text.
- `await PA.ai.json(prompt)` → the parsed value. Validate and cap it yourself, for example through `PA.subs.newSub`.
- `PA.ai.errText(e)`.
- Untrusted text goes inside a tag such as `<emails>` + `PA.ai.data(text)` + `PA.ai.DATA_NOTE`. Only call Claude from a click.
- The mock answers any prompt containing `"subscriptions"` with `{subscriptions:[{threadId, name, vendor, amount (dollars), currency, cycle, nextDate, category, status, trialEnd, confidence, priceChange?}]}`, with 9 items, one of them invalid. Use that shape, or override it per test with `__mockJsonNext`.

## Activity and data
`PA.activity.open()` (in the More menu), `.list()`, `.log(e)` (core logs connector and Claude calls itself), `.exportData()` and `.wipe()`.

## Tests
- `node test/smoke.js` covers 390×844 and 1280×800, light and dark, mock/nocaps/plain.
  - It checks every tab: a heading, no undefined/NaN, no overflow, named buttons, no console errors, and no connector or Claude calls at load or on a tour.
  - Screenshots go to `test/shots/`.
- `node test/flows.js` (`FLOWS=core,safety` to pick flows).
  - Add your flow as an `async function name(ctx)` and register it in `ALL`.
  - Helpers: `ctx.openApp(mock = true)` → `{page, sink}`; `check(F, name, cond, detail)`; `step`; `until(fn, ms)`.
- Mock hooks:
  - `window.__mockCalls` `[{server, tool, input, t}]` and `__mockPrompts`.
  - `__mockFail = 'code'` fails every connector call. `__mockFailPlan = [{server?, tool, code, after, times}]` fails selected calls.
  - `__mockAiFail = 'code'`, and one-shot `__mockJsonNext` / `__mockTextNext`.
  - `__mockDbFail = 'code'`, `__mockNoCaps = true`, `__mockDb`, `__mockThreads` (all fake thread ids).
- Fake mail (all invented), covering gmail-study §4–8:
  - Vendor receipts: Netflix, Spotify (receipt + price-change notice), Adobe annual renewal.
  - Trials: Headspace (in CATEGORY_PROMOTIONS) and Duolingo ("Total: Free").
  - Hulu cancellation.
  - Not subscriptions: newsletter (with an XSS probe), Amazon order, warehouse receipt (no snippet), Klarna "payment 2 of 4".
  - App Store receipt: doubled body, iCloud+ and Apple Music `Renews` lines plus an In-App Purchase line, and fake name, address and card for redaction.
  - App Store intro offer.
  - Google Play: weekly receipts with `SOP.<base>..4/5/6`, a price-change notice, and an intro "$1.99/month for 3 months, then $9.99/month".
  - Stripe: receipt and upcoming notice from `+acct_1FakeInkwell42`, amount only in the body.
  - Stripe payment declined, twice (still active).
  - Peakform "membership has ended".
- Query support: `search_threads` honours `from:(a OR b)`, `subject:(…)`, `category:`/`-category:`, `-word`, `"phrases"`, AND between groups, `pageSize` and `pageToken`. `in:sent` returns `{}`.
