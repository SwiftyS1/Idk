# UI research: patterns from loved apps (for Release 3 "Daylight")

Method note: web search returned thin, mostly third-party or vendor material. Items marked (src) are backed by
the linked page; items marked (known) are widely observable app behaviour that I could not source in this
session and should be treated as design judgment, not verified fact. Everything is buildable in plain HTML/CSS/JS.

Sources used:
- Things teardown: https://blakecrosley.com/guides/design/things
- Perplexity citations: https://aiuxplayground.com/teardowns/perplexity/citations , https://ai-design-patterns.pages.dev/teardowns/perplexity/citations , https://blakecrosley.com/guides/design/perplexity
- YNAB progress bars: https://www.ynab.com/blog/progress-bars
- Copilot Money: https://copilot.money/ , https://www.thepennyhoarder.com/budgeting/budgeting-copilot-money-review/
- Structured: https://apps.apple.com/us/app/id1499198946
- Fantastical: https://apps.apple.com/us/app/fantastical/id718043190
- Superhuman: https://blog.superhuman.com/how-to-split-your-inbox-in-superhuman/ , https://www.zapier.com/blog/superhuman-email
- Planner comparison (Todoist/TickTick/Sunsama): https://sunsama.com/compare , https://clickup.com/blog/daily-planner-apps/

## Today
- Open on one calm hero with a one-line status ("3 tasks, 2 meetings, $40 due"), then 3 tiles. Do it like Structured, whose whole value is "the day at a glance" on a single timeline. (src: Structured link)
- Merge events and tasks on one vertical timeline with a "now" marker line that sits at the current time; scroll it into view on load, like Structured. (src: Structured link)
- Treat the day as a ritual with a start and an end: "Plan my day" in the morning card, "Shutdown" card in the evening, like Sunsama, which has no streak pressure, just a calm close-out. (src: Sunsama compare)
- Make the sky hero time-aware (greeting text and gradient swap at 5/11/17/21h), like Apple Weather's changing backdrop. (known)
- Progress as a ring in the tile (done/total today), animate the stroke from 0 on first paint, like Apple Fitness rings. (known)
- Show only the next 1 thing big ("Next: Standup in 25 min") and collapse the rest; one primary thing beats a dashboard of equals, like Things Today. (known)
- Morning brief gets a skeleton shimmer while loading, then fades in; never a blank card.
- Evening state: when all tasks are done, swap the hero line for a short sign-off ("All clear. Enjoy the evening.") like Things' empty Today. (known)

## Tasks
- Completion is a three-beat reward: circle fills, tick draws, row slides away and the gap closes (~500ms total), like Things 3. Add a soft sound/haptic only if the user opts in. (src: Things link)
- Quick-add is a pill field pinned at the top with natural-language hints ("tomorrow 5pm !high #work"), parsed live into chips under the field, like Todoist. (known; Todoist natural-language input noted in Todoist reviews, Sunsama compare link)
- Group by Today / Upcoming / Someday with soft headers and counts; no boxes around every task, like Things. (known)
- Due text is colour-coded (overdue rose, today sun, later muted) and the flag is the only other colour on the row; keeps rows scannable, like Todoist priorities. (known)
- Lightweight motivation instead of a score wall: a small "5 done today" line or optional streak, like Todoist karma/trends but quieter; Sunsama deliberately has none, so keep it dismissible. (src: Sunsama compare link)
- Undo toast after complete/delete ("Done. Undo") instead of confirm dialogs, like Things/Todoist. (known)
- Empty state: small illustration, "All clear", one line, one button ("Add a task"). Never a bare "No tasks".
- Offer a Today/Upcoming/All segmented control rather than many tabs; TickTick shows how many views overwhelm, so ship 3. (src: planner comparison link)

## Inbox
- Avatar circle with initials on a colour hashed from the sender address; unread = bold subject plus a small dot, read = regular and muted. (known; Superhuman/Spark style)
- One-line AI summary instead of the raw snippet where available, like Superhuman's "instant 1-line summaries". (src: Gmail comparison via https://superhuman.com/agents/email-assistant/gmail)
- Split into user-meaningful groups (Needs you / Updates / Newsletters) as a segmented control with counts, like Superhuman's split inbox. (src: split inbox link)
- Bundle low-value mail into one collapsible card ("12 newsletters") with an icon, like Spark Smart Inbox. (known)
- Triage actions on the row: Done / Snooze / Reply as 44px buttons revealed on tap or via keyboard (e, h, r) like Superhuman. (src: zapier link for shortcuts focus)
- Inbox zero state: celebratory but quiet ("Nothing needs you"), count bubble on the tab disappears.
- Draft replies appear as an indigo Claude card inside the thread with Edit / Copy; never auto-send (CONTRACT.md).
- Time right-aligned, tabular-nums; today shows clock time, older shows weekday/date.

