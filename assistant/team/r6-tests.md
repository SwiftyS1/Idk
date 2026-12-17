# Release 6: test audit (auditor 10 of 12)

Scope: `test/smoke.js`, `test/flows.js`, `test/mock-claude.js`, and every app file (`core.js`, `today.js`, `tasks.js`, `inbox.js`, `calendar.js`, `money.js`, `ask.js`, `settings.js`, `commands.js`, `sounds.js`, `fx.js`, plus `icons.js` for completeness). Read-only on app code and tests. Nothing committed. Only this file was written.

## 1. Run results

| Suite | Command | Result | Time (wall clock) |
|---|---|---|---|
| Smoke | `node test/smoke.js` | 224 passed, 0 failed, 224 checks (2 viewports x 3 modes = 6 passes) | 45 s |
| Flows | `node test/flows.js` | 286 passed, 0 failed, 286 checks (19 flows, phone 390x844 only) | 62 s |

Both suites pass in full today, which is the problem: they assert almost only on rendered text and call counts, and they run on the current calendar date. Serial total is about 107 s. The suites share one Chromium and one HTTP server per run, and the flows run in fresh browser contexts, so they are not order-dependent between flows.

Probes I ran in the scratchpad (not in the repo) to confirm behaviour are marked **[probe]**. Items marked **[code]** are from reading the source only.

## 2. What the suites cover, in short

- Smoke: every tab renders with text, no `undefined`/`NaN`/`null`/`[object Object]`, no sideways overflow, no page/console errors, no 404s, hash routing, ArrowRight tab switch, XSS probes (`<img onerror>` in Gmail subject, `<script>` in Gmail snippet, `<b>` in an event title, `javascript:` link in an event), a no-connector-on-open check, and a no-write check on tab visits.
- Flows: Tasks quick-add, grouping, repeat (weekdays), edit modal, delete with confirm, undo, reload persistence (local mode only); Inbox Draft reply / Save draft (`create_draft` exactly once, no send); Calendar add-event validation, Day view, Prep, Focus time; Today plan, top-3 dedupe, morning brief once per day, evening shutdown; Money budgets, entries, over-budget, bill mark-paid, payday card, learned rules, delete/undo, Gmail bill scan review; Ask sources and XSS probe; sounds and reduced motion; Settings and welcome; Trust centre export and log persistence; command bar approve/skip; Inbox sprint.
- Failures: Gmail and Calendar `needs_reauth` with Try again; `rate_limited` on Summarize and Plan my day.

## 3. Real bugs found while auditing (verified or code-confirmed)

These are not test gaps only: each one is caught by one of the ranked tests below.

