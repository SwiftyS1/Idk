# Release 6: the revamp plan (Lead)

Inputs: r6-connectors, r6-bugs-core, r6-bugs-today-tasks, r6-bugs-inbox-cal, r6-bugs-money-ask, r6-ux, r6-market, r6-perf, r6-a11y, r6-tests, r6-copy, r6-code.

## Order
1. **Phase 1 (core squad, running):** core.js store correctness (first-snapshot merge, write retry, monotonic updated), dictation stop, string payloads, perf (Intl cache, scrollIntoView, PA.isActive), and the shared helpers PA.date, PA.money, PA.bills, PA.newTask, PA.newEntry, PA.text.clean and PA.ai.DATA_NOTE. The mock follows real connector shapes.
2. **Phase 2 (7 squads, one owner per file, in parallel).** Each squad:
   - switches its file to the shared helpers;
   - fixes every bug the audits found in that file;
   - applies that file's UX, copy, a11y and perf items;
   - builds the new features assigned to it below.
3. **Phase 3:** a test squad adds the golden tables and the safety meta-test (r6-tests top 10). Then a security review, an a11y and visual pass, and a check in the real viewer at 390px.
4. Publish, commit and report.

## Rules for every squad
- Edit only the files you own.
- Keep every safety rule in CONTRACT.md: never send mail; drafts and events only after a click and PA.confirm; untrusted text goes through PA.ai.data and textContent.
- Copy: use British spelling, sentence case, "…" (one character) and full stops on toasts. Where a copy row changes a string that a test matches, update the test in the same change.
- Wait for `PA.store.ready()` before any pref write at startup.
- Skip re-rendering when the view is hidden (PA.isActive), and re-render on show.
- Run both suites; 0 failed.

## New features (from r6-market, chosen for daily use, feasibility and no side-hustle content)
| # | Feature | Owner |
|---|---|---|
| F1 | Voice brain-dump: talk freely, Claude drafts tasks, review each, then add | tasks.js |
| F2 | "Break it down": Claude proposes 3–6 subtasks, you approve them | tasks.js |
| F3 | Suggested to-dos from mail: Claude reads the Needs-you subjects and snippets and proposes tasks; you approve each | inbox.js |
| F4 | Meeting prep card: for the next event, find related Gmail and Drive items on tap, with a short summary | calendar.js |
| F5 | "Safe to spend today": (left this month − unpaid bills before month end) ÷ days left; hero sub-line plus a Today tile | money.js / today.js |
| F6 | "Next up" strip on Today: the next event or task with a time-left countdown | today.js |
| F7 | Ask your budget: exact local totals as a source, so Claude never guesses sums | ask.js |

## UX redesign (r6-ux top 15)
| Owner | Items |
|---|---|
| Shell (app.css, core.js chrome) | #2 one-row header (no phone clock, no "Updated" lines); #5 FAB sizing, view padding and no FAB on Ask; #7 white text on darker section fills, radii unified to 20/14/pill; red badges only when action is needed |
| Today | #6 compact Due-soon rows (max 2 plus "See all"); #8 hero not covered; #11 "Next up" + 3 tiles + brief above the fold; drop the duplicate Inbox and quick-expense cards; one evening flow named "Evening shutdown" that merges the wrap-up into it |
| Tasks | #4 no red "Needs attention" card, quick-add under the title; #9 no duplicate stats; #15 a flat Things-style list and a better edit sheet |
| Inbox | #1 no "Open in Gmail" on rows; #10 one primary action plus an overflow menu; Gmail categories decide the sections |
| Calendar | #13 time column and block cleanup; #10 header pattern; merged free ranges |
| Money | #3 compact rows (Edit and Delete behind a tap); #12 grouped by day, upcoming bills row, a compact add bar |
