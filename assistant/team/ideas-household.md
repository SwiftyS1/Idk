# Household ideas (brainstorm)

Persona: runs a household (bills, subscriptions, groceries, appointments, birthdays, renewals, receipts in email).
Capabilities used: Gmail (search_threads, get_thread, create_draft), Google Calendar (list_events, create_event), private store, Claude (text and JSON), dictation. Nothing sends mail or needs push or background runs.

## 20 ideas

1. Subscription detector from receipt emails
2. Bill calendar: each bill due date as an all-day event
3. Renewal radar (domains, insurance, car registration, passports)
4. Price-increase alert when a recurring charge changes
5. Warranty tracker from purchase receipts
6. Grocery "buy again" list from delivery and store receipts
7. Dictated shopping list that lands in Tasks
8. Birthday tracker pulled from Calendar entries
9. Draft birthday wishes to a saved contact (draft only)
10. Appointment prep checklist from upcoming medical or school events
11. Cancel-subscription email drafted for one click review
12. Family chore rota with weekly rotation
13. Meal plan from saved recipe notes in Drive
14. Delivery tracker from order emails
15. Tax-receipt folder: list of receipts by vendor for a date range
16. Gift ideas with a per-person budget cap
17. Pet medication and vet schedule
18. Recurring haircut or service due dates ("last done" plus interval)
19. Monthly "what's coming" summary on Today
20. Holiday packing list from trip events in Calendar

## Best six

### 1. Subscription detector (idea 1)
- **User story:** "I want to see every subscription I pay for, without digging through old receipts."
- **Exact UI:** Money tab, tap "Scan inbox". Each found item shows vendor, amount, and cycle with "Confirm" or "Ignore". Confirmed items are saved as bills.
- **Capability:** Gmail `search_threads` with a query like `receipt OR invoice OR "your subscription" newer_than:400d`, then `get_thread` for each hit. Claude `json` extracts vendor, amount, and cycle into a fixed shape.
- **Why better:** Most people miss two or three forgotten charges. A scan finds them in seconds, and it runs only on the tap.

### 2. Bill calendar (idea 2)
- **User story:** "I want bills to show up where I look for dates."
- **Exact UI:** On a confirmed bill, tap "Add to calendar", then confirm the title, date, and amount in a sheet, then "Create". The event is all-day.
- **Capability:** Google Calendar `create_event` (allDay), only after the explicit confirm.
- **Why better:** Due dates go on the calendar the user already checks. No retyping, and nothing is created without a confirm.

### 3. Renewal radar (idea 3)
- **User story:** "I want to know 30 days before something renews, not the day after."
- **Exact UI:** Today card "Coming up": a row per item, such as "Domain renews in 9 days, $14, Open email". Tapping the row opens the source thread through its `viewUrl`.
- **Capability:** Gmail search for `renew OR expires OR "renewal date"`, then Claude JSON for item and date. Results are cached in the private store.
- **Why better:** Renewals are often in mail that is already read and buried. The card surfaces them before the charge.

### 4. Birthday tracker (idea 8, with idea 9)
- **User story:** "I want to remember family birthdays and send a note without starting from blank."
- **Exact UI:** Today card "Birthdays, next 14 days". Tap a name, then "Draft wishes". Claude writes a short plain-text message. Tapping "Save draft" creates a Gmail draft to the saved address.
- **Capability:** Calendar `list_events` searches for "birthday" to prefill people. The store keeps each person's date and address. Gmail `create_draft` only.
- **Why better:** The date is found once, and the note is written and staged in one tap. The user still sends it.

### 5. Grocery buy-again list (idea 6, with idea 7)
- **User story:** "I want my usual groceries on a list without typing them."
- **Exact UI:** Tasks tab shows a "Groceries" section. Tap "Build from receipts". Items show as checkboxes with last-bought date. Tapping "Add to list" creates tasks. A dictation button adds anything missing.
- **Capability:** Gmail `search_threads` on grocery and delivery senders, `get_thread` for item lines, Claude JSON to dedupe. Dictation for the rest.
- **Why better:** The list reflects what was actually bought, and it is faster than writing from memory.

### 6. Appointment prep (idea 10)
- **User story:** "I want to show up ready for the dentist or a school meeting."
- **Exact UI:** Today card shows the next medical or school event. Tap "Prep". A checklist appears, such as "bring insurance card" and "list questions". Tapping "Add to Tasks" saves it.
- **Capability:** Calendar `list_events` for the next 7 days, keyword filter, then Claude text for the checklist. Output goes to the Tasks store.
- **Why better:** Preparation is what people skip. The app adds it at the moment it matters, using the event the user already made.

## Notes for the Lead
- Ideas 1, 3, and 4 share one Gmail scan. Build the scan once, then show it in three places.
- Every Gmail write stays a draft and every Calendar write stays behind a confirm, per the contract.
- No changes were made to `core.js`, `app.css`, or `index.html`.
