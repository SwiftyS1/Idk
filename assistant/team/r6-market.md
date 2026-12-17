# R6 market audit (auditor 7): daily-use features from loved apps, 2025-2026

Date: 2026-12-17. Method: 7 standard web searches. Most sources are review sites, App Store listings or vendor pages, so claims are directional. Not repeated here: the 15 ideas in RESEARCH.md (morning brief, shutdown, drag-to-block, estimates, snooze, subscriptions, follow-ups, weekly review, focus, buffers, habits, age of money, bills calendar, quick add, split inbox) or board-market.md. These 10 are additional or sharper versions. Constraints respected: no push, no background jobs, no side-hustle features, budget only. File names are in /home/user/Idk/assistant.

Ranking = (delight x daily use) / effort.

## Top 10

### 1. Voice brain-dump to a reviewed task list
- What: tap the mic, ramble ("dentist friday, email Prof about essay, buy milk"), and Claude splits it into tasks with dates, shown as a checklist to accept or edit before saving. Voice corrections ("actually make that Monday") re-run the parse.
- Who: Todoist Ramble (launched Jan 2026, praised as a way to get everything out of your head; one complaint is that it misses times like "by 2pm", so always show the parsed date for review).
- Fit: we already have dictation and Claude, and no new permissions. It is the fastest capture, so it is used daily.
- Build sketch:
  1. commands.js and tasks.js: a "Brain dump" entry in the command bar, reusing the dictation code, sends the transcript to Claude with a JSON schema (title, due, est).
  2. tasks.js: a review sheet with per-row accept, edit and drop, then bulk-add through the existing add path.
  3. core.js: validate and sanitise the JSON before saving (untrusted model output). Always show parsed dates.
- Sources: https://techcrunch.com/2026/01/21/todoists-app-now-lets-you-add-tasks-to-your-to-do-list-by-speaking-to-its-ai/ ; https://www.todoist.com/help/articles/use-ramble-to-add-tasks-by-voice-P1Raq7vVF

### 2. "Suggested to-dos" pulled from mail
- What: a strip in Inbox and Today listing action items, deadlines and deliverables Claude finds in recent threads, each linking back to the email. One tap adds it to Tasks. Dismissed items stay dismissed.
- Who: Gmail's AI Inbox ("Suggested to-dos" and "Topics to catch up on", announced Jan 2026, expanded to Workspace Oct 2026). Gmail's asking-your-inbox needs a paid plan, which makes this a gap we can fill.
- Fit: it is the same data we already fetch for Inbox. It turns mail into tasks without the user hunting.
- Build sketch:
  1. inbox.js: after the thread list loads, one Claude call over subjects and snippets returns [{threadId, task, due}].
  2. today.js: render the top 3 as "From your mail" with Add and Dismiss; tasks.js stores the Gmail link.
  3. core.js: keep dismissed threadIds in cloud storage so items do not return.
- Sources: https://techcrunch.com/2026/01/08/gmail-debuts-a-personalized-ai-inbox-ai-overviews-in-search-and-more ; https://workspaceupdates.googleblog.com/2026/10/gmails-ai-inbox-is-rolling-out-to-paid-Workspace-users.html ; https://blog.google/products-and-platforms/products/gmail/gmail-is-entering-the-gemini-era/

### 3. Meeting prep card
- What: on any upcoming event, a "Prep" button pulls related Gmail threads (by attendees and title) and Drive files (by title), and Claude writes 3 bullets: what this is, what was last said, what to bring. Tapping a file or thread opens it.
- Who: the same pattern as Notion Calendar's AI connector (questions about your events), Gemini Daily Brief and Shortwave's calendar-aware assistant. Users praise answers grounded in their own mail and docs.
- Fit: it uses all three connectors we already have, which no budgeting or tasks app can. A student has class, group-project and office-hours events, so it is useful every day.
- Build sketch:
  1. calendar.js: a Prep button on the event sheet runs the Gmail and Drive searches, capped to 5 results each.
  2. ask.js: reuse the search plus Claude summary function and return text with source links.
  3. today.js: show a Prep chip on the next event, cached for 30 min in core.js to save quota.
- Sources: https://www.notion.com/id/help/notion-calendar-ai-connector ; https://gemini.google/us/overview/daily-brief/?hl=en ; https://clean.email/blog/email-clients/shortwave-review

### 4. "Break it down" on any task
- What: a button on a task asks Claude for 3-6 concrete steps with rough minutes ("Write essay" becomes outline, intro, body, edit). Steps become subtasks and the total sets the estimate.
- Who: Tiimo (Apple iPhone App of the Year 2025), whose AI co-planner breaks big to-dos into actionable steps. This is its most praised AI feature.
- Fit: it is cheap and reduces the "where do I start" friction that stops a student from opening the app. It also feeds the overcommit warning in RESEARCH.md #4.
- Build sketch:
  1. tasks.js: add a Break down action on the task row and sheet; call Claude for JSON steps.
  2. tasks.js: store steps as a `sub` array and show a progress ring of done steps.
  3. app.css: indent and check styling for subtasks.
- Sources: https://apps.apple.com/us/app/id1480220328 ; https://apps.apple.com/app/tiimo/id1480220328

### 5. "Safe to spend today" number
- What: one number at the top of Money: (budget left this period minus known upcoming bills) divided by days left. It turns red below zero. Tap to see the arithmetic.
- Who: forecasting is a core praised feature in Monarch; YNAB's value is making each dollar a decision. This is my inference from those descriptions, not a named feature in the sources.
- Fit: pure arithmetic over existing budget data, so no Claude cost and no bank link. It is a reason to open Money every day.
- Build sketch:
  1. money.js: a pure function computing remaining, due bills and days left, with unit tests.
  2. money.js: a hero card with a count-up (see UI-RESEARCH delight list).
  3. today.js: a one-line chip "Safe to spend $X".