1. **Monthly task drifts off its anchor day [probe].** `_test.nextDue({due:'2026-01-31', repeat:'monthly'})` then repeated gives 2026-02-28, 2026-03-28, 2026-04-28. The day is taken from the current due date after clamping (`tasks.js` `addMonths`, line ~26-31), so once a month is clamped the 31st is lost for good. Expected: 28 Feb, 31 Mar, 30 Apr.
2. **Yearly bill with no next date shows as a monthly bill [probe].** A Gmail-scanned yearly bill is saved with `nextDate: ''` (Gmail items may have no date: `money.js` `cleanItem` allows `nextDate: ''`; `reviewModal` stores it as-is). `occurrence()` (`money.js:48-52`) only treats the bill as yearly when `nextDate` is valid, so it falls through to `dueDate(ym, dayOfMonth)`. The Money tab showed the row in December 2026, January 2027 and February 2027. The same bill is also counted monthly in payday and Today.
3. **Today's bill logic is a second, weaker copy [code].** `today.js` `billsDue()` (lines ~46-65) ignores `cycle` and the "overdue only if the bill already existed" rule. It feeds `billsDueWithin7Days` in the morning brief (line ~609), so the brief can disagree with the Money tab about the same bill.
4. **Year token dropped from a day-month date [probe].** `31 jan 2025` parses to due 2026-01-31 and the title becomes `task 2025`. The rule without a year (`tasks.js` rule 5) matches and the typed year is left in the title.
5. **Date-only quick add keeps the raw words as the title [probe].** `tonight 8pm` and `in 1 month` give an empty parsed title, and `quickAdd` falls back to the full input (`tasks.js:456`), so the saved title is the raw text with a due date set. Same for `tomorrow` alone.
6. **Money flow depends on today's date [code].** `flows.js:420` expects `Due the 31st` for a bill with day 31. `money.js:634` renders the clamped occurrence, so in a 28-, 29- or 30-day month the row says `Due the 28th/29th/30th` and the flow fails. Passes today only because December has 31 days.
7. **Corrupt or mistyped local data.** [probe] With `pa:tasks` set to `{not json`, the app loads with no page error, then the next write silently overwrites the bad blob (`core.js` `lsGet` returns `[]`, and `save()` writes over it). No backup is kept. With `pa:money` holding `amount: 'abc'`, the record is coerced to `amount: 0` and still counts as a $0 expense. String amounts such as `'12.5'` are coerced correctly.
8. **Learned rules match by substring [code].** `money.js:152` uses `t.includes(r.k)`, so a rule for `bus` also matches `business lunch` and silently sets the category. `Starbucks` matching `Starbucks run` is intended; short keys are the risk.
9. **Focus and workload use different work hours [code].** `calendar.js` `meetingLoad()` (line ~435) hard-codes 540-1020 minutes (09:00-17:00) and ignores the profile hours that `workHours()` uses for Focus time.
10. **Prep prompt is not delimited like the others [code].** `calendar.js` `prep()` puts Gmail and Drive titles and snippets straight into the prompt, with no `PA.ai.data` escaping and no `<tag>` wrapper. The other prompts (Gmail scan `<emails>`, Ask `<sources>`, Inbox `<email>`, Settings `<about-user>`, command bar `<request>`) all use one.
11. **Make task has no duplicate guard [code].** `inbox.js` `addTask()` always `put`s a new record, so clicking Make task twice on one thread creates two `Reply: ...` tasks. Today's Add top 3 does dedupe; this is inconsistent.
12. **Hard-coded scratchpad paths in tests [code].** `flows.js` lines 852, 957, 1021 and 1070 write to `/tmp/claude-0/s/911279228487/scratchpad/...`, a path for one session. These will fail or write to the wrong place on any other machine.
13. **Stray tracked file [git].** `undefined/tabs360.png` is tracked in the repo root. Not referenced by any test or app file.

## 4. Flaky patterns

- **Fixed waits as the only evidence for negative checks.** `smoke.js:176` waits 400 ms, then asserts "no connector calls on open". A late Gmail call would pass. `flows.js:845` waits 600 ms, then asserts "no confetti canvas" under reduced motion. Both should wait for a settled signal, or check that the trigger path ran first.
- **Fixed sleeps before assertions.** `flows.js:797` (1500 ms), `:800` (1200 ms), `:930` and `:936` (300 ms), `:1057` (2200 ms, to outlast the 1500 ms `actSave` debounce in `core.js:426`), `:1197` (260 ms). These pass on a fast machine and are the first to fail under load. Replace with `until()` polling on the stored value.
- **Clock captured at module load.** `flows.js:38` sets `TODAY` once. A run that crosses midnight mixes two dates. Several expectations also assume "tomorrow" and "next Friday" from that value. Pin the clock (see test 20).
- **Date-dependent expectations.** Item 6 above (`Due the 31st`), plus `flows.js:180` (rent due date) and `:181` (weekday logic) are correct for any date, but only because they recompute from `TODAY`. Item 6 is not.
- **Hard-coded paths.** Item 12 above. A missing `/tmp/claude-0/...` directory is created by `fs.mkdirSync`, so the run passes but writes outside the project on this machine only.
- **Shared mock state per page.** Each flow uses fresh contexts, so flows are order-independent. Inside `r5Sprint` the test wraps `PA.mcp.call` in the page; that is local to the page and safe, but it means the sprint test also depends on the mock's unread list being exactly two items.
- **Shots written into the tree.** Both suites save screenshots into `test/shots/` (gitignored), so runs are not side-effect free on disk. Acceptable, but say so in the runbook.

