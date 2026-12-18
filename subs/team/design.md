# Subs: design brief ("Wallet Violet")

Feel: a 2026 fintech app (Copilot Money, Rocket Money, Apple Wallet), but lighter and friendlier for a student.
Calm surfaces, one violet accent, big rounded numbers, coloured initial avatars, no stock-photo logos.
Compatible with the Daylight shell copied from ../assistant (same token names, `light-dark()`, `--c/--ct/--cx/--con`, `.card/.chip/.seg/.meter/.big/.empty`, bottom tab bar, bottom-sheet modal). Only the section colour changes: the whole app sets `--c` to the violet. Safety rules in CONTRACT.md apply (PA.h only, no innerHTML, https links via PA.safeUrl).

App icon concept (Canva): https://www.canva.com/M/MAHeFmcd1Uc (image copy: /tmp/claude-0/s/911279228487/scratchpad/subs-design/icon-concept.png). Violet rounded square, white renewal arrow loop around a gold coin. Concept only; the in-app header uses an inline SVG of the same idea (repeat icon in a violet chip).

## 1. Tokens (drop into app.css :root; names match the shell)
Neutrals are unchanged from Daylight: `--bg` #f6f5f2 / #0f1115, `--card` #fff / #191c22, `--card2` #f0eee9 / #222630, `--ink` #17181c / #f3f3f5, `--muted` #5f6270 / #a3a7b3, `--line` rgba(23,24,28,.09) / rgba(255,255,255,.09).

Accent (replaces the section colours; set `--c:var(--violet)` on :root):
| Token | Light | Dark | Use |
|---|---|---|---|
| `--violet` (fill) | #5b4bdb | #6f5ff0 | primary buttons, ring fill, selected tab |
| `--violet-on` | #ffffff | #ffffff | text on fill |
| `--violet-t` (tint) | #ece9ff | #26214f | chips, tab pill, soft panels |
| `--violet-x` (text-safe) | #5b4bdb | #b3a8ff | links, accent text, icons on card |

Contrast (computed, WCAG): white on #5b4bdb 6.04:1 (AA, also AAA-large); #5b4bdb on tint #ece9ff 5.09:1; dark: white on #6f5ff0 4.59:1 (AA normal), #b3a8ff on card #191c22 8.1:1, on tint #26214f 7.05:1. Do not use a lighter dark fill than #6f5ff0 (#7767f2 fails at 4.19).
Status: danger #e5484d fill, `--dangerx` #c42a30 / #ff8a8e text (4.94:1 on #fdecec), `--dangert` #fdecec / #3a1c1e; success `--green` #15803d, `--green-x` #146f3f / #4fd08a, tint #e3f5ea / #15301f; urgent/warn text `--warnx` #8a4b00 on `--warnt` #fff1d6 (6.09:1), dark #ffc666 on #3a2a10 (8.9:1).

