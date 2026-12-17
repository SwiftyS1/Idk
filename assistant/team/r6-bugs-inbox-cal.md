# Release 6 audit 4/12: inbox.js and calendar.js bugs

Read-only audit. Repros are Playwright scripts in `/tmp/claude-0/s/911279228487/scratchpad/r6/` (t1 to t4). All items below were reproduced or are clear from the code. Ranked by impact.

## 1. Calendar drops timed events that started before today or that span midnight (confirmed)
- `calendar.js:183-186` (`normalize`, timed branch). Each timed event is filed only under `PA.dateStr(s.d)`, its start day. `if (day < first || day > last) continue` then throws away anything that began before today.
- Repro (t3.js, clock frozen at 2026-12-17 10:00). Events: night shift 12-16 22:00 to 12-17 06:00; overnight party 12-18 22:00 to 12-19 02:00; conference 12-18 09:00 to 12-20 17:00.
  - 12-17 shows nothing. The night shift that is still running is gone.
  - 12-18 shows both the party and the conference.
  - 12-19 and 12-20 are empty and say "Free".
- Impact:
  - Overnight and multi-day timed events vanish from the week agenda and the Day view.
  - They never show on the strip dots, in "Next in" or in the meeting-load line.
  - They are not treated as busy by `PA.freeSlots`, `focusSlots`, Tasks "Schedule it" or Today. So the app offers Focus and task slots on top of them.
- Fix: in the timed branch, add one entry per local day from start to end, the way the all-day branch already does.
  - Loop `cur` from `PA.dateStr(s.d)` to `PA.dateStr(new Date(+end - 1))`.
  - For each day in `first..last`, push `{...base, day: cur, start: s.d, end: e.d}`.
  - Keep the true start and end so `busyIv` (it already treats an end on a different day as 1440) and `layout` clip correctly.
  - `busyIv` also needs the continuation case where `start.getDate() !== day`. Use the max of the start-of-day and `mins(start)` when `e.day !== PA.dateStr(e.start)`.
- Related, low: the all-day loop at line 179 stops after 60 iterations from the event's own start. An all-day event that began more than 60 days ago and is still running is dropped.

## 2. Inbox "Try again" after a failed Refresh loads page 2 and keeps stale unread state (confirmed)
- `inbox.js:360` calls `load(!!d)`, and `inbox.js:259-266` handles `more`.
- Repro (t2.js):
  - Open Inbox (8 rows, token `p2`).
  - Set the connector to fail and click Refresh. The error shows.
  - Clear the failure and click "Try again". The call sent is `pageToken:"p2"` and the list grows from 8 to 10 rows.
- Cause: the retry always means "more" whenever the view has cache, even when the failed action was a Refresh.
- Impact:
  - The refresh never happens. Page 1 stays stale: threads already read in Gmail stay unread, and new mail is missing.
  - The merge is also wrong when the token is empty. `base = d.threads` is kept and the `seen` filter then drops the fresh copies of existing threads, so stale `unread` flags win.
- Fix: remember the failed mode, with `let lastMore = false` set inside `load(more)`. Use `onclick: () => load(lastMore)`.
- Also in `load(more)`: on a refresh (`more` false) replace the cache. On `more`, let the fresh copy of a thread replace the old one (map by id) instead of discarding it.

## 3. Inbox sprint double tap on Make task or Skip double counts (confirmed)
- `inbox.js:719-730` with `spAdvance` at 633-652.
- `spAdvance` ignores a second call while `sp.leaving`, but `makeBtn.onclick` and `skipBtn.onclick` run `addTask`, `sp.tasks++` or `sp.skipped++` before calling it. `sp.seq` only changes after the 180 ms slide-out, so the stale-card guard doesn't catch the second tap.
- Repro (t1.js, 2 unread):
  - Double-click "Make task" on card 1. Two tasks are created, and the counter jumps to "2 of 2".
  - Double-click "Skip" on the last card. The summary reads "2 tasks, 2 skipped" for a 2-email sprint.
- Impact: duplicate tasks in the store, a wrong summary, and skipped cards. A double tap on a phone triggers it easily.
- Fix: add `if (!sp || sp.seq !== cur || sp.leaving) return;` at the top of both handlers. Alternatively bump `sp.seq++` and disable the three buttons as soon as one is pressed.