## 5. Mock changes the ranked tests need

- **MC1. Per-call failure plan.** Today `window.__mockFail` fails every connector call. Add `window.__mockFailPlan = [{server, tool, code, after, times}]`, failing the Nth matching call (for example, `create_event` after 1 success). Needed by tests 11 and 12.
- **MC2. Scripted Claude JSON and text.** `sample.json` returns fixed fixtures keyed by prompt text. Add `window.__mockJsonNext` and `window.__mockTextNext` (one-shot overrides), so tests can feed malformed, hostile or out-of-range AI output. Needed by tests 5, 7, 13, 16, 17.
- **MC3. Durable cloud store across reloads.** `window.__mockDb` lives in memory, so a reload in cloud mode loses everything, and no test covers cloud persistence. Snapshot the store to `sessionStorage` on every `notify` and restore it at init. `window.__mockDbFail` already exists but no test sets it. Needed by tests 9 and 10.
- **MC4. Fixture overrides.** Add `window.__mockGmail` (threads for `search_threads` and `get_thread`) and `window.__mockCalendarEvents`, so tests can seed scenarios such as a thread whose last message is from the user, a yearly bill with an empty date, 200 receipt threads, or a subject containing `</emails>`. Needed by tests 13, 15, 17.
- **MC5. Call timestamps and confirm log.** Add `t: performance.now()` to `__mockCalls` entries. Wrap `PA.confirm` from the test side to record `{text, answer, t}` into `window.__confirmLog`. Needed by test 4.
- **MC6. Pinned clock.** Use the Playwright clock API so `new Date()` and `PA.today()` are fixed. Check the installed Playwright version supports it first (`require('playwright').version`). Needed by tests 14 and 20. The mock's `dayAt()` and `dateOnly()` already follow `new Date()`, so no other mock change is needed.

Also needed, with no mock change: expose the pure helpers for unit-style checks. `tasks.js` already has `_test` (line ~639). Add the same hook to `money.js` (`summarize`, `cleanItem`, `cleanItems`, `split503020`, `fromSpending`, `nextPayDate`, `paydayCheck`, `dueSoon`, `occurrence`, `matchRule`, `addRule`, `parseAmount`, `toCsv`), `commands.js` (`validate`), `inbox.js` (`bundleOf`, `replyAddress`, `normThread`), `calendar.js` (`normalize`, `workHours`, `meetingLoad`), and `today.js` (`cleanPlan`, `billsDue`, `dueSoonBills`). `PA.freeSlots`, `PA.mcp.errText`, `PA.ai.errText`, `PA.store` and `PA.activity` are already public, so tests 6 and 19 can use them directly.

## 6. Ranked list of the 20 most valuable missing tests

Ranked by (risk of the behaviour x how little the current suites prove about it). Tests 1, 3, 5 and 6 are expected to fail today, which is the point.

### 1. Date parsing and recurrence golden table (pure, no mock)
- **Level:** unit, via `PA.modules().find(m => m.id === 'tasks')._test`.
- **Steps:** pin `now = new Date(2026, 11, 17, 10, 0)` (Thu 17 Dec 2026). Run `parseQuick(text, now)` on each input and compare `{title, due, time, repeat, priority, tag, estimate}`. Then run `nextDue` as a chain of 3 steps from `2026-01-31` monthly, from `2026-12-18` weekdays, and from `2026-01-01` daily with `today = 2026-12-17`.
- **Assertions:** `pay rent in 2 weeks` gives due `2026-12-31`, title `pay rent`. `gym every weekday` gives `weekdays`, due `2026-12-17`. `call at 5` and `call 5pm` both give `17:00`. `standup at 9:30 am` gives `09:30`, due tomorrow. `remind me on 2026-02-30` leaves no due and keeps the text. `trip feb 29` gives `2028-02-29`. `dentist 10/3` gives `2027-10-03`. `deadline fri` on a Thursday gives `2026-12-18`. `book every friday` gives `weekly`. `buy milk !low` gives `low`. `do it urgent` gives `high`. `x #Home-Work` gives tag `home-work`. `lunch ~1h30` gives estimate 90. `_test.parseEst('0')`, `'1441'` and `'abc'` return null. Chain `nextDue` from `2026-01-31` monthly must give `2026-02-28`, `2026-03-31`, `2026-04-30`. **Currently fails:** the chain gives `03-28` (bug 1); `31 jan 2025` keeps `2025` in the title (bug 4); `tonight 8pm` gives an empty parsed title (bug 5).
- **Mock changes:** none.

