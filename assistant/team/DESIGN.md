# Release 2 design

Figma file: https://www.figma.com/design/DCYM6QmUW3Kz54JHgYq1a4 ("Personal assistant: release 2 screens"), page "Page 1", five 390x844 frames, Archivo, sample content is invented.

## Frames
1. Today: greeting, Morning brief card (4 bullet lines, "Cached" tag, Refresh), Evening shutdown card (red top rule, huge red count, Done / Tomorrow / Someday per task, highlight input, Save).
2. Tasks: quick add with 44px input plus 44px mic button, parsed chips (due, tag, ~30 m) with red x, title preview, overcommit warning box, task rows with estimate tags.
3. Inbox: Messages | Follow-ups segmented control (Follow-ups active), follow-up rows with Draft nudge / Dismiss, bundle rows (People, Updates, Bills & receipts, Newsletters & promos) each with Summarize.
4. Calendar event detail: sheet head with Close, event title, Prep button, red-ruled Prep brief with 5 cited bullets, numbered Gmail/Drive source rows with Open links.
5. Ask: big question box with mic and Ask, numbered source list found first (Gmail, Drive, Task), then red-ruled Answer card with [1] [2] [3] citations.

## Design decisions the dev team should follow
1. Card = 3px top rule (ink; red only for the time-sensitive Evening shutdown and for AI output: Prep brief, Answer), 18px bold title, optional grey `.tag` (11px bold caps) at the right. No fills, shadows or gradients.
2. Every AI-written block (Morning brief, Prep brief, Answer) has a red top rule and a small tag saying where it came from ("Cached 7:02 AM", "5 bullets", "Uses only the sources above"), so AI text is always distinguishable from user data.
3. Citations: sources are listed first as 44px rows with a 26px black square numeral badge, a source-type tag (GMAIL / DRIVE / TASK), a title and a grey meta line; the answer then cites with plain [n]. The same row pattern is reused in Prep sources, with a red underlined "Open" link.
4. Controls: all buttons and inputs 44px high with a 2px ink border; primary = ink fill with white text; `.seg` = two or three equal 44px cells, the active one filled ink; the mic is a 44x44 square (filled ink on a dark field, outlined when idle, `aria-pressed` fills it red). Chips are 36px pills with a red x, kept at least 8px apart so the tap area stays usable.
5. Hierarchy: view titles 32px ExtraBold with -3% tracking, huge numerals (shutdown count, 56px red) for the one number that matters, labels in 11px bold caps grey with 8% tracking, body 14-15px Regular. Red `#e4002b` is only for the active tab underline, warnings/overdue, the shutdown and AI rules, links and chip x; everything else is ink, grey `#6b6b6b` or `#ededed`.
