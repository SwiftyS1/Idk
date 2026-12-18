# Playtest: subscription tracker (QA)

Date: 2026-12-18. Scope: four scripted users at 390x844 (phone) and 1280x800 (desktop), run with test/mock-claude.js as an init script (same setup as test/flows.js). App code was not edited.
Harness: /tmp/claude-0/s/911279228487/scratchpad/playtest/play.js (three full passes: findings-p1.json, findings-p2.json, p3 run; the reported bug appeared in every pass at both viewports).
Screenshots: /tmp/claude-0/s/911279228487/scratchpad/playtest/

## Bugs (ordered by severity)

### 1. Medium: a deleted subscription comes back when an open edit form is saved
- Reproduced: 3 passes, both viewports (phone and desktop).
- Steps:
  1. Add at least one subscription (e.g. "Chaos $9.99", $9.99 monthly).
  2. Open its detail sheet (tap the row) and tap Edit so the edit form is open.
  3. While the form is open, the record is deleted (my harness calls `PA.store.del('subs', id)`, which is what a delete from another tab or a sync would do).
  4. Tap Save in the edit form.
- Expected: the save is refused or the form shows that the subscription was deleted. Nothing is written back to the store.
- Actual: the save writes the record under the same id, so `PA.store.get('subs', id)` returns it again and it is back in the list. The sheet closes with no message.
- Screenshots: /tmp/claude-0/s/911279228487/scratchpad/playtest/resurrect-phone.png and resurrect-desk.png.
- Note: in the UI the only delete button sits inside the same sheet, which closes on delete, so this needs a delete from outside the sheet (second tab or sync). Still a data-integrity bug.

### 2. Low: misleading amount error text for negative and very large amounts
- Reproduced: 3 passes (chaos user) plus a direct `PA.subs.parseAmount` probe.
- Steps: Add subscription, Price = `-5`, then Save. Repeat with Price = `1e9`.
- Expected: `-5` says "Amount must be more than 0." and `1e9` says "Amount is too large."
- Actual: both show "Enter an amount like 12.50." because `cents()` returns null before the range checks run. Price `0` is handled correctly ("Amount must be more than 0.").

### 3. Low: inconsistent amount formats
- Reproduced: direct `PA.subs.parseAmount` probe, two runs.
- `12.50 USD` is rejected ("Enter an amount like 12.50."), while `$9.99` and `€9.99` are accepted.
- `1,250` is read as 1250.00 (US thousands) while `12,50` is read as 12.50 (decimal comma), and `1,5` as 1.50. The rules are documented in core.js, but they are easy to get wrong, and nothing in the form shows how the input was read.
- `1.250` (European thousands) is rejected with the generic message.

### 4. Info: past dates are accepted without any warning
- Reproduced: 3 passes.
- A trial with trialEnd and nextDate of 2001-01-01 saves with no inline message. The Overview shows no NaN, undefined or stale 2001 date.
- This matches the contract (no past-date rule), so it is listed only so the owner can decide whether to warn.

## Checked and fine (no bug found)
- New user: empty state, three subscriptions by hand (including a trial that shows the trial end field and saves 1 record per Save), Overview totals with no NaN.
- Gmail user: scan reaches review; "Not a subscription" removes the row; the dismissed row is not saved. Double-clicking "Add N subscriptions" creates no duplicates. Overview and Insights show no NaN or undefined.
- Keyboard only: Tab through the list screen reaches 38 stops, all with a visible focus indicator. Focus is also visible on the Overview, Find and Insights tabs. Enter opens the add sheet with focus inside it. Tab stays inside the sheet (0 escapes in 25 presses). Escape closes it and focus returns to the Add button. Enter on a row opens the detail sheet and Escape returns focus to that row. Settings opens and closes with Enter and Escape.
- Chaos: double-clicking Save creates one record. Amount `0`, `12,50`, `$9.99` behave as in bug 2/3. A 240-character name with emoji is stored at 60 characters or less with no page errors. No horizontal overflow at 390 or 1280 (scrollWidth equals viewport width on Overview, List and Insights). Switching tabs during a scan ends in review, empty or error (no stuck state).

## Not verified
- Dismissed vendor on rescan: the rescan returned 0 rows, so I could not confirm that a dismissed vendor stays hidden while other rows are present.
- Scan with real connector errors and the Calendar flow were not part of this playtest.
