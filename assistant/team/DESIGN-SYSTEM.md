# Release 3 design system: "Daylight"

The owner hates the Swiss timetable look (black rules, red, all-caps grid). Release 3 restyles the
whole app to feel like a shipped, loved phone app (think Things 3, Todoist, Sunsama, Copilot Money,
Apple Weather/Fitness, Superhuman, Notion Calendar): warm, rounded, colourful, alive, still calm.
Same features, same safety rules (CONTRACT.md), same test hooks. This file is the source of truth for
every agent; read it whole before editing.

## Idea
The app follows the sun. Today opens on a hero "sky" whose colours change with the time of day
(dawn peach, day blue, dusk coral to violet-free plum, night navy) with a simple illustrated sun/moon
and soft hills: that is the one picture. Every section has its own colour, like apps on a home screen.

## Tokens (app.css :root, light-dark())
- Ground `--bg`: #f6f5f2 / #0f1115.  Surface `--card`: #ffffff / #191c22.  Raised `--card2`: #f0eee9 / #222630.
- Ink `--ink`: #17181c / #f3f3f5.  Secondary `--muted`: #5f6270 / #a3a7b3 (AA on card).  Hairline `--line`: rgba(23,24,28,.09) / rgba(255,255,255,.09).
- Section colours (`--c` is set per view from these; each has a soft tint `--ct` for backgrounds):
  - Today  `--sun`   #ff8a3d  tint #fff0e5 / #3a2416
  - Tasks  `--blue`  #3d6bff  tint #e9efff / #1a2340
  - Inbox  `--teal`  #0f9f8f  tint #e2f6f3 / #12302c
  - Calendar `--rose` #ec4863  tint #fde8ec / #3a1a22
  - Money  `--green` #1e9e5a  tint #e3f5ea / #15301f
  - Ask    `--indigo` #5a5fe0 tint #ecebff / #22224a  (indigo, flat; no purple gradients anywhere)
- Danger #e5484d, warning #f5a524, success = --green.
- Radius: `--r1` 10px (inputs, chips), `--r2` 16px (buttons? no: buttons are pill 999px), `--r3` 22px (cards, sheets).
- Shadow: `--sh1` 0 1px 2px rgba(16,24,40,.06), 0 1px 3px rgba(16,24,40,.08); `--sh2` 0 12px 32px -8px rgba(16,24,40,.18). Dark mode: no shadows, use 1px `--line` borders.
- Type: "Plus Jakarta Sans" (Google Fonts, 400/500/600/700/800) with system-ui fallback. Titles 28–40px 800, -0.02em; section titles 20px 700; body 16px; small 13–14px. Numbers tabular-nums.
- Motion: 160–240ms cubic-bezier(.2,.8,.2,1). Checkbox tick pops + row fades; sheet slides up; tab content fades in 8px. All off under prefers-reduced-motion. Never animate filtered/blurred elements.

## Shell
- Phone (<760px): compact top bar (greeting-less: app name "Assistant" left, date right) and a
  BOTTOM tab bar, fixed, with 6 icon+label tabs, safe-area padding, selected tab coloured in its
  section colour with a soft pill behind the icon. Views get bottom padding so nothing hides behind it.
- Wide (>=760px): left sidebar rail 220px with icon+label tabs (pill highlight in section colour),
  content max 1080px.
- Keep ids/roles: `#tabs [role=tab]`, `#tab-<id>`, `#view-<id>`, `aria-selected`, arrow-key nav,
  `#modal`, `#modal-body`, `#toast`, `.dot` badge (now a small count bubble on the icon).
- Modal: bottom sheet on phone (rounded top 22px, grab handle, slides up, max-height 88vh, sticky
  head with title + round Close icon button), centred dialog on wide. Backdrop rgba(0,0,0,.35).
- Toast: dark pill floating above the bottom bar (phone) / bottom-centre (wide).

## Components (class names modules already use; restyle them, keep them working)
- `.card` white rounded 22px surface, 18–20px padding, `--sh1`. `.card h3` 17px 700 with optional
  leading icon chip (round 32px tint of `--c` with icon in `--c`).
- `button` = pill, 44px min height, 600 weight, `--card2` background, no black borders.
  `.primary` = filled `--c` (section colour) with white text. `.ghost` = text-only in `--c`.
  `.danger` = red text/tint. `.icon` = 44px round icon button. Pressed: scale(.97).
- inputs/select/textarea: 16px, `--card2` fill, no border, 12px radius, 2px `--c` ring on focus.
- `.list` rows: 56px+, 12–14px padding, hairline separators inside a card, title 16px 600,
  meta 13px muted below. Checkboxes: 24px round, fill `--c` with white tick, pop animation.
