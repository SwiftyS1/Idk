# Worker ideas: focus, follow-ups, meetings

Persona: a full-time worker drowning in email and meetings, who wants to protect focus time and stop dropping follow-ups. Only the page's capabilities are used: Gmail search/read/draft, Calendar list/create, Drive search/read, Claude, private storage, dictation. No push, no background runs, no sending mail, no side-hustle features.

## 20 ideas

1. Focus block: one tap books the longest free stretch as "Focus".
2. Dropped follow-up finder: finds threads where you asked something and got no reply.
3. Meeting prep card: a brief per event, built from Drive and Gmail.
4. Decline-with-alternatives drafter: writes a polite reply to an invite with two open slots.
5. Dictate-to-task: speak a to-do, Claude pulls out the due date.
6. Meeting-load meter on Today: hours in meetings vs focus this week.
7. Buffer maker: adds 10-minute gaps between back-to-back meetings.
8. Waiting-on list: tasks that wait on other people, with age in days.
9. Shutdown check: at end of day, unfinished tasks are moved to tomorrow in one tap.
10. Dictate-to-event: "lunch with Sam Thursday 1pm" becomes a confirmed calendar event.
11. Inbox sprint: one email at a time, with Draft, Task, or Skip buttons.
12. Conflict check: flags an invite that overlaps a focus block.
13. Reply-tone picker: rewrites a draft as short, neutral, or warm.
14. Attach Drive file to task: links the doc you need to the task it belongs to.
15. Decision log: dictate a decision after a meeting, saved with the date.
16. Recap before the meeting: one-line summary of the last thread with each attendee.
17. Decline reasons library: saved phrases in prefs for common no-thanks replies.
18. Focus timer: an in-page timer that counts only while the tab is open (no alerts).
19. Monthly time report: how many hours went to meetings, and with whom.
20. Quiet-hours mode: Today hides inbox counts outside chosen hours.

## Best six

### 1. Focus block (from idea 1)
- **User story:** "I have a big task and no time for it. I want two protected hours this week without hunting through my calendar."
- **UI:** On the Today tab, tap "Find focus time". The page shows the three longest free slots in the next 3 working days, each with a "Book" button. Tap Book, check the title ("Focus") and the time, then tap Confirm.
- **Connector:** Google Calendar `list_events` (the next 3 days), then `create_event` only after the confirm tap.
- **Why it beats doing it by hand:** It finds the gaps for you. Nothing is booked without a confirm.

### 2. Dropped follow-up finder (idea 2)
- **User story:** "I asked a colleague for something last week and forgot. I want a list of those before they become my problem."
- **UI:** On the Tasks tab, tap "Check sent mail". The list shows threads with a "Waiting on them" tag, each with age in days. Tap "Add task" to save one to Tasks, or "Dismiss".
- **Connector:** Gmail `search_threads` with a query such as `in:sent older_than:3d` (I assume this query form works). Claude `json` labels each thread as a question or a request. Then `get_thread` for the reply address if a draft is needed.
- **Why it beats doing it by hand:** Scanning your sent folder by eye is slow, and it is the part people skip.

### 3. Meeting prep card (idea 3)
- **User story:** "I have a meeting in 20 minutes and I don't remember what it was about."
- **UI:** On the Calendar tab, tap an event, then "Prep". The page shows a short brief: last email with each attendee, plus any Drive files whose titles match the event name. Each source is a link.
- **Connector:** Calendar `get_event`, Gmail `search_threads` for each attendee's address, Drive `search_files`, then Claude to summarize (tap only).
- **Why it beats doing it by hand:** It gathers three apps into one card, and you read it in under a minute.

### 4. Decline with alternatives (idea 4)
- **User story:** "Someone invited me to a meeting that clashes with focus time. I want a polite no with two options, not a blank reply box."
- **UI:** In the Inbox tab, open an invite and tap "Reply with options". Pick two free slots from the list (tick boxes), then tap "Create draft". The draft opens in Gmail; the page never sends it.
- **Connector:** Calendar `list_events` for free slots, Gmail `get_thread` for the reply address, Gmail `create_draft` with `replyToMessageId`.
- **Why it beats doing it by hand:** You get a reply that already has real times in it. The draft is only saved, not sent.

### 5. Dictate-to-task (idea 5)
- **User story:** "I think of a to-do while walking between meetings. I want to say it and have it filed correctly."
- **UI:** On the Tasks tab, tap the mic and speak. The page shows the text and a parsed card (title, due date, person). Tap Save to add it, or edit the card first.
- **Connector:** Dictation, then Claude `json` for the title and due date, then private storage (`tasks`).
- **Why it beats doing it by hand:** Typing on a phone is slow. Claude turns "send the budget to Priya by Friday" into a dated task.

### 6. Meeting-load meter (idea 6)
- **User story:** "I can't tell whether this week is all meetings. I want a number that tells me before I agree to another one."
- **UI:** On the Today tab, a card shows a meter: "Meetings 14 h, focus 6 h, this week." Tap it for a list of the meetings and a "Add 10-min buffers" button. Buffers are created only after the confirm tap.
- **Connector:** Calendar `list_events` for the current week (no Claude call needed), then `create_event` for buffers.
- **Why it beats doing it by hand:** You see the load at a glance, and it costs no extra AI calls.