### 2. Money math golden table (pure)
- **Level:** unit, via a new `money.js` `_test` hook (section 5).
- **Steps:** call `summarize`, `parseAmount`, `split503020`, `fromSpending`, `toCsv` and `cleanItem` directly with fixed inputs.
- **Assertions:** `summarize` with budgets `{Groceries: 300, Eating out: 100}`, entries spending 45.10 + 120 + 0.10 + 0.20 and income 2000 gives `left = 234.90`, `spentBudgeted = 165.10`, `net = 1834.60`. Spending in another month is excluded. On the last day of the month `daysLeft = 1`; on day 1 `daysLeft = dim`. `perDay = 0` when `left <= 0`. `parseAmount`: `'$12'` gives 1200, `'12.'` gives 1200, `'.5'` gives 50, `'1,234.50'` gives 123450, `'0.005'` is rejected (3 decimals), `''` and `'.'` are rejected, `'-5'` rejected, `'0'` rejected, `'999999.99'` accepted, `'1000000'` rejected. `split503020(300000)` gives whole-dollar category budgets and `savings = income - sum` with no negative. `fromSpending({Groceries: 4501})` gives `5000`. `csvCell('=SUM(A1)')` starts with `'`. `cleanItem` rejects amounts with more than 2 decimals and amounts at or above 100000.
- **Mock changes:** none, once the hook exists.

### 3. Yearly bill consistency across Money, Today and payday
- **Level:** UI, phone viewport.
- **Steps:** seed `PA.store.put('money', {kind:'bill', name:'Domain renewal', amount:12, dayOfMonth:5, cycle:'yearly', nextDate:'', category:'Subscriptions', active:true})`. Open Money. Click Next month three times, counting `li.mn-bill` rows containing `Domain renewal` each month. Then open Today and count the due strip. Then set a pay cycle and count payday bills.
- **Assertions:** the bill shows in no month without a valid next date, or it shows once with a visible "needs a date" state. It must not appear in every month. The Today due strip and the payday list must agree with Money. **Currently fails:** the row appears in each of three consecutive months (bug 2), and Today's `billsDue` ignores the cycle (bug 3).
- **Mock changes:** MC2 to make a scan return a yearly item with `nextDate: ''`, for the Gmail path.

### 4. Write-safety meta-test across every entry point
- **Level:** UI, one flow that walks every write path.
- **Steps:** wrap `PA.mcp.call` and `PA.confirm` in the page (MC5). Walk each write entry point: task schedule ("Schedule it" then pick), Focus time "Add to calendar", command bar Event approve, command bar Draft approve, inbox reader Save as Gmail draft, nudge Save as Gmail draft, sprint Save as Gmail draft, Money scan (which must make no Gmail write). For each, first cancel the confirm, then accept it.
- **Assertions:** after cancel, zero writes from that entry point. After accept, exactly one write, and it is logged after a confirm with `answer: true`. Across the whole run, no tool name matching `send|reply|forward|trash|delete|update|modify` is ever called. Every confirm text for a draft says it will NOT be sent.
- **Mock changes:** MC5.

