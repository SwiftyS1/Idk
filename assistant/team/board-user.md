# Advisory board: user voice (busy student, part-time job, tight budget, phone-first)

Seat: the student. Week sketch: 3 classes Mon/Wed/Fri, two shifts at a café (Tue/Thu evening, Sat morning), an essay due Friday, a 4-person group project with a Sunday deadline, rent and phone bill due on the 1st and 15th, a friend's birthday Saturday, a parking ticket reminder, and a lab report that changed date by email.

Reviewed against CONTRACT.md and the modules. Already covered: Tasks with repeats, quick add, estimates, Schedule-it, Gmail bill scan, subscriptions total, starter budget, Focus time, Meeting prep, Ask. Gaps below are the ones I still hit.

## 12 moments

| # | Moment | What I want the app to do | How often | Care (1-5) |
|---|---|---|---|---|
| 1 | Shift schedule arrives by email ("your schedule changed") | Notice the change in Gmail, update or propose the matching calendar block, ask me to confirm | 2-3x/week | 5 |
| 2 | Pay day: I don't know if rent clears | Show next paycheck (from my shift hours or a typed amount) against bills due before the next pay date | 2x/month | 5 |
| 3 | Group project: 4 people, scattered Drive files and chat | One place with the group's shared Drive files, who owns what, and the next deadline | 1-2x/week | 4 |
| 4 | Syllabus dates are in a PDF I never copy into Tasks | Pull deadlines from a syllabus file once, add them as tasks I confirm | once per course | 4 |
| 5 | Friend's birthday sneaks up; I forget the gift | Birthday reminders from Calendar (or a list I type once), 7 days out, with a "gift budget" line | monthly | 3 |
| 6 | Bill due today, I'm at a shift and can't check | Today card shows "due in 2 days" bills at the top, and a single "mark paid" tap that logs an expense | weekly | 5 |
| 7 | Split costs with roommate or friends | Who owes whom for shared bills and group dinners, with a "remind" draft (not sent) | 2-3x/month | 3 |
| 8 | Spending pace: "can I afford this?" before buying | Daily allowance until next pay, updated when I add an expense, in one line on Today | daily | 4 |
| 9 | Phone at 360px: the Today card is long and I scroll past the important bit | Put the single next action on top (next shift, next bill, next deadline), collapse the rest | daily | 3 |
| 10 | Dictating a plan between classes; mic is in Ask and Tasks only | Mic on Today's quick add too, and one "sort this" step that splits my words into tasks and events | 2x/day | 3 |
| 11 | Lab report deadline moved in an email thread | Detect the new date in a reply, show "moved from Fri to Mon" on the task, and do not drop the old one silently | 1-2x/week | 4 |
| 12 | Parking ticket or fine with a payment deadline | Find it in Gmail, show amount and due date, link to the payment page (no payment in-app) | rare | 2 |

## Why these matter

- Moments 1, 2, 6 hit money and work at once, and are the ones I'd be angry to miss. A late rent or missed shift is real cost.
- Moments 3, 4 and 11 are where "Ask" and "Tasks" could save hours, but only if the app connects Drive and Gmail to deadlines automatically (with confirmation).
- Moment 9 is a layout issue: the app is good at showing everything, bad at showing the one thing to do now.

## Top 3

1. Pay-day check: "Rent clears before next pay? Yes/No, with the gap" (moment 2, care 5). Needs the Money + shift data already in Calendar and budget.
2. Shift change from email becomes a calendar edit I confirm (moment 1, care 5). Needs Gmail search for schedule changes, then a create/update on click.
3. Bills due in the next 2 days at the top of Today, with "mark paid" logging an expense (moment 6, care 5). Uses the existing bills data from the Gmail scan.

## Notes for the Lead

- Items 1 and 2 need a paycheck/income input that the app does not yet ask for (money.js has an income kind but no pay cycle).
- Anything that writes to Gmail or Calendar stays confirm-first, per CONTRACT.md.
- Not asked for: side-hustle features (out of scope per the owner).
