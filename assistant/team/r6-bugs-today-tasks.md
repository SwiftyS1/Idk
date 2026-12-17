# R6 audit 3: bugs in today.js and tasks.js

Method: read both files end to end, plus core.js store, money.js bill logic, and test/mock-claude.js. Repros ran in Playwright with the mock and a frozen clock. Scratch scripts: `/tmp/claude-0/s/911279228487/scratchpad/r6/t1.js` to `t4.js`.
Ranked most to least severe. Items marked VERIFIED were reproduced. Items marked READ were confirmed by tracing code only.

## 1. Auto morning brief fires before the first cloud prefs snapshot, duplicates the brief, and overwrites the cloud `today` pref (VERIFIED)
- Where: today.js:590-596 `autoBrief` and :26 `setToday`. It is called from today.js:799 (`PA.ai.available().then(...)`) and :802 (`show`).
- Cause: `autoBrief` never waits for the prefs list to sync. `PA.store.pref('today')` returns `{}` until the first `onSnap`.
  - `setToday({briefAuto})` then does `put('prefs', {id:'today', briefAuto})`, so the local doc contains only `briefAuto`.
  - core.js `onSnap` keeps a local doc that is `_dirty` and has `updated >=` the remote one. The remote `today` doc is replaced by `{briefAuto, brief}`.
  - This is the same failure on a second device, or a cleared or stale local cache, whenever the snapshot arrives after the AI capability resolves.
- Repro (`t4.js`): the mock db already holds a remote `today` doc with `profile`, `brief` for today and `briefAuto` for today. The first snapshot is delayed 1.5 s.
  - Result: one extra "morning brief" Claude call, and the remote doc is overwritten. `profile`, `plan`, `shutdown`, `review` and `wins` are all gone, and only `{briefAuto, brief}` remains.
  - So "once per day across devices" is broken and the user loses their profile and notes.
- Impact: silent data loss in prefs and a wasted AI call.
- Fix:
  - Gate every automatic write on the prefs list having synced. For example, in `mount` do `PA.store.ready.then(...)`, then wait for the first `PA.store.on('prefs')` callback after `store:mode` is 'cloud' (or mode is 'local'), and only then run the first `autoBrief`.
  - Better still, have core expose `PA.store.synced('prefs')`.
  - Minimal change: `autoBrief` returns early unless `prefsReady` is true. Set `prefsReady` in the `prefs` listener after `await PA.store.ready`.
- Same hazard (smaller): any `setToday` call before sync, for example `saveProfile` on a fresh device. Use the same gate.

## 2. Today "Mark paid" on a bill that falls due next month does nothing (VERIFIED)
- Where: today.js:88-95 `markBillPaid`, against the check in :81 and :55.
- Cause: it always records the expense with `date: PA.today()`, but "paid" means an expense in the same month as the due date (`ymOf(e.date) === ymOf(date)`).
  - Money tab does it right: `date: ym === ymOf(today) ? today : due` (money.js ~637).
  - When `dueSoonBills` shows a bill for the next month (today is the 30th or 31st, bill on the 1st or 2nd), the expense lands in the current month.
- Repro (`t3.js`): frozen at 2026-12-30, bill `dayOfMonth:1`. The "Due in 2 days" row stays after clicking Mark paid, and an expense dated 2026-12-30 is created.
  - The user can click it again and double-book, and the current month's "money left" tile drops wrongly.
- Fix: in `markBillPaid(b, date)` pass the row's `date` and use `date: ymOf(date) === ymOf(PA.today()) ? PA.today() : date`. Update the `onclick` at :105 to pass `date`.

## 3. Search with no matches shows "All clear / Everything is done" whenever any done task exists (VERIFIED)
- Where: tasks.js:564-566.
- Cause: `open` is already filtered by search and tag, so `open.length` is 0. The condition `(open.length || !doneAll.length)` is therefore false when any done task exists.
  - Search or tag filters that match nothing then show "Everything is done. Enjoy the quiet." while open tasks exist.