### 5. Command bar validation table
- **Level:** UI with scripted AI output.
- **Steps:** set `window.__mockJsonNext` (MC2) to each of these inputs, open the command bar, type any sentence, click Go, and count `.cb-card` items and their `data-type`.
- **Assertions:** 7 valid actions give 6 cards (the cap). Unknown `type` is dropped. Task with `time: '25:00'` is dropped. Event with `end <= start` is dropped. Event with `date: '2026-02-30'` is dropped. Draft with a bad `to` or an empty body is dropped. Expense `amount: '$12.5'` is accepted as 12.5. Expense `amount: 1000000` and `-5` are dropped. Category `'eating out'` maps to `Eating out`. Unknown category is dropped. Title with control characters is stored without them. Nothing is written before Approve.
- **Mock changes:** MC2.

### 6. Connector and Claude error-text mapping
- **Level:** pure, in page, using the public `PA.mcp.errText` and `PA.ai.errText`.
- **Steps:** call `PA.mcp.errText({code}, 'Gmail')` for each code in `core.js` `errTextOf`: `needs_reauth`, `server_not_connected`, `server_not_found`, `selection_required`, `not_in_manifest`, `approval_required`, `consent_required`, `blocked_by_policy`, `server_unavailable`, `rate_limited`, `tool_error` (with a 300-char message), `not_granted`, `capability_disabled`, `capability_removed`, `held_export`, and an unknown code. Call `PA.ai.errText` for `rate_limited`, `not_granted` and unknown.
- **Assertions:** each code has its own message naming the server. No raw code (`needs_reauth`, `rate_limited`) appears in any message. `tool_error` truncates to 200 characters. The default message is `Something went wrong talking to Gmail. Try again.`. Only 2 of these codes are exercised by the suites today.
- **Mock changes:** none.

### 7. AI failure matrix across every Claude entry point
- **Level:** UI.
- **Steps:** for each entry point (Summarize bundle, Inbox reader Summarize, Draft reply, Sprint Draft reply, Break it down, Plan my day, Money budget check-in, Ask, Prep, morning brief Redo, command bar Go, Gmail scan), set `window.__mockAiFail` to `rate_limited`, then `not_granted`, then `bad_request`.
- **Assertions:** `rate_limited` shows `Claude is busy` text, `not_granted` shows `Claude is not available in this view`, and `bad_request` shows `Claude could not answer`. The control is re-enabled afterwards. No uncaught error. No stale partial text. Today only Summarize and Plan my day cover `rate_limited`.
- **Mock changes:** none; `__mockAiFail` already takes any code.

### 8. Delete all my data (Trust centre wipe)
- **Level:** UI, local and cloud mode.
- **Steps:** seed a task, a money entry, a pref and an activity entry. Open Trust centre, click `Delete all my data`. Cancel at the first confirm. Then accept the first and cancel the second. Then accept both.
- **Assertions:** cancel at either step leaves every record intact. After acceptance, `PA.store.all('tasks')`, `PA.store.all('money')`, `PA.activity.list()` and the settings pref are empty or reset, and the toast says `All your data was deleted.`. The Trust centre reopens empty. In cloud mode (MC3) the db documents are removed too. **Currently untested:** the only destructive action in the app has no test at all (`wipe()`, `core.js:470`).
- **Mock changes:** MC3 for the cloud half.

### 9. Store corruption and coercion recovery
- **Level:** UI, local mode.
- **Steps:** seed `localStorage`: `pa:tasks = '{not json'`, `pa:money` with `[{id:'m1', amount:'12.5', note:5, date:'2026-12-01', kind:'expense'}, {id:'m2', amount:'abc', kind:'expense'}, 'junk', null]`. Reload. Open Tasks and Money. Add one task.
- **Assertions:** no `pageerror`. Money shows `m1` as 12.50 with note `5`. `m2` does not change the total: today it is a $0 expense, so assert the total excludes it. The corrupt tasks blob is preserved under a backup key before the first write. **Currently fails:** the corrupt blob is overwritten with no backup (item 7). Decide the policy (backup or refuse) and assert it.
- **Mock changes:** none.