- `.chip`/`.tag`: rounded 999px, tint background, 13px 600.
- `.seg`: iOS-style segmented control, `--card2` track, white raised selected segment.
- `.meter`: 10px rounded track, fill in `--c`, over-budget turns danger.
- `.big`: 40px 800 tabular number. `.ai`: Claude text in a tint-of-indigo card with a small
  sparkle icon label "Claude". `.err`: soft red card with icon. `.empty`: centred illustration
  (simple inline SVG shapes in `--c` tints, 96px), title, one line, one primary button.
- `.spin`: small spinner in `--c`. Skeleton shimmer for loading lists (reduced-motion: static).
- Progress ring (new, `PA.ring(value 0..1, size, label)` from core): SVG circle stroke in `--c`.

## Icons
`icons.js` defines `PA.icon(name, size=20)` returning an inline SVG element (stroke currentColor,
1.8 width, round caps, 24 viewbox, original simple shapes). Names: sun, moon, check, check-circle,
list, inbox, mail, calendar, clock, wallet, coins, receipt, sparkle, search, mic, plus, x, chevron-right,
chevron-left, chevron-down, more, edit, trash, bell, flag, tag, repeat, sunrise, sunset, coffee, focus,
send, paperclip, file, link, arrow-up-right, filter, refresh, undo, star, alert, info, home, user, settings,
grip, calendar-plus, list-checks, pie, trend-up, trend-down, eye-off, bundle, reply.
Tabs: Today=sun, Tasks=list-checks, Inbox=inbox, Calendar=calendar, Money=wallet, Ask=sparkle.

## Per section ideas (from successful apps)
- Today: time-of-day sky hero with greeting, date and a one-line status ("3 tasks, 2 meetings, $40
  due"); the morning brief sits on the hero as frosted-free solid card; a row of 3 summary tiles
  (Tasks progress ring, next event, money left this month); Plan my day timeline with coloured
  dots; shutdown/review as friendly cards with icons.
- Tasks: Things-style: big title, quick-add as a rounded field with + icon, groups as soft section
  headers with counts, round checkboxes with pop, priority as coloured flag, tag chips, due in
  coloured text (overdue rose, today sun), swipe-free; empty state illustration "All clear".
- Inbox: Superhuman/Spark-like: avatar circles with initials in a colour hashed from sender,
  bold unread, snippet 1 line muted, time right; bundles as collapsible cards with icon.
- Calendar: Notion Calendar/Fantastical: horizontal week strip of day pills (selected filled rose),
  agenda with time column and coloured event bars, Day view timeline with rounded event blocks.
- Money: Copilot/Monarch: hero "left to spend this month" big number with ring or bar, category
  rows with coloured icon chips and meters, bills as upcoming list with due chips, subscriptions
  tile, 6-month bars with rounded tops in --green.
- Ask: big friendly prompt "Ask anything about your stuff" with sparkle, suggestion chips, answer
  in a Claude card with numbered source chips, sources as cards with type icons.

## Rules
- Build DOM only with PA.h / textContent (no innerHTML). SVG via document.createElementNS.
- Don't change behaviour, labels used by tests (button names, aria-labels, headings), or safety.
  If you rename visible text a test uses, update that test line in test/flows.js.
- No emoji icons, no purple gradients, no tracked capitals, no accent bars on cards.
- Works at 360px and ~700px with no sideways scroll; 44px targets; visible focus; AA contrast in
  light and dark (data-theme light/dark and prefers-color-scheme).

## Release 4: sound, effects and living visuals
- `sounds.js` (after icons.js): `PA.sound(name)` plays a short synthesized UI sound with the Web Audio API
  (no audio files, no network). Names: tap, tick (tab switch), toggle, add, complete, allDone, undo, delete,
  open (sheet), close, error, notify, send (draft saved), coin (income), spend (expense), event (calendar
  created), ready (Claude answer/brief ready), micOn, micOff. `PA.sound.enabled()` / `PA.sound.set(bool)`
  (pref `settings.sound`, default on), master volume low (peak about -18 dBFS), AudioContext created lazily on the
  first user gesture, never plays before one, never throws. `PA.haptic(kind)` = navigator.vibrate light
  patterns when sound setting is on and the API exists.
- `fx.js` (after sounds.js): `PA.fx.confetti({x,y,count})` (2D canvas overlay, pointer-events none, removed
  when done), `PA.fx.burst(el)` (small ring burst around an element), `PA.fx.shake(el)`, `PA.fx.pop(el)`,
  `PA.fx.countUp(el, from, to, ms, fmt)`, `PA.fx.stagger(container)` (children fade-up in sequence), global
  press ripple on buttons. Every effect is a no-op (or instant end state) under prefers-reduced-motion.
- Wiring (owned by the integrator): sound + fx on real user actions only; never on load or background refresh.
- Settings: a "Sounds" on/off icon toggle in the app bar / sidebar (aria-pressed, label "Sounds").
