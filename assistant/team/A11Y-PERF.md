# Accessibility and performance audit

Scope: Today, Tasks, Inbox, Calendar, Money in `assistant/`. Harness: `/tmp/claude-0/s/911279228487/scratchpad/a11y/audit.js` (raw output in `results.json` in the same folder). No app files were edited.

## Confirmed issues (ranked)

1. **Inbox thread buttons are 32px tall at 390px.** `inbox.js`, the thread subject buttons in `#view-inbox .list button` (e.g. "Lunch on Thursday?" 152x32, "Re: weekend hike" 124x32). Below the 44px target. Fix: add `min-height:44px` to those buttons (inline style in `inbox.js`, or a `.list button` rule the Lead adds to `app.css`).
2. **Inbox "Open in Gmail" links are 17px tall.** `inbox.js`, `#view-inbox a`, 93x17. Fix: `display:inline-flex;align-items:center;min-height:44px;padding:0 8px` on the link.
3. **Calendar "Open" links are 25px tall.** `calendar.js`, `#view-calendar a`, 41x25 (6 of 16 targets fail). Fix: same as item 2.
4. **Money focus indicator not confirmed.** The focus pass once reported `input#mn5` (Money quick-add amount) reached by Tab without `:focus-visible`. Re-running the Tab sequence in isolation showed the outline present, so this is intermittent or harness-related. Low priority; re-check after fixes 1–3.
5. **Modal dialog name is generic.** `index.html`, `#modal .sheet` has `aria-label="Dialog"`. Not verified against `PA.modal` output (it may set its own name). If it does not, name it per opening (e.g. the task title). Lead-owned file.

## Checked and passing

- **Accessible names** (form controls, buttons, img/svg alt or aria-hidden): 0 offenders on all five tabs at 390px.
- **Heading order**: no skipped levels on any tab (Today h1,h2,h3; Tasks h1,h2; Inbox, Calendar and Money h1,h2,h3 only).
- **Contrast** (WCAG 2.x, text vs effective background, light and dark, 390 and 1280): 0 failures across about 220 sampled text nodes. Backgrounds are approximated from opaque ancestors (no images or gradients present).
- **Focus visible** on Tab: Today, Tasks, Inbox, Calendar pass over 25 Tab stops each.
- **Focus trap** (`PA.modal`): Tab (12x) and Shift+Tab (3x) never leave the dialog; focus returns to the trigger on close.
- **Touch targets** at 390px: Today, Tasks and Money have 0 failures. Inbox and Calendar failures are items 1–3.

## Performance

Single headless Chromium run, no connectors (localStorage store), 300 tasks and 500 money entries seeded into `pa:tasks` and `pa:money`.

| Measure | Empty | Loaded |
|---|---|---|
| First tab render (navigation to first panel text) | 81 ms | 122 ms |
| Open Tasks (click to 2 frames) | 14 ms | 54 ms (261 rows) |
| Open Money (click to 2 frames) | 32 ms | 31 ms (49 rows) |
| Re-open Tasks | 32 ms | 49 ms |
| JS heap after tabs | 9.5 MB | 9.5 MB |

Nothing is over 200 ms. The heap reading is `performance.memory`, which is coarse and was flat here, so it does not show a leak either way.