- Repro (`t2.js` A): one open task and one done task, type "zzzz" in search. The output was "All clear | Everything is done. Enjoy the quiet."
- Fix: compute `const anyOpen = all.some(t => !t.done)` and use `(anyOpen || !doneAll.length) ? 'search' : 'done'`, so that when `q || tagFilter` is set and there are no results it always shows "Nothing matches".

## 4. Today and Tasks never roll over at midnight or hour change while left open (VERIFIED for Tasks, READ for Today)
- Where: tasks.js:618 (`setInterval(renderStrip)` only). today.js has no timer or `visibilitychange` re-render; today.js:776 only calls `fxSync`. core.js:661 on visibility only updates the clock and badges.
- Repro (`t2.js` D): Tasks tab with a task due today, clock moved past midnight (today becomes 2026-12-31). The group heading still reads "Today (1)" with no "Overdue". The strip is correct because it recomputes. Counts, subtitle and ring are stale until another store event or tab switch.
- Impact: a PWA left open overnight shows yesterday's date, greeting, sky, "N min until event", and tasks in the wrong group. Auto brief and wrap-up offers are also not re-evaluated.
- Fix:
  - Each module keeps `lastDay = PA.today()`. In a 60 s interval and on `visibilitychange` (when visible), if `PA.today() !== lastDay`, re-render. In tasks.js run `render()`. In today.js run `renderHead(); renderCards(); renderPlan(); renderRoutines(); autoBrief()`.
  - Also re-run `renderHead` on hour change for the greeting and sky.

## 5. Typing in the Evening shutdown highlight or Weekly review note loses focus on any refresh (VERIFIED)
- Where: today.js:560-566 `renderRoutines`, :628-653 `renderShutdown`, :690-713 `renderReview`, triggered by :795 `tasks:changed`, :796 `money:changed`, :793 `calendar:events`, :794 `inbox:summary`, :798 prefs listener, and the end of the auto brief (`setToday({brief})`).
- Cause: the shared `shutNote` and `reviewNote` elements are detached and re-attached by `replaceChildren`. A removed focused element is blurred and focus is not restored.
- Repro (`t2.js` B): open Evening shutdown, focus the "One line" input, type, then `PA.emit('tasks:changed')`. `document.activeElement` becomes BODY after 200 ms.
  - Real triggers: the auto brief finishing, an inbox refresh, or cloud sync while typing.
  - The same applies to the Done, Tomorrow and Someday buttons, which rebuild the list after each click so keyboard users lose their place.
- Fix: before rebuilding in `renderRoutines`, save `const a = document.activeElement`. After rebuilding, if `a` is still inside `viewEl` and `document.activeElement !== a`, call `a.focus()`. Or skip re-rendering `shutBox` and `reviewBox` while they are open and `contains(document.activeElement)`, as `fillForm` already does.

## 6. Monthly repeat drifts off month-end permanently (VERIFIED)
- Where: tasks.js:26-31 `addMonths` used by `nextDue` (:39).
- Cause: each step clamps from the already-clamped stored `due`, so the original day of month is lost.
- Repro (`t1.js`): monthly task due 2027-01-31 gives Feb 28, Mar 28, Apr 28, May 28. A 2028-01-31 task gives Feb 29, Mar 29, Apr 29.
- Impact: "pay rent on the 31st" or "30th" tasks permanently become the 28th or 29th.
- Fix: store the anchor day. Add `anchor` (the original day of month) to the task on first completion or creation, and have `nextDue` clamp from `anchor || day`. Without a schema change, the minimal heuristic is to derive the anchor from `t.created`'s day when it is greater than the due day, but a stored `anchor` is safer. If a schema change is not allowed, document the limitation.