## 4. Calendar week goes stale after midnight and shows never-fetched days as "Free" (confirmed)
- `calendar.js:200-211` loads a fixed window from the day of the load. `show()` at line 642 and `calendar:need` (635-639, only a 2 min freshness check) never notice that the day has rolled over. `weekDays()` (428) uses the live `PA.today()`.
- Repro (t4.js):
  - Load at 12-17 23:50, then move the clock to 12-18 00:30 and revisit the tab.
  - The strip now ends at 12-24, which was never fetched. It shows "Free" with zero events, and the head still says "Updated".
  - "Nothing on today", Next-event and free-slot math all run on the old window.
- Fix: store `winStart = first` at load time. In `show()` and in the `calendar:need` handler, reload when `winStart !== PA.today()` or when the data is older than a few minutes. Also reset `dayStr` as `load()` already does.

## 5. A failed calendar load never emits `calendar:events`, so consumers wait 8 s and then see an empty calendar (confirmed by reading, `core.js:164` and `tasks.js:371`)
- `calendar.js:214-218` emits only `if (events)`. When the first load fails or is offline, `events` is null, nothing is emitted, and `PA.calendarEvents()` times out after 8 s with `[]`.
- Tasks "Schedule it" (`tasks.js:371`) then offers slots as if the calendar were completely free. It can be confirmed into a double-booking. Today's plan and the overcommit check get the same fake empty data.
- Fix: in the `finally`, emit `calendar:events` with `events || null` plus an error flag, for example `PA.emit('calendar:error', err)`. Make `PA.calendarEvents()` reject or resolve `null`, and have callers show "Calendar did not load" instead of free slots. Minimal version: `PA.calendarEvents` resolves `null` on timeout or error, and the callers check for it.

## 6. Focus time: after a partial failure the modal re-opens on stale events and offers already-booked slots (code-confirmed)
- `calendar.js:510-511`. `if (done) load()` is not awaited, and `again()` immediately re-opens the modal from the old `events`.
- The blocks just created are still listed as free. Re-booking creates duplicate Focus events.
- Fix: `await load()` before `again()`. Alternatively, push the created slots into `events` locally.

## 7. "Find free time" runs with no calendar data (code-confirmed)
- `calendar.js:599`. `(events||[])` gives "(nothing scheduled)" when the load is still in flight or failed. The button is visible as soon as AI is available (line 621).
- Claude then confidently suggests slots over real meetings.
- Fix: `if (!events) { aiBox.hidden = false; aiBox.textContent = 'Load the calendar first.'; return; }`, and only enable the button once `events` exists.

## 8. Smaller, lower confidence
- Add event cannot create an overnight event (`calendar.js:391`). 22:00 to 01:00 is rejected with "The end must be after the start", and there is no end-date field. Minimal fix: if end <= start, offer to roll the end to the next day (confirm text says "next day"), or add an end date.
- Bills bundle regex too broad (`inbox.js:17`, used at 160). `/bill|order|statement|payment/` has no word boundaries, so "Dinner with Bill", "in order to" in any snippet, "border" and "billion" land in "Bills & receipts" instead of People. The bundle title and its Summarize prompt then misdescribe them. Fix: wrap in `\b(...)\b` and drop bare `order`, or require the match in the subject only.
- `meetingLoad` ignores the profile's work hours (`calendar.js:435` hard-codes 540 to 1020) while Focus time uses `workHours()`. The "free this week" figure then disagrees with Focus slots. Fix: use `workHours()`.
- Sprint progress is local only. Drafted, tasked and skipped threads stay "unread" in the cache, so Start sprint and the Today count show the same emails again (design limit noted in the code comment). Cheap fix: keep a session `handled` Set of thread ids and exclude it from the queue and counts.
- Sprint closes without a flag. `sp` is never nulled and the modal `onclose` doesn't stop the sprint, so a pending animation timeout or draft call can still fire confetti or sound after the user closed it (`inbox.js:639-647`).
- `sentTally` (inbox.js:223) counts the last sender of every sent-view thread, replies from others included. With very few sent threads the "me" address can be a correspondent, and a replied thread then appears in Follow-ups. Low frequency.

## Checked and found OK
- Week strip across month and year end (`addDays` uses `setDate` on local dates).
- `PA.freeSlots`, `gapsFor` and `focusSlots` quarter-hour rounding.
- Day-view `layout` clustering.
- `workHours` parsing for the usual forms ("9-5", "8:30am to 4pm", "10-6").
- Draft subject "Re:" de-duplication.
- The save-draft confirm and re-present flow, and the contract rule (drafts and events only after a click and a confirm; nothing is ever sent).
- The mock contract has no Reply-To or Cc fields, so reply-recipient logic can't be wrong on those.
- Thread order is whatever Gmail returns; there is no local sort to get wrong.
