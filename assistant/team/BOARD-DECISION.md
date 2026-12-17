# Board decision: Release 5 slate

Six board seats (product, design, AI, student user, trust/a11y, market) brainstormed ~70 ideas
(team/board-*.md). The chair picked the seven where seats overlapped and that fit the safety rules.

| # | Feature | Seats that asked | Effort |
|---|---|---|---|
| 1 | Command bar + approval tray: type or say "add gym 6pm tomorrow, tell Sam I'm late, $12 lunch" → Claude stages actions (task / event / draft / expense), each shown as a card you Approve or Skip. Opens with Ctrl/Cmd+K or a floating + button. | AI, product, user | M |
| 2 | Trust centre: activity log of every connector call and Claude prompt ("what Claude saw"), visible sync status, undo on every delete. | trust, AI | S |
| 3 | Make it yours: settings sheet with accent colour, greeting style, sounds, and a 3-step first-run welcome (name, hours, what matters) that also stores approved "things Claude should know" memory. | design, AI, product | M |
| 4 | Money: payday check ("does rent clear before next pay?") with a pay-cycle setting, and receipt auto-categorise that learns from your corrections. | user, market, AI | M |
| 5 | Today: bills due within 2 days at the top with Mark paid; a calm "done for the day" sign-off that rolls unfinished tasks forward. | user, market, design, product | S |
| 6 | Inbox sprint: one email at a time with Draft reply / Make task / Skip, and a progress bar. | product | S |
| 7 | Illustrated empty states for every tab. | design | S |

Not now: moving or deleting calendar events (needs the update/delete tools, more risk); streaks
that guilt; auto-sending anything.

Rules for every feature: a write still needs a click and a confirm; email, file and calendar text
sent to Claude goes through PA.ai.data and is marked as data; Claude's JSON is validated against a
whitelist before anything is staged; nothing extra about the user is stored beyond what the feature
needs; reduced motion and mute respected.
Release 5 board review deck (Gamma): https://gamma.app/generations/gen_56ov0kjL2UaL1ruCRwa0K?source=mcp&client=claude

FigJam board (created, still blank: Figma Starter-plan MCP call limit hit before content could be added): https://www.figma.com/board/jhab5kKkTt2VG3d3D7BWsf

## Build contract (Release 5)
- `settings.js` (new): `PA.settings.open()` opens the settings sheet; `PA.memory.text()` returns approved
  "things Claude should know" (max ~600 chars, plain text) or ''. Pref key `settings` holds
  {sound, accent, greeting, name, hours, focus, memory:[strings], welcomed}. Accent applies by setting
  `data-accent` on <html> (values: sun, blue, teal, rose, green, indigo, or '' = per-tab colours).
  First-run welcome (3 steps) shows once when `welcomed` is not set, only after the first user click
  on the page or from Today's prompt — never blocking tests: it must not open automatically on load.
- `core.js`: activity log `PA.activity.list()` (last 200 entries {t, kind:'connector'|'claude', server,
  tool, summary, prompt?(first 2000 chars of what Claude saw)}), kept in memory + pref `activity`
  (last 50, without prompt bodies); `PA.activity.open()` shows the Trust centre sheet; sync status
  dot in the app bar (saved / saving / offline / local only); a gear button (aria-label "Settings")
  calling `PA.settings?.open()`; `PA.ai` prepends `PA.memory?.text()` as "About the user (they wrote
  this): ..." to prompts when non-empty.
- `commands.js` (new): command bar opened by Ctrl/Cmd+K or a floating "+" button (aria-label
  "Command bar") above the bottom bar; input + mic; Claude returns JSON
  {actions:[{type:'task'|'event'|'draft'|'expense'|'income', ...}]} validated against a whitelist;
  each staged as a card with Approve / Skip; Approve runs the same safe path the module uses
  (tasks via PA.store.put('tasks'); events via Google Calendar create_event after PA.confirm; drafts via
  Gmail create_draft after PA.confirm — never send; money via PA.store.put('money')). Results toast + sound.
