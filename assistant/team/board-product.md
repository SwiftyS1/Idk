# Board seat: Product lead / daily power user

Lens: what makes me open this app every morning and again at 5pm, with no push, no background runs, no sending mail.
Constraint that shapes everything: the app only runs when opened, so the habit loop must be "open it, get value in under 5 seconds".
(No web research run; judgment from the codebase: Today brief, shutdown, review, Ask, follow-ups, focus time, meeting prep already exist.)

## 12 ideas
1. **Open-and-go Today (auto brief + "Next up")**. Pitch: on open, the brief and the one next thing (event or task) render with no click; cached per day, one Claude call at most.
   Why: removes the button between me and value; the daily open becomes the payoff. Uses: Calendar, Tasks, Claude, store. Effort M. Risk: auto-calling connectors/Claude on open conflicts with the "only on click/tab open" rule; needs a contract exception limited to first open of the day, with cache.
2. **Capture anywhere: global quick-add + voice**. Pitch: a persistent "+" (and key `c`) on every tab: type or dictate "dentist Thu 3pm ~30m", routed to task or calendar event with chips to confirm.
   Why: capture speed decides whether I trust the app. Uses: dictation, Claude parse, Calendar create_event (confirmed). Effort M. Risk: ambiguous task-vs-event routing; wrong guesses erode trust.
3. **Inbox sprint (one at a time)**. Pitch: card stack of unread: Draft reply / Make task / Snooze / Archive-lite (mark done locally), 10 emails in 2 minutes.
   Why: turns the dreaded inbox into a game with an end; best repeat-use loop. Uses: Gmail search/get_thread/create_draft, Claude. Effort M. Risk: "done" can't change Gmail (no label/archive tools), so local-only dismissed list can drift from real inbox.
4. **Waiting-on list**. Pitch: tasks tagged "waiting on Sam" with age in days; auto-suggest from follow-ups view; Today shows the oldest.
   Why: the dropped balls are what hurt; ties Inbox and Tasks together. Uses: store, Gmail sent search. Effort S. Risk: staleness if I forget to clear them.
5. **Plan my day (time-blocked)**. Pitch: one tap proposes a schedule: tasks with estimates slotted into free gaps around events; accept all books as calendar events after confirm.
   Why: Sunsama/Motion-style core ritual; converts a list into a day. Uses: PA.freeSlots, Calendar create_event, Claude for ordering. Effort L. Risk: booking many events at once; needs batch confirm, dedupe and an undo story (no delete_event tool).
6. **Streak-lite and "day closed" ritual**. Pitch: shutdown completes a quiet ring/leaf; show "4 days closed" (dismissible), plus a gentle sound on close.
   Why: habit loop with a reward at the end of the day, without Todoist-karma pressure. Uses: store prefs, fx/sounds. Effort S. Risk: streak guilt; must forgive missed days (weekly, not daily, count).
7. **Bills radar on Today**. Pitch: strip "Netflix $15 Fri, Rent $1,200 in 5d" and month-to-date left to spend, from the Gmail bill scan results.
   Why: money glanceability makes Money tab sticky; daily "safe to spend" is a classic habit number. Uses: store money, Gmail scan. Effort S. Risk: wrong nextDate extraction by Claude shows bad dates; show source and edit.
8. **Meeting prep auto-card for next meeting**. Pitch: Today shows "Standup in 25 min" with a Prep button prefilled; prep cached per event so reopening is instant.
   Why: the time-sensitive hook that pulls me in before a meeting. Uses: Calendar, Gmail, Drive, Claude. Effort S (exists in calendar.js, surface it). Risk: stale cache vs new threads; show "prepped 9:12".
9. **Search-everything bar (Cmd-K)**. Pitch: one palette: jump to tab, add task, ask a question, open a thread; Ask results stream beneath.
   Why: speed and power-user feel (Superhuman, Linear). Uses: Ask pipeline, store. Effort M. Risk: duplicating Ask logic; keep it a thin router.
10. **Draft assist in reader**. Pitch: in an email, tone picker (short/neutral/warm) and "reply with 2 open slots" pulling free times from calendar, saved as draft only.
   Why: replying is the biggest time sink; slots-in-reply is something Gmail alone cannot do. Uses: Gmail get_thread/create_draft, PA.freeSlots, Claude. Effort M. Risk: wrong timezone in suggested slots; draft body never auto-sent, label clearly.
11. **Weekly review that carries forward**. Pitch: Sunday review also proposes next week's top 3 outcomes, saved and shown as the Today hero subtitle all week.
   Why: gives the week a spine and a reason to return Sunday and Monday. Uses: store prefs, Claude, Calendar. Effort S. Risk: goals ignored after Tuesday; show progress against them.
12. **Home-screen / installable shell and offline last-known**. Pitch: PWA-style cached last Today, instant paint, "Updated 8:02" while connectors refresh.
   Why: speed to first paint is retention; blank loads kill the habit. Uses: store/local cache. Effort M. Risk: artifact sandbox may not allow service workers; fall back to in-memory/prefs cache of last render.

## Top 3
1. **#1 Open-and-go Today** (with #8 next-meeting card): the whole product bet is "open, instantly useful". Riskiest: contract rule on auto calls; propose a once-per-day, cached exception.
2. **#3 Inbox sprint**: the strongest repeatable loop and biggest pain removed; ends in a clear finish line. Riskiest: no archive tool, so progress is local only.
3. **#2 Capture anywhere (voice + chips)**: speed to capture drives trust and daily use. Riskiest: task-vs-event misrouting, mitigated by confirm chips.

Runner-up: #6 day-closed ritual (cheap, adds the reward moment), #4 waiting-on (S effort, high value).
Guardrails for all: no sends, writes only after PA.confirm, no side-hustle or hustle language, every feature must work empty (no starter data) and at 360px.