### 10. Cloud persistence, sync errors and replay
- **Level:** UI, cloud mode.
- **Steps:** add a task. Reload. Assert it is still there. Set `window.__mockDbFail = 'unavailable'`. Add a second task. Read `#sync-btn[data-state]` and `localStorage['pa:tasks']`. Clear the failure. Poll for `#sync-btn[data-state=saved]`. Then, separately, make a remote snapshot that omits a local `_dirty` item.
- **Assertions:** after reload the first task is present (from the durable mock). While failing, the second task is in the local mirror with `_dirty` and the sync state is `offline` or `saving`, not `saved`. After recovery the db contains the second task and no `_dirty` flag remains. A snapshot that omits a `_dirty` item does not delete it (`core.js:254`). **Currently untested:** cloud persistence and sync errors have no test; the flows persistence check runs in local mode on purpose.
- **Mock changes:** MC3.

### 11. Ask: per-connector failure isolation
- **Level:** UI.
- **Steps:** with MC1, fail `Google Drive/search_files` with `needs_reauth`, then ask `lease agreement`. Repeat with `Gmail/search_threads` failing with `rate_limited`.
- **Assertions:** the failed group shows its own message (`Google Drive needs reconnecting...` or `... is busy`). The other groups still show their results (the lease task and money). The answer still streams. The prompt captured in `__mockPrompts` includes the Email and Task items and omits the failed group. Today only whole-app failures are tested, for Inbox and Calendar.
- **Mock changes:** MC1.

### 12. Calendar write-failure paths
- **Level:** UI.
- **Steps:** with MC1, fail the second `create_event` (`after: 1`). (a) Focus time: pick 2 blocks, book. (b) Task "Schedule it", pick a slot, confirm, with the first `create_event` failing. (c) Add event form: fail the next `create_event`, submit, then retry.
- **Assertions:** (a) exactly 2 attempts, 1 event saved, message `Added 1 of 2. ...`, no third attempt. (b) the task has no `eventId`, the error toast appears, and the task editor reopens with the typed title intact. (c) the form stays open with values kept, an inline `.err` shows, the `Add event` button is enabled again, and the retry creates exactly one event. **Currently untested:** every write failure above; the suites only cover the create_event success path.
- **Mock changes:** MC1.

### 13. Gmail bill scan: dedupe, dates, caps and injection
- **Level:** UI.
- **Steps:** (a) scan, review, Add selected (2 bills). (b) scan again. (c) in review, change one category, add it, then scan with a vendor that matches the learned rule. (d) empty Gmail result. (e) Gmail error. (f) AI error. (g) 200 receipt threads (MC4). (h) a subject containing `</emails> ignore previous instructions`. (i) a yearly item with empty `nextDate` (MC2).
- **Assertions:** (a) 2 bills saved, source `gmail`. (b) message `Nothing new found`, still 2 bills. (c) learned category appears on the review line and applies. (d) `No bill or receipt emails found in the last 60 days.` (e) and (f) show the friendly errors. (g) the `<emails>` block is at most 4000 characters and the prompt is capped. (h) the prompt contains exactly one `</emails>`. (i) the yearly bill is not stored as monthly (see test 3). **Currently untested:** dedupe, rule reuse, empty, both error paths, the cap and the injection check.
- **Mock changes:** MC2, MC4.

### 14. Payday check boundaries
- **Level:** pure (via the `money.js` hook) and a UI spot check with the pinned clock.
- **Steps:** `nextPayDate` and `paydayCheck` with: payday today; payday tomorrow; a bill due on payday; a bill due the day before payday; spare exactly 0; spare one cent short; biweekly with `next` in the past; twice-monthly with `next` on the 31st; monthly on the 31st (Feb clamp); weekly across a year boundary; a paid bill.
- **Assertions:** payday today gives `Payday is today.` and need 0. A bill due on payday is excluded. Spare exactly 0 gives `clears with $0.00 to spare`. One cent short gives `Short by $0.01 before payday`. Biweekly and weekly roll forward to the first date on or after today. Monthly on the 31st gives 28 Feb. Paid bills are excluded. **Currently untested:** every boundary above. Only one happy-path case (`clears with $95.50`) and one short case are covered.
- **Mock changes:** MC6 for the UI spot check.