## 7. Morning brief bill list ignores yearly and weekly cycles, and is not the same logic as "Due soon" (READ)
- Where: today.js:46-60 `billsDue` (used in the brief, :609) against :67-71 `occurrence` (used by Due soon and money.js).
- Cause: `billsDue` uses only `dayOfMonth`. For a yearly bill, money.js stores `dayOfMonth = Number(nextDate.slice(8))` (money.js:684 and the bill modal), so `billsDue` reports the bill "due" every month on that day. It also ignores the Gmail-imported cycles.
- Impact: Claude's brief says things like "Netflix annual 99 due in 3 days" in months when it is not due, and skips real yearly bills in the 7-day window.
- Fix: replace `billsDue` body with `dueSoon`-style logic using `occurrence(b, ym)` for `ym` in `{ymOf(today), ymOf(end)}` with `date >= today && date <= end`. Better: reuse the same function with `days = 7`.
  - Paid check: use the same `exp.some(...)` as :81 per occurrence month.

## 8. "tonight at 8" and similar become 8 AM (VERIFIED)
- Where: tasks.js:118-125 `setTime` and the `tonight` rule at :90.
- Repro (`t1.js`): at 10:30 "tonight at 8" gives due today, time 08:00, which is immediately overdue. `at 8` with no am/pm is 8 AM by design, but "tonight" should force PM.
- Fix: when `tonight` matched, record `pm = true`. In `setTime`, if `pm && hh >= 1 && hh <= 11` then `hh += 12` (also handle "this evening", "afternoon"). Keep the existing 1 to 7 rule for plain "at 5".

## 9. Smaller parser issues (VERIFIED in `t1.js`)
- "buy 1/2 cup flour" becomes due 2027-01-02 with the title "buy cup flour". Any fraction or score ("3/4 full") is swallowed as a date, tasks.js:102. Fix: require the fraction form to be followed by a year, month 1-12 and day, and skip when the match is followed by a unit word, or limit it to `m/d` when `m<=12 && d<=31` and not preceded by a digit or "of". At minimum, show the due chip (already removable) and do not remove the words silently.
- "call mom this friday" becomes the title "call mom this" (`this` is unsupported, tasks.js:107). Add `(?:(next|every|this)\s+)?`. "next week" and "next month" are left in the title (not supported).
- "urgent care visit" becomes the title "care visit" with priority high (tasks.js:77). Only treat "urgent" as a flag at the end of the text or with `!`.
- `#a #b` silently drops the second tag from the title (tasks.js:79).

## 10. Completing a repeating task does not count toward the daily ring, and Today-card completions have no visible undo (READ plus partial repro)
- Where: tasks.js:250-253 `complete` (repeating branch never sets `doneAt`), and :238 (`if (viewEl.hidden) PA.toast(label)`).
- Repro (`t3.js` E): after completing the only due daily task, the subtitle changes to "Nothing due today. Next: ..." (not "All clear. Nice work.") and the ring is 0 with no total. Same for Today tiles ("Nothing due" instead of "1 done today"). The toast shown for the Today card has no Undo button, but `undo` is armed for 6 s without a UI.
- Fix: for repeating tasks write a completion record, for example `lastDone: Date.now()` and count that in `doneToday` (tasks.js:583 and :626, today.js:351). For the hidden-view case, use `PA.toast(label, {action:{label:'Undo', onClick: fn}})`, as `markBillPaid` already does.

## 11. Focus drops after completing a task by keyboard (READ)
- Where: tasks.js:543 and :579. The focus key is the checkbox's `data-k`. After a non-repeating task completes, its row disappears, `querySelector` returns null, and focus goes to BODY.
- Fix: in `render`, if `focusKey` is not found, focus the nearest remaining checkbox (index-based), or the quick-add input.

## 12. Minor timer note: `fxEvery` keeps re-arming and never prunes `fx.timers`
- Where: today.js:256-259. The sky timers re-arm every 12-34 s even when the hero is hidden, and push a timer id into `fx.timers` every time. CSS animations pause correctly (`td-paused`, `fxSync`). A tab left open for days accumulates thousands of ids. It is harmless but tidy-worthy.
- Fix: replace the array with a single `fx.t` id.

No listener leaks found: all `PA.on`, `PA.store.on`, scroll, `visibilitychange` and `IntersectionObserver` registrations happen once in `mount`. DST is safe: `addDays` and `dayDiff` use `setDate` and `Math.round`.