Category colours (12, one per category in the data model). Each has `x` (text/icon/bar colour) and `t` (tint), light and dark. All x/t pairs are at least 4.9:1 in light and 7:1 in dark, and x is at least 5.6:1 on white (bars/donut slices have 3:1 against the card, as non-text UI needs).
| Category | light x | light t | dark x | dark t | Glyph (icon name) |
|---|---|---|---|---|---|
| Streaming | #a81d42 | #fde8ee | #ff8da8 | #3a1a24 | play (add) |
| Music | #8f2fa6 | #f7e8fb | #e7a4f5 | #35183c | note |
| Software | #2a4bc0 | #e8eeff | #9db4ff | #1a2340 | grid |
| Cloud storage | #0a6f96 | #e1f4fb | #7fd0ee | #102f3b | cloud |
| News | #4b5260 | #eceef2 | #bcc3d0 | #262a33 | file |
| Fitness | #17753f | #e3f5ea | #7fdca3 | #15301f | heart |
| Gaming | #5b3fd0 | #ece8ff | #b8a8ff | #241d4a | gamepad |
| Shopping | #a84a08 | #fdeedf | #ffb27a | #3a2416 | bag |
| Food | #7d6200 | #fbf3d0 | #f0d35c | #352d10 | fork |
| Education | #056b64 | #dcf5f2 | #6fddd2 | #12302c | book |
| Phone & internet | #a03a1a | #fbe7df | #ff9f84 | #3a1d16 | signal |
| Other | #665a4e | #f1ede8 | #cdbfb2 | #2b2622 | tag |
Colour-blind safety: 12 hues cannot all be told apart by colour alone, so colour is never the only cue. Charts always have direct labels or a legend with the glyph, values on the largest 5 slices, segments separated by a 2px `--card` gap, and a top-6 + "Other" rollup in the donut. Hues alternate warm/cool and light/dark neighbours (red, purple, blue, cyan, grey, green, violet, orange, olive, teal, brown) to stay separable under deuteranopia/protanopia; adjacent donut slices should not be Music/Gaming or Education/Cloud storage (reorder by amount, and if neighbours clash swap the pair).
Avatar colour for a service = its category `x` as background with white text only when contrast is 4.5:1 (all light `x` values pass on white: min 5.63). In dark, avatar = `t` background with `x` letter. Avatar letter = first letter of name, uppercase, 700 weight.

Shape and spacing:
- Radius: `--r1` 10 (inputs, small chips), `--r2` 14 (rows, buttons inside cards), `--r3` 20 (cards, sheets top), pill 999 (buttons, chips, segmented). Avatars are 40px squircles (`border-radius:12px`) in rows, 48px in the sheet header, 28px in timeline.
- Spacing scale (px): 4, 8, 12, 16, 20, 24, 32. Card padding 18-20; gap between cards 12; view side padding 16.
- Shadows as Daylight (`--sh1/--sh2`); dark mode uses 1px `--line` borders.
- Type (Plus Jakarta Sans, system fallback, tabular-nums for money): hero number 48/800 (-0.03em), page title 30/800, section title 18/700, row title 16/600, body 16/400, meta 13/500 muted, chip 12/700 (no all-caps, no tracking), button 16/600. Currency symbol in the hero is 24/700 and baseline-aligned; cents are 24/700 muted.
- Motion: 160-240ms `--ease`; ring/bars animate on first view (800ms ease-out), numbers count up with `PA.fx.countUp`; all off under reduced motion.

## 2. Overview
1. Top bar: app name "Subs" with repeat-icon chip left, date right (as the shell).
2. Hero card (the one big picture): small label "This month" with a `.seg` toggle `Monthly | Yearly` (aria-pressed/role tabs; default Monthly). Under it the big total (48px). A line below: "12 active subscriptions, 2 on trial". Right of the number, a 72px progress ring (stroke 8, round caps) showing total / monthlyBudget; inside: percent. Under the ring/hero a caption: "$38 left of $120 budget" or, over budget, "$14 over budget" with the ring and text switching to danger (ring never exceeds 100% visually; an outer 2px danger arc signals overflow). With no budget set: a ghost button "Set a monthly budget" replaces the ring. Yearly view multiplies by 12 (weekly x52/12, quarterly /3, yearly /12 for the monthly figure) and the ring caption becomes "of $1,440/yr budget".
3. Trial cards (only when any trial exists): horizontal scroll-snap row (or stacked on wide). Card 220x112: avatar, name, "Free trial", countdown in days as a large number ("5 days left"), price after trial ("then $9.99/mo"), and a `Cancel helper` ghost button. Urgent (<= 3 days): tint `--warnt` background, warn-coloured countdown text, a clock icon, text "Ends tomorrow" / "Ends today", and a 2px `--warnx` border so urgency is not colour-only. Past end date: danger tint, "Trial ended, now billing".
4. Upcoming renewals, next 30 days, grouped by week with sticky small group headers: "This week" (through Sunday), "Next week", "Later in 30 days" plus the group total on the right ("$42.97"). Each row: 28px avatar chip, name, cycle chip, relative date ("Tomorrow", "Fri, Dec 26") and the amount. A thin vertical timeline line (`--line`) joins 8px dots at the left of each row; today's dot is violet filled, others hollow. Empty week shows nothing; empty overall shows the empty state.
5. Insight cards (max 2 on Overview, link "See all insights"): e.g. "You could save $94/yr" (rarely used), "Spotify price went up 11%". Each card has a tinted icon chip, one sentence, one action button.