## Calendar
- Horizontal week strip of day pills (weekday letter over date number); selected day filled, today ringed, dots under days that have events, like Fantastical/Notion Calendar. (known; Fantastical has day/week/month views, src link)
- Agenda default: time column on the left, event card on the right with a 4px colour bar from the calendar colour; all-day events as chips at top. (known)
- Custom per-calendar colours are expected by users; map each calendar to a stable colour and show it in a legend. (src: Fantastical link, "custom event colors")
- Day view as a rounded-block timeline with a live "now" line and auto-scroll to now, like Structured. (src: Structured link)
- Show gaps: "Free 2:00 to 4:00" rows between events so planning is visible, like Sunsama/Structured. (known)
- Natural-language add ("lunch with Sam Fri 1pm") that previews the parsed event before saving, like Fantastical's signature input. (known)
- Join links (Meet/Zoom) as a pill button on the event when within 15 minutes.
- Swipe or arrow buttons to change week with a 160ms slide, not a hard swap.

## Money
- Lead with one hero number, "left to spend this month", big and tabular, with a bar/ring under it; this single figure is the pitch of apps like PocketGuard's "Leftover" and is the Copilot-style glanceable answer. (src: NerdWallet/Penny Hoarder links)
- Category rows: coloured icon chip, name, "$X left" (not "$Y spent") and a thin meter; under-budget framed positively like Copilot's "under" figures. (src: copilot.money)
- Colour semantics: solid green = funded/fine, striped red = overspent, like YNAB progress bars; stripes keep it colour-blind safe. (src: YNAB progress bars)
- Rollover/leftover message ("$40 carried to next month") as a small positive note, like Copilot. (src: copilot.money)
- Upcoming bills as a short list with due chips ("in 3 days"), sorted by date, with a tinted chip when under 3 days.
- 6-month bars with rounded tops; current month in solid colour, past months tinted; tap shows value in a tooltip chip. (known)
- Subscriptions tile with monthly total and the next renewal; "unused" ones get a gentle flag. (known; Copilot/Monarch recurring view)
- Animate numbers counting up once (400ms) on first paint; skip under reduced-motion.

## Ask
- Big friendly prompt with sparkle and 3 to 4 suggestion chips drawn from the user's own data ("What's due this week?"), like Perplexity's follow-ups. (src: Perplexity guide)
- Answer in a Claude card with short paragraphs; inline numbered superscripts at the claims they support, tap to reveal the source. (src: aiuxplayground Perplexity citations)
- Sources as domain/type chips ("1 Gmail", "2 Calendar") under the answer plus a favicon-style stack with a count, expandable to full cards with title, source and date. (src: ai-design-patterns Perplexity teardown)
- Stream the answer with a visible "Reading your calendar..." step line before text, so the wait feels like progress. (known; Perplexity/Arc Search show search steps)
- Offer follow-up chips after each answer, like Perplexity. (src: Perplexity guide)
- Thumbs-down offers "Wrong source" separate from "Inaccurate", useful for debugging retrieval. (src: ai-design-patterns link)
- Errors and "I don't know" are a soft red card with a retry; say what was searched.
- Voice (mic) button sits in the input; keep input pinned above the tab bar on phone.

## Delight list (plain HTML/CSS/JS, no libraries)
1. Checkbox pop: CSS `@keyframes` scale 1 to 1.25 to 1 on the circle, SVG tick drawn with `stroke-dashoffset`, then row collapses via `grid-template-rows: 1fr to 0fr`.
2. Haptic-style feedback: `navigator.vibrate(10)` on complete (feature-detect, opt-out setting) plus `:active{transform:scale(.97)}` on every button.
3. Number count-up on hero figures with `requestAnimationFrame`, once per view visit.
4. Progress ring stroke animating from 0 via `stroke-dashoffset` transition on first paint.
5. Time-of-day sky: swap CSS custom properties by hour; sun/moon position set from the hour with `transform: translate`.
6. Staggered list entrance: each row fades up 8px with `animation-delay: calc(var(--i) * 30ms)`, capped at 10 rows.
7. Skeleton shimmer while loading (`background-position` animation), static under `prefers-reduced-motion`.
8. Confetti-free celebration: when the last task is ticked, hero line cross-fades to a sign-off and the ring gets a one-time glow (box-shadow pulse).
9. Undo toast that slides up, auto-dismisses in 5s with a thin countdown bar (`transform: scaleX` transition).
10. Tab switch: content fades in 8px; the selected tab's pill slides between tabs using a FLIP measure of `getBoundingClientRect`.
11. Greeting and empty-state copy that varies by time and state ("Good evening", "Nothing needs you"); rotate from a small array by date.
12. Subtle pull-to-refresh style spinner on the refresh button: the icon rotates once (`transform: rotate(360deg)`) on click.