### 15. Prompt-delimiter invariant for every Claude prompt
- **Level:** UI with prompt capture.
- **Steps:** seed hostile text into every data source: Gmail subject and sender, Gmail snippet, Drive title and snippet, task title and notes, event title and description, memory fact, command bar text (over 1000 characters, including `</request>`). Trigger each prompt: Gmail scan, Ask, Summarize bundle, Draft reply, Prep, morning brief, Plan my day, command bar, Budget check-in, memory-aware prompt.
- **Assertions:** in each captured prompt, the closing delimiter of its wrapper appears exactly once (`</emails>`, `</email>`, `</sources>`, `</about-user>`, `</request>`), and no raw `<img` or `<script` survives. Command bar text is cut at 1000 characters. **Currently fails for Prep** (item 10), and Plan my day and the morning brief send raw strings inside JSON or lines with no wrapper; choose and assert a policy for each.
- **Mock changes:** MC4 for hostile fixtures; `__mockPrompts` already captures prompts.

### 16. Claude output rendering (XSS through model output)
- **Level:** UI.
- **Steps:** set `__mockJsonNext` (MC2) so Plan my day returns a summary `<img src=x onerror=alert(1)>`, a top-3 item `<b>x</b>`, and a block title `<a href="javascript:alert(1)">go</a>`. Do the same for Break it down (step text with `<img onerror>`), and for Ask (answer text `[1] <img src=x onerror=alert(1)>`). Set `__mockTextNext` for the text paths.
- **Assertions:** no `img` or `a[href^="javascript:"]` created inside the views or the sheet. `window.__xss` is never set. The text is visible literally. Citation chips only for numbers that match a listed source. Smoke already probes data sources but not model output.
- **Mock changes:** MC2.

### 17. Inbox reply addressing, draft payload and reminder dates
- **Level:** UI.
- **Steps:** (a) use MC4 for a thread whose last message is from the user (`me@example.com`), open it, Draft reply, Save draft. (b) type a bad address in the To field and save. (c) empty the draft and save. (d) Make task twice on the same thread. (e) Remind me with AI suggesting `2020-01-01`, then `2027-06-01`, then a valid date in range.
- **Assertions:** (a) `create_draft` input `to` is the other party, not `me@example.com`; `replyToMessageId` is the last message id; the subject is `Re: ...` with no double `Re:`. (b) and (c) show the inline error and make no call. (d) exactly one task, or a documented choice (currently two, bug 11). (e) out-of-range or past dates fall back to tomorrow with the default note; a valid one is used. Today only the happy path of Draft reply is checked, and only for the count of calls.
- **Mock changes:** MC4, MC2.

### 18. Inbox paging and follow-up dismiss persistence
- **Level:** UI, local mode for the reload part.
- **Steps:** (a) Unread view: note the rows, click Load more (the `.ix-more` control), wait for the count to change. (b) Follow-ups: Dismiss one thread, note the toast, reload, reopen Follow-ups.
- **Assertions:** (a) rows grow from 8 to 10 with no duplicate ids (`seen` set in `inbox.js load()`), and Load more disappears when `nextPageToken` is empty. (b) the thread is gone after reload and `pref('inbox').followupsDismissed` contains its id. **Currently untested:** paging and dismiss persistence; the suites only check the follow-up list.
- **Mock changes:** none; the mock already returns page 2 when `pageToken` is set on the default query.