## 3. Subscription row anatomy (used in lists everywhere)
Min height 64px, padding 12/16, inside a `.list` card with hairline separators. Left to right:
- Avatar 40px squircle (category colour, initial).
- Middle: line 1 name (16/600, truncate with ellipsis); line 2 meta (13 muted): cycle chip ("Monthly"), then "Renews Jan 4" (or "Ends Dec 21" for trial, "Paused", "Cancelled Nov 2"). Never wrap to more than 2 lines.
- Right (right-aligned, tabular): amount 16/700 ("$9.99"), under it "/mo" 12 muted; or a status chip when status is not active.
- Status chips: Trial (violet tint), Paused (grey tint), Cancelled (grey, strikethrough amount), Price up (warn tint, arrow-up icon), Unused? (warn tint, eye-off icon). Chips always have icon + text.
- Whole row is a button (role button, 44px+), pressed state scale .98; chevron appears on wide screens only.
Filters above the list: `.seg`-like chip row (All, Active, Trials, Paused, Cancelled) and a sort select (Next date, Price, Name). Search field optional.

## 4. Detail sheet (bottom sheet on phone, centred dialog on wide)
Sticky head: 48px avatar, name, vendor under it, round Close button. Sections, each a titled block (18/700):
1. Summary: large amount with cycle, next renewal date, status chip, "Total paid so far" if startDate exists. Buttons: Edit (ghost), Pause/Resume.
2. Price history: sparkline (SVG, 280x56, 2px violet line, dots at each change, last dot filled, no axes), caption "Up $2 since Mar 2025 (+11%)" with the warn chip if it rose, "No price changes" otherwise. Needs >= 2 points, otherwise just "Price has not changed since we started tracking."
3. How often do you use it? Three-option `.seg` radios: Often, Sometimes, Rarely (role radiogroup, arrow-key nav). Saves immediately; Rarely feeds the savings cards.
4. Cancel helper (card with violet tint border-less): header with a "from your email" or "official help page" source chip (curated vs email, per contract). Numbered steps 1-4 (circles 24px, violet tint) written by the curated list, e.g. "Sign in", "Open Account", "Choose Cancel membership", "Keep the confirmation email". Primary button "Open official page" (opens only via PA.safeUrl, new tab, rel noopener; arrow-up-right icon). Secondary button "Draft cancellation email" (mail icon): opens the confirm dialog showing To, Subject and "It will not be sent. A draft will be saved in Gmail." then saves via create_draft. Fine print: "We never cancel for you."
5. Remind me: button "Remind me before it renews" with a select of days (1, 3, 7). Confirms a calendar event with title/date/time (PA.confirm), then shows "Reminder added" with a check. Disabled with a one-line explanation when the date has passed.
6. Danger zone: "Mark as cancelled" (asks for confirm, sets cancelledAt, moves out of totals) and "Delete" (danger text).

## 5. Find screen (Gmail scan)
- Intro card (first time): sparkle chip, title "Find subscriptions in your email", one line "We read receipt-style emails only when you tap Scan. Nothing is saved until you approve it.", primary pill button "Scan my Gmail". Below, small muted line with last scan date.
- Scanning: the same card turns into a progress block: spinner, step text ("Searching receipts", "Reading 24 emails", "Asking Claude to sort them"), a determinate 10px `.meter` when counts are known, and a Cancel scan ghost button. `aria-live="polite"` for step text.
- Review list: header "We found 7" with Select all / Select none links; each result is a row-card with a 24px round checkbox (violet fill, white tick), avatar, name, price + cycle ("$9.99 / month"), next date guess, a confidence chip (High = green tint with check, Medium = warn tint with info, Low = grey tint with question icon; text always shown), and under it a muted 13px "Why we think so" line ("3 receipts from netflix.com, last on Dec 3, $15.49") with a small "Edit" ghost for fixing name or price. Duplicates already tracked show a grey "Already in your list" chip and an unchecked disabled box. Low-confidence rows start unchecked; High and Medium start checked.
- Sticky bottom action bar above the tab bar: "Add 5 subscriptions" primary (disabled at 0), and "Dismiss unchecked" ghost which stores dismissed vendor keys. After adding: toast and confetti burst (once), then the list view.
- Error: `.err` card with retry. No Gmail connection: card explaining the permission with a button that starts the connect flow only after a click.

