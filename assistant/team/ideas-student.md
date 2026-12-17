# Student / young-adult ideas

Persona: part-time job, classes, chores, appointments, tight budget, mostly on a phone.

## 20 ideas

1. Bill radar: scan Gmail for bills and receipts, list amount and due date.
2. Dictate-to-plan: speak a messy day, get tasks and events to confirm.
3. Shift paycheck estimate: count work shifts on Calendar, show expected pay.
4. One-tap reply drafts for landlord, school and boss emails.
5. Find me an hour: free gaps this week for a study block.
6. "Where is it?": ask a question, answer from Drive files with a link.
7. Subscription radar: find recurring charges and a cancel-by date.
8. Paycheck envelopes: split each pay into rent, food, fun meters.
9. Syllabus to tasks: pull deadlines from a Drive syllabus into Tasks.
10. Appointment prep: a checklist built from tomorrow's events.
11. Dictated grocery list with a running cost estimate.
12. Roommate split: who owes what for shared bills.
13. Gap filler: pick one small task that fits the next free 20 minutes.
14. Energy check-in on Today that trims the plan on low days.
15. Unanswered-email nudge: threads with no reply after 5 days, shown on open.
16. Rent countdown card with cash needed before the due date.
17. Job and scholarship deadlines pulled from email into Tasks.
18. Weekly spend pace: "you can spend $23 a day until Friday".
19. Meal plan under a weekly food budget, with a shopping list.
20. Study-session timer that logs time per class while the page is open.

## Best 6

### 1. Bill radar (Gmail + Claude JSON + Money)

- **User story:** Priya gets bills as emails and forgets them until the late fee hits. She wants every due date in one list.
- **UI:** Money tab, "Find bills" button. A spinner runs, then a list shows vendor, amount, due date, each with "Add to bills" and "Not a bill". Tapping "Add to bills" saves it to `money` in the store.
- **Capability:** Gmail `search_threads` (query: `subject:(bill OR invoice OR "amount due") newer_than:45d`), `get_thread` for the top hits, then `PA.ai.json` to extract fields. Bodies trimmed to about 3000 characters.
- **Why it beats doing it by hand:** She no longer opens 15 emails to find four due dates. Nothing is paid or sent; she only confirms what gets saved.

### 2. Dictate-to-plan (dictation + Claude JSON + Tasks + Calendar)

- **User story:** Between shifts Marco talks through his week: "Chem lab Tuesday 2 to 4, call the dentist, buy groceries, study 90 minutes Thursday." He wants it sorted without typing.
- **UI:** Today tab, microphone button, dictate, then "Sort this". Each item shows as a row with a type toggle (task or event) and "Confirm". Events are created only after the tap on "Confirm".
- **Capability:** Dictation (speech to text), `PA.ai.json` for the split, `tasks` store, Google Calendar `create_event` on explicit click only.
- **Why it beats doing it by hand:** One spoken sentence replaces five taps across two apps. Confirmation keeps the AI from filling his calendar wrongly.

### 3. Shift paycheck estimate (Calendar + Money prefs)

- **User story:** Dana works three shifts a week at an hourly rate but never knows how much lands on payday.
- **UI:** Money tab, card "This pay period". She enters an hourly rate once (stored in `prefs` key `money`). Events titled "Work" count as shifts. The card shows hours, estimated gross, and a meter against her rent goal.
- **Capability:** Calendar `list_events` for the period, local math, private store. No Claude call needed.
- **Why it beats doing it by hand:** She sees her money move as shifts land on the calendar, not after payday. The estimate is labeled as gross and rough.

### 4. One-tap reply drafts (Gmail drafts + Claude)

- **User story:** Jordan has to reply to a landlord and a professor but keeps postponing it because drafting feels heavy.
- **UI:** Inbox tab, a thread row with "Draft reply". Claude writes a short reply, shown in an editable text box. "Save draft" creates a Gmail draft, then a link "Open in Gmail" appears with `PA.safeUrl`.
- **Capability:** Gmail `get_thread` (for reply addresses), `PA.ai.ask`, Gmail `create_draft` with `replyToMessageId`. No send, so the user always sends from Gmail.
- **Why it beats doing it by hand:** Reading, drafting and saving take one screen. The user keeps final control, which matches the contract's draft-only rule.

### 5. Find me an hour (Calendar gaps)

- **User story:** Aisha needs a 90-minute study block this week, but her shifts and classes overlap.
- **UI:** Calendar tab, "Find time" with a duration chooser (60, 90, 120 minutes). A list of free windows appears. Tapping one opens a short form, and "Create event" writes it after the confirm step.
- **Capability:** Calendar `list_events` for the week, gap calculation in JS, `create_event` only on click.
- **Why it beats doing it by hand:** Scanning a week of blocks for gaps takes minutes and is easy to get wrong. The app shows real windows immediately.

### 6. "Where is it?" (Drive search + Claude answer)

- **User story:** Sam asks "When is my midterm and what does it cover?" The answer is buried in a PDF syllabus in Drive.
- **UI:** Tasks tab, search box with a dictate button. Tapping "Ask" shows an answer in the `.ai` box and a "Source" link (`PA.safeUrl`) to the file.
- **Capability:** Drive `search_files` and `read_file_content` (first 80 PDF pages are enough for a syllabus), then `PA.ai.ask` with the text and the question. Claude web search is not needed.
- **Why it beats doing it by hand:** One question replaces opening Drive, finding the right file and scrolling. The source link lets Sam check the answer.

## Notes

- All six use only Gmail drafts, Calendar create on click, Drive read, Claude text or JSON, and private storage. None need push, background or camera.
- No side-hustle features are included.