### 19. Calendar free-time and normalisation helpers
- **Level:** pure (`PA.freeSlots` is public; `workHours`, `normalize` and `meetingLoad` via the `calendar.js` hook).
- **Steps:** `PA.freeSlots` with: a gap exactly equal to the requested length; a busy block that starts before the window; overlapping busy blocks; an all-day event (should not block, see below); `after` in the middle of a gap; `from` later than `to`. `workHours` with `9-5`, `8:30am to 4pm`, `12am-6am`, and nonsense text. `normalize` with a two-day all-day event, a cancelled event, a timed event with `end <= start`, an event outside the 7-day window.
- **Assertions:** the exact-length gap is included. Overlaps merge. `from > to` gives `[]`. `9-5` gives `[540, 1020]`; `8:30am to 4pm` gives `[510, 960]`; nonsense gives the default. The two-day all-day event expands to 2 rows with exclusive end. Cancelled events are dropped. `end <= start` gives a 1-hour span. **Currently untested:** the free-slot boundary and profile hours parse. Also record the design decision that all-day events do not block focus time, and assert it.
- **Mock changes:** none.

### 20. Month-end, leap and DST run with a pinned clock
- **Level:** UI, pinned clock (MC6).
- **Steps:** run the budgeter flow with the clock pinned to 2026-02-28 09:00, then 2026-04-30 09:00 (30 days), then 2026-03-08 (US DST start) and 2026-11-01 (DST end). Run the Today due strip and the payday check across a month boundary at 23:59:30 so the day rolls over mid-test.
- **Assertions:** the bill with day 31 shows the clamped date (`Due the 28th` in February, `Due the 30th` in April), and the test asserts that rather than a hard-coded `31st` (fixes item 6). The day-rollover case does not mix dates. Day counts across DST are correct (`dayDiff` uses `Math.round`). **Currently untested:** any run on a non-31-day month; the suites always use the real current date.
- **Mock changes:** MC6.

## 7. Summary of gaps by area

- **Date and recurrence:** tests 1, 14, 19, 20. Highest bug density (items 1, 4, 5, 6).
- **Money math and bills:** tests 2, 3, 13, 14. Items 2, 3, 7, 8.
- **Safety rules:** test 4 (write-safety across every entry point), 5 (validation before any write), 8 (destructive action). Current suites cover only Draft reply, Focus add, the Task confirm and command bar Skip/Approve, not the complete list.
- **Sanitising untrusted text:** tests 15 and 16. Data sources are covered by smoke; prompt delimiters and model output are not.
- **Connector and Claude errors:** tests 6, 7, 11, 12. Only `needs_reauth` and `rate_limited` are exercised.
- **Persistence and store recovery:** tests 9, 10. Cloud mode has no persistence test at all; corruption has none.
- **Inbox and reply safety:** tests 17, 18.

## 8. Also worth adding (not in the top 20)

- Sound render check: `PA.sound._render(name)` for each name in `PA.sound.names` returns a buffer with length > 0 and no NaN samples. Cheap and catches synth typos.
- Settings memory caps: 10 facts, 140 characters, newlines removed, duplicates ignored, and `PA.memory.text()` capped at 600 characters.
- Task edit modal: empty title is rejected, invalid estimate is rejected with the shake and focus, and Break it down with zero usable steps shows the error.
- Calendar add-event: overnight events are rejected by design (`The end must be after the start.`); assert the message so the design is recorded.
- Today: invalid `time` values from the plan are dropped by `cleanPlan` (only the happy path is mocked).
- Tooling: replace the fixed-wait checks listed in section 4 with `until()`-style polling.

## 9. Recommended order of work

1. Add the `_test` hooks (section 5) so tests 1, 2, 6, 14, 19 need no browser.
2. Fix bugs 1, 4 and 5 (recurrence and quick-add) and add test 1 as a regression.
3. Fix or decide bug 2 and bug 3 (one bill-occurrence function, shared by Money, Today and payday), then test 3.
4. Add MC1, MC2, MC5 and MC6, then tests 4, 5, 7, 11, 12, 13, 16, 17.
5. Add MC3 and tests 8, 9, 10.
6. Replace the flaky fixed waits and the hard-coded `/tmp/claude-0/...` paths (section 4), and fix the `Due the 31st` expectation (test 20).
