# UX audit: first 10 minutes on a phone (390x844)

Method: Playwright script drove the real app as a new user (6 tasks, plan day, inbox read and draft, calendar day view, budgets, 3 expenses, 1 bill), light and dark. Shots in `/tmp/claude-0/s/911279228487/scratchpad/ux/shots/` (`l` = light, `d` = dark). Script: `.../ux/run.js`.

## 12 problems, worst first

1. **Today says "0 tasks today / Nothing due. Enjoy it." with 6 tasks saved** (l07, l28, l29). Four tasks have no date, so Today ignores them. User thinks the tasks vanished or the app is broken. Fix: Today shows "6 open, 0 due today" and lists the top undated tasks (or overdue and undated under "Anytime").
2. **"Plan my day" plans from nothing** (l08). It ran with 0 due tasks and returned a generic plan, and the "Tasks today" card right under it still reads 0. Fix: feed it all open tasks, and if none are due, say "Planning with your 6 open tasks".
3. **Task dates are parsed silently and the words are deleted** (l04). "Prepare slides for Monday review" became "Prepare slides for review" with a "Mon, Dec 21" tag. The user never sees that "Monday" was removed. Fix: keep the original title, or show an Undo toast reading "Due Mon Dec 21".
4. **Brand-new Money tab is a wall of setup** (l19, l20). Large "No budget yet", then Add entry, then 8 more sections. The budget modal is 10 blank fields, and Save sits below the fold with no sticky footer. Fix: sticky Save/Cancel in modals, plus presets ("Use suggested budgets"). Collapse empty sections.
5. **Bill added today is instantly "Overdue"** (l27). Rent on the 1st, added on the 17th, gets a red tag and a big "Mark paid" button. Alarming and wrong for a new bill. Fix: for a bill added mid-month, start in the next cycle, or ask "Already paid this month?".
6. **Calendar day view clips events** (l16, d16). The Team standup time line is cut off, "Design review with Priya" is truncated in a half-width column, and 30-minute events show only a title. The grid starts at 7 AM although the user opens it at 4 AM. Fix: minimum event height of about 44px, wrap titles, scroll to now.
7. **Toggles show no clear selected state** (l10, l16, d10). Unread/Important/All and Week/Day look identical except for a faint fill (Day only). The user can't tell which filter is on. Fix: selected = filled black (as Expense/Income already are), with `aria-pressed`.
8. **Reading an email is a modal with the action buttons inside a long scroll** (l11, l13). Close is only at the bottom, so on a long thread the user must scroll to leave. The thread body repeats text. Fix: sticky header with a close X, and a sticky action bar (Summarize / Draft reply).
9. **Toasts cover content and the Add button** (l23, l25, d22). "Expense added" and "Budgets saved" sit exactly on the Search field or the Add button, which is the next thing the user taps. Fix: place toasts at the top under the tab bar, or above the tab/safe area, and auto-dismiss in 2s.
10. **Today is a long scroll of 5 cards before any action, and secondary actions look like plain text** (l02, l29). "All tasks" and "Clear plan" are borderless and unclear as buttons. "About me" is an empty-looking heading at the very bottom. Fix: collapse "About me" under a gear, give secondary buttons a consistent ghost style.
11. **Connector cards ask for a click for no gain** (l02). "Not checked yet / Not loaded yet" with Check email and Load calendar. A new user must press two buttons to see value. Fix: one "Connect Gmail and Calendar" card, and load automatically after the first consent.
12. **Add-event defaults and tight vertical rhythm** (l18, l10). Start defaults to 05:00 AM (rounded from 4 AM). Filter chips touch the "Needs you" heading. The Done/checkbox hit areas look small and sit offset (l04). Dark-mode checkboxes (d04) are low-contrast grey on near-black. Fix: default to the next free hour, 16px gaps below control rows, and a bolder checkbox border in dark.

## 5 quick wins
1. Today card: "N open, M due today", including undated tasks.
2. Sticky modal footers (budgets, tasks, bills) and a top-right close X on the email modal.
3. Move toasts to the top, 2s.
4. Selected state plus `aria-pressed` on the Unread/Important/All and Week/Day toggles.
5. Set the calendar day view to a 44px minimum event height and auto-scroll to now.

## 3 bigger redesign ideas
1. **One "Now" screen**: replace the Today card stack with a single timeline of the next 3 hours (events, due tasks, bills due) with inline complete/snooze, and push the rest below.
2. **Quick-capture bar**: a persistent bottom "+" that takes one line ("rent 1500 monthly", "lunch 12", "call dentist Fri 3pm") and routes it to task, expense, bill or event with a confirm chip, replacing four separate add forms.
3. **Guided first run**: three screens (connect, set 3 budgets from presets, add first task), so every tab has real data in 2 minutes instead of empty states.

Dark mode: no broken contrast beyond the low-contrast checkboxes (item 12); the red accent and modals hold up. Modals use a fixed light-style header rule that is fine in both themes.
