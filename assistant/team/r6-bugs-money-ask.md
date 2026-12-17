# R6 bug audit 5/12: money.js and ask.js

Method: read both files end to end, then ran the pure functions from money.js in Node (scratch: `/tmp/claude-0/s/911279228487/scratchpad/r6/t.js`). Ranked most to least severe. Items 1-6 were reproduced or are certain from the code.

Checked and found OK: integer-cent math, `cents()` float rounding (0.29, 999999.99), the 1,000,000 cap, `daysLeft`, `dim`, `shiftYm`, local-date handling, twice-monthly and biweekly `nextPayDate` (day 31, February, anchors in the past), CSV escaping and formula-injection prefixing (commas, quotes, newlines, leading `=+-@`, leading whitespace), `split503020` sums, undo restore (same id and `created`), Ask source numbering and stale-run guards, long answers (`.ai` is `pre-wrap` with `overflow-wrap:anywhere`).

## 1. HIGH: "12,50" is saved as $1,250.00 (100x too large, silently)
- `money.js:117` `parseAmount`: `.replace(/,/g, '')` strips every comma, so a decimal comma becomes a thousands separator.
- Repro: `parseAmount('12,50')` returns `{c: 125000}`. `'1,2,3'` returns 12300. Every amount field uses it: quick add, entry edit, bill, budget, pay cycle, the Today card.
- Impact: a euro-style or mistyped amount silently makes a 100x entry. Budgets and "left to spend" are then wrong.
- Fix: strip commas only when they are thousands groups. Test `/^\d{1,3}(,\d{3})+(\.\d{0,2})?$/` first and strip. Otherwise reject any remaining comma with the existing "Enter an amount like 12.50." error.

## 2. HIGH: a yearly bill with no next date repeats every month (Gmail scan path)
- `money.js:55-56` `cleanItem` accepts `cycle:'yearly'` with `nextDate:''`. `reviewModal` (`money.js:~486`) then saves `{cycle:'yearly', nextDate:'', dayOfMonth: today's day}`.
- `occurrence()` (`money.js:~60`) only takes the yearly branch when `validDate(nextDate)`. Otherwise it falls through to `dueDate(ym, dayOfMonth)`, a monthly due date.
- Repro: bill `{cycle:'yearly', nextDate:'', dayOfMonth:12}` gives `['2026-12-12','2027-01-12','2027-02-12']` for 2026-12, 2027-01, 2027-02.
- Impact: an annual $139 subscription shows as due, then overdue, every month. It inflates the nav badge, Today "bills due", and `paydayCheck`'s "Short by" figure.
- Fix: in `occurrence`, return `null` for `cycle==='yearly'` without a valid `nextDate`. In `cleanItem` or `reviewModal`, either drop yearly items without a date or make the user pick one before saving. Existing saved bills hit the same path, so keep the guard in `occurrence`.

## 3. HIGH (Ask): money questions are answered from the 5 oldest matching entries, with no total
- `ask.js:~117` `searchMoney` does `PA.store.all('money').filter(...).slice(0,5)`. `store.all` sorts ascending by `created` (`core.js:~265`), so it returns the OLDEST 5 matches, not the newest.
- The prompt says "answer using ONLY these sources". For the example chip "How much did I spend on groceries?" Claude sums at most 5 old entries and states it confidently.
- Impact: a wrong number in the answer, with no hint that the list was truncated.
- Fix: sort matches by date descending. Add one synthetic first Money source, e.g. `"N matching entries, total $X.XX (this month $Y, last month $Z)"`, computed locally from integer cents over ALL matches. Skip `kind:'bill'` rows or label them as bills.

## 4. MED: weekly bills are modelled as monthly
- `money.js:~60` `occurrence` has no weekly branch. `billModal` hides the day field for Weekly and saves `dayOfMonth = day.value` (default 1) with `nextDate:''`.
- Repro: a weekly bill gives `occurrence(.., '2026-12')` = `2026-12-01`, and `dueSoon(.., '2026-12-17', 7)` is `[]`.
- Impact: the Upcoming list shows one row per month ("Due the 1st · $10/week"), never "due tomorrow". `paydayCheck` misses 2-3 charges per month. Yet `subsTotals` counts it as 52/12 per month, so the screens disagree.
- Fix: for weekly, ask for a next date (like yearly), then step by 7 days from that anchor. Return all dates in the month from `occurrence`, or at least handle weekly in `dueSoon` and `renderBills`. The cheap minimum is to hide the Weekly option and the Gmail `weekly` cycle until implemented.

## 5. MED: `short()` shows "$1000k" at $1M and above
- `money.js:~172` `short`: `d>=100000` uses `(d/1000).toFixed(0)`, so 999,999 dollars gives "1000k", and 1,000,000 or more gives "$1000k", "$1500k" and so on.
- Repro: `short(99999999)` = `$1000k` and `short(100000000)` = `$1000k`. Different values show the same label.
- Impact: chart bar labels are wrong. A month total can pass $1M from several entries even though each entry is capped below it.
- Fix: add a branch for `d>=1e6`, `(d/1e6).toFixed(1)+'M'`, and round 999,500 up to the next unit.

## 6. MED: very short learned-rule keys match nearly every note
- `money.js:~146` `addRule` and `matchRule` (`t.includes(r.k)`): there is no minimum key length, and the key is the whole note.
- Repro: editing a note "a" from Groceries to Fun creates key "a". `matchRule(rules,'Whataburger')` then returns Fun. Any later note containing "a" with no longer rule is recategorised, and the quick-add category auto-fills.
- Fix: require `k.length >= 3` in `addRule`, and match whole words (`new RegExp('\\b'+esc(k)+'\\b')`) or at least a word boundary. Also `matchRule` clips the text to 60 chars via `ruleKey`, so a merchant name after char 60 of a 120-char note never matches. Lowercase and collapse without clipping the haystack.

## 7. LOW: 6-month chart average counts empty months
- `money.js:~205` `renderHist`: `avg` divides by 6 including months with no data, such as before the user started tracking.
- Impact: a new user with one month of data sees "(X)% above average", where the average is a sixth of the real figure. The dashed line sits low.
- Fix: average only over months with `c>0`, or from the first month that has any entry. Also say "Based on N months".

## 8. LOW (Ask): dictation text goes stale after a chip tap or Ask
- `ask.js:~268`: `said` only syncs on the `input` event. `ask()` sets `input.value = question` programmatically (chips and recent questions), so `said` stays stale.
- Repro: tap a chip, then dictate. `onPartial` and `onFinal` rebuild `input.value` from the old `said`, and the chip text is dropped from the box.
- Fix: in `ask()`, after `input.value = question`, reset the shared text. Hoist `said` to module scope, or set it via a small `setSaid(question)`.

## 9. LOW (Ask): Gmail query uses AND, Drive uses OR
- `ask.js:~108` `searchMail`: `query: words.join(' ')` ANDs up to 4 keywords, while `searchDrive` ORs them. "What did Maya say about the budget numbers last week" becomes `numbers budget maya last`, which often returns nothing, though the stated contract wants "the key words".
- Fix: pass `{w1 w2 w3}` (Gmail OR group) or try the AND query first and fall back to the OR group when it is empty.

## 10. LOW: undated docs crash list and CSV sort
- `money.js:~582` `renderList` and `money.js:~220` `copyCsv` call `b.date.localeCompare(...)`. An entry doc with a missing or non-string `date` (a synced or hand-edited doc) throws. The whole Money render then aborts, which blanks the tab.
- Fix: normalise with `String(a.date||'')` in both sorts, or filter `isEntry` to require `typeof date==='string'`.