- Sources: https://personal-finance-tools.pages.dev/blog/monarch-money-winter-2026-review ; https://unstar.app/blog/ynab-vs-rocket-money-vs-monarch-budgeting-apps-ranked-2026

### 6. Ask your budget
- What: a chat box in Money ("how much did I spend on food vs last month?", "can I afford $60 shoes?"). Claude gets a compact JSON of the budget and answers with numbers it shows its working for.
- Who: Monarch's AI Assistant and Copilot both advertise a conversational assistant. YNAB does not, which reviewers note as a gap.
- Fit: Ask already exists and the data is local to the user's storage. Send only aggregates, not raw notes.
- Build sketch:
  1. money.js: build a summary object (totals by category, last 2 months, bills).
  2. ask.js: shared prompt helper with the instruction to compute from the supplied JSON only.
  3. money.js: an input and answer card; settings.js: a toggle for sending budget data to Claude.
- Sources: https://unstar.app/blog/ynab-vs-rocket-money-vs-monarch-budgeting-apps-ranked-2026 ; https://personal-finance-tools.pages.dev/blog/monarch-money-winter-2026-review

### 7. "Now" strip with time left
- What: a pinned strip on Today: "Chem lab, 34 min left, then Lunch 12:30". It updates while the page is open and shows the gap to the next event.
- Who: Tiimo; one user praised that it says how long is left of an activity rather than only start and end times.
- Fit: it needs only Calendar data and a timer while the tab is open. It gives a glanceable reason to check the app, with no push needed.
- Build sketch:
  1. today.js: compute current and next event from the calendar cache; tick once per 30 s with `setInterval` and clear on tab leave.
  2. app.css: slim sticky strip with a progress bar via `transform: scaleX`, static under reduced motion.
  3. core.js: reuse the shared event cache, no new fetch.
- Sources: https://apps.apple.com/us/app/id1480220328

### 8. Draft-all replies queue
- What: a "Draft replies" button on the To-reply group: Claude writes a short draft for each thread, you review them one by one (send via create_draft only, never auto-send), with a tone slider.
- Who: Gmail AI Inbox added drafted replies using context from several threads (I/O 2026), and Superhuman is praised for one-shortcut AI drafts.
- Fit: create_draft is allowed and keeps the user in control. It saves the most time on the dullest chore.
- Build sketch:
  1. inbox.js: pick the threads flagged "needs reply", fetch the bodies, and call Claude per thread with the user's last sent style sample.
  2. inbox.js: a review carousel with edit, Save as Gmail draft and Skip.
  3. settings.js: a default tone setting; the trust centre notes drafts only.
- Sources: https://techcrunch.com/2026/01/08/gmail-debuts-a-personalized-ai-inbox-ai-overviews-in-search-and-more ; https://www.g2.com/products/superhuman/reviews

### 9. Categories that learn from corrections
- What: when the user recategorises an expense, the merchant-to-category rule is remembered and applied to later entries, with a small "learned from you" note. Claude suggests a category only for new merchants.
- Who: Copilot Money, whose auto-categorization is its strongest differentiator in reviews.
- Fit: it works for manual and imported budget rows with no bank linking. It reduces the chore that kills budgeting habits.
- Build sketch:
  1. money.js: a `rules` map (normalised merchant to category) saved in cloud storage.
  2. money.js: apply rules on add and import, falling back to a Claude suggestion for unknown merchants.
  3. settings.js: a list of learned rules the user can delete.
- Sources: https://www.gobankingrates.com/reviews/copilot-app/ ; https://www.thepennyhoarder.com/budgeting/budgeting-copilot-money-review/

### 10. Syllabus or doc to deadlines
- What: pick a Drive file (syllabus, project brief), Claude extracts assignments and exam dates, you review the list, and it adds tasks and optional calendar events.
- Who: a whole class of student apps (SyllySync, Ahead, Syllabee, Feymark). Evidence is App Store listings only, with no independent praise found, so the demand signal is weaker.
- Fit: it uses Drive read, and a student does it at the start of each term. Daily use is lower, but it is a strong first-run hook that fills the app with real data.
- Build sketch:
  1. ask.js: a Drive search plus read helper reused for a file picker.
  2. tasks.js: a Claude JSON extract (title, due, type), reviewed in a sheet.
  3. calendar.js: an optional "Add exams as events" step with a duplicate check.
- Sources: https://apps.apple.com/ca/app/syllysync/id6742455642 ; https://apps.apple.com/us/app/id6756762430 ; https://apps.apple.com/app/id6806324551

## What users complain about (so we avoid it)
- Rigid auto-scheduling and a ritual that feels like a chore (Motion). Suggest, never force; always offer undo. https://blog.saner.ai/sunsama-vs-motion
- Paywall nags and bugs (Tiimo), price and cancellation (Sunsama), syncing hiccups and price (Monarch), learning curve (YNAB). Our app has no paywall or bank sync; keep first-run simple. https://apps.apple.com/us/app/id1480220328 ; https://unstar.app/blog/ynab-vs-rocket-money-vs-monarch-budgeting-apps-ranked-2026
- Missed times in voice capture (Ramble). Always show the parsed date.
- Gemini features on by default annoyed some users. Keep every Claude feature opt-out in settings. https://fastcompany.com/91471277 (reported via search summary, not opened)

## Caveats
- No source was opened in full; findings come from search summaries. Prices and rollout dates vary between sources, so check before quoting.
- Ideas 5, 7 and 9 reuse praise for related features, and the exact mapping to our app is my inference.
