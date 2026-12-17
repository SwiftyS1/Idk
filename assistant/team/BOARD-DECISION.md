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
