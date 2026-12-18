# Release 6 phase 3: test squad findings (real app bugs exposed by new tests)

App code was not touched by the test squad. Each item lists the test that exposes it; the test stays in the suite and fails until the app is fixed.

## 1. FIXED during this phase by the concurrent reviewer (inbox.js now calls finish() in fail()). "Find to-dos" stayed disabled after a Claude failure once the sheet is closed (inbox.js:424-440)

- **Test:** `node test/flows.js` with `FLOWS=r6-aifail`, checks named `find to-dos with <code>: the button is enabled again [KNOWN APP BUG, r6-test-findings #1]` (3 checks: rate_limited, not_granted, bad_request). They failed until the fix landed and now pass (the `[KNOWN APP BUG]` label can be dropped).
- **Repro:** Inbox tab, with Claude failing (`window.__mockAiFail = 'rate_limited'`), tap "Find to-dos" in Needs you. The sheet shows the error and a "Try again" button. Close the sheet with Escape, the outside tap or any way other than "Try again". The "Find to-dos" button stays `disabled` until the Inbox re-renders (a tab switch back may or may not re-render).
- **Cause:** `findTodos` sets `btn.disabled = true` (line ~428). The success path ends with `finish(); modal.onclose = finish;` (lines ~488-490), but the error path `fail(msg)` (line ~434) returns without calling `finish()` and never sets `modal.onclose = finish`. Only the "Try again" button calls `finish()`.
- **Fix suggestion:** in `findTodos`, set `modal.onclose = finish` right after `present()` (and drop the later assignment), so every exit path re-enables the button.

## 2. Observations that are not asserted (policy decisions, no test fails)

- A corrupt `pa:tasks` blob (unparseable, or a non-list) is silently replaced by the next write; no backup copy is kept (core.js `lsGet`, `save`). `r6-store` asserts the app loads and the blob is a valid list afterwards, not that the old text is preserved. If recovery of the old text matters, add a backup key and assert it.
- `r6-store` confirms wrong-typed fields are coerced and non-object / id-less list entries are dropped, so the earlier audit item 7 (an `amount: 'abc'` entry counted as a $0 expense) is a harmless $0 row, not a total change.

## 3. Test-suite fixes made (not app bugs)

- `budgeter` flow: the `Due the 31st` assertion depended on the month length (fails in 28-30 day months). The clock is now pinned to 2026-12-17.
- Hard-coded `/tmp/claude-0/s/911279228487/scratchpad/...` screenshot paths in `flows.js` now write to `test/shots/scratch/...`.
- Mock additions (additive): a scripted text answer (`__mockTextNext`) is now streamed whole through `onText` (surfaces such as the budget check-in, bundle summary and prep only show streamed text); `window.__mockFailPlan = [{server?, tool, code, message?, after?, times?}]` (MC1) fails the matching calls after `after` successes, at most `times` times.