## 6. Insights
- Spend by category: donut (200px, 28px stroke, 2px gaps) with centre text of the total; legend list beside/below with glyph, name, amount, percent, sorted by amount. A "By category | By service" toggle swaps to a horizontal bar chart (top 8, bars rounded 6px, direct amount labels). Tap a slice/bar to highlight and show a tooltip card at the bottom (touch friendly, not hover only).
- 12-month projection: column chart of upcoming 12 months (rounded tops, violet bars, current month solid, others 70% tint), yearly renewals shown as stacked darker segment so annual spikes are visible. Caption "Next 12 months: $1,382 (avg $115/mo)". Axis labels month initials, values on tap.
- Price increases: list of rows with avatar, "Spotify" and "$9.99 to $11.99 (+20%)", date changed, warn chip. Empty: "No price changes spotted".
- "You could save" cards: a stack of cards with a green tint icon chip (coins), headline "You could save $94/yr", body "You marked Audible as rarely used" or "Netflix and Disney+ overlap (Streaming)", the service avatars, and the button "See cancel steps" (opens the detail sheet, never cancels). Top card shows total potential savings "Total possible savings: $212/yr" as a green `.big` number. Duplicate detection copy is hedged ("may overlap").
- Honest labels: all figures are estimates from the details you saved.

## 7. Empty states (96px inline SVG in violet tints + one title, one line, one primary button)
- No subscriptions (Overview/Subscriptions): stacked-cards illustration, "No subscriptions yet", "Find them in your email or add one by hand.", buttons "Scan my Gmail" (primary) and "Add manually" (ghost).
- No renewals in 30 days: calm calendar, "Nothing renews soon", "Enjoy the quiet month."
- No trials: omit the section (no empty card).
- Find with zero results: magnifier, "No subscriptions found", "Try again after a receipt arrives, or add one by hand."
- Insights with < 2 subs: chart outline, "Add a few subscriptions to see insights".
- No savings found: green check, "No easy savings right now".
- Cancelled filter empty: "Nothing cancelled yet".
- Error and offline states use the shell `.err`.

## 8. Dark mode
Follow the shell: `color-scheme: light dark`, `light-dark()` for every token above, `data-theme` override. Dark rules: no shadows (1px `--line` borders), fills use the dark violet #6f5ff0, text/icon accent uses `--violet-x` #b3a8ff, tints are deep (#26214f), avatars become tint background with the category dark `x` letter, donut/bars use the dark `x` colours (all at least 7:1 on card), sparkline line `--violet-x`. Skeleton shimmer is a subtle `--card2` to `--line` sweep (static under reduced motion). Test both modes at 360px and ~700px.

## 9. Build notes for the engineer
- Copy shell CSS from ../assistant/app.css, then override the section tokens with the violet set above, delete other section colours. Tabs: Overview=home, Subscriptions=list, Find=search (sparkle badge when never scanned), Insights=pie. Icons beyond the shell list: play, note, grid, cloud, heart, gamepad, bag, fork, book, signal, repeat (exists), coins (exists).
- Tests hooks to keep: roles, aria-labels, `#modal`, `#toast`, `#tabs [role=tab]`.
- No emoji, no gradients, no all-caps tracking, no accent bars on cards.
- Canva: connector worked; generate-image returned a usable concept (link above). Figma/Gamma not needed.
