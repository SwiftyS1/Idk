# Release 6 performance audit (auditor 8 of 12)

Scope: whole app (`index.html`, `core.js`, `today.js`, `tasks.js`, `inbox.js`, `calendar.js`, `money.js`, `ask.js`, `settings.js`, `commands.js`, `fx.js`, `sounds.js`, `icons.js`, `app.css`). Read-only on app code. Only this file was written. Nothing committed.

## Method

- Harness: `/tmp/claude-0/s/911279228487/scratchpad/r6-perf/measure.js` (raw output `results.json`), CPU profiles from `profile.js`, and a scratch copy with fixes applied in `app-fixed/` (raw output `results-fixed.json`). The repo was not changed.
- Opened the way `test/flows.js` does: `test/mock-claude.js` injected, fonts aborted, 390x844, DPR 1. Cloud mode via the mock store.
- CPU throttling 4x (CDP `Emulation.setCPUThrottlingRate`) for all timings. FPS measured at 1x and 4x.
- Seeded state: 300 tasks and 500 money entries written into the mock store. Empty state: no data.
- Long tasks: `PerformanceObserver('longtask')` installed before any page script.
- Tab switch figures are medians of 5 rounds through every tab. Time is click to two animation frames.
- Caveat: headless Chromium on a fast host, with CPU throttle as a stand-in for a phone. Use the numbers for ranking and before/after comparison, not as absolute device timings.

## Numbers

**Startup (4x CPU)**

| Measure | Empty | Seeded (300 tasks, 500 money) |
|---|---|---|
| First contentful paint | 244 ms | 156 ms |
| Tab bar in DOM | 588 ms | 540 ms |
| DOMContentLoaded | 796 ms | 1418 ms |
| Last long task end (interactive proxy) | 796 ms | 2022 ms |
| Long tasks during load | 3 (412 ms total) | 9 (1572 ms total) |
| First tap response (click Tasks to 2 frames) | 117 ms | 725 ms |

**Tab switch, median ms (long-task ms inside the switch)**

| Tab | Empty | Seeded |
|---|---|---|
| Today | 66 | 115 (73) |
| Tasks | 35 | 523 (502) |
| Inbox | 39 | 97 |
| Calendar | 102 (64) | 120 (83) |
| Money | 58 | 298 (237) |
| Ask | 25 | 59 |

**Store write with the tab open (sync write ms, long-task ms in the next 400 ms)**

| Open tab | Empty | Seeded |
|---|---|---|
| Today (task write) | 7 / 0 | 434 / 1287 |
| Tasks (task write) | 5 / 0 | 452 / 695 |
| Money (task write) | 4 / 0 | 335 / 634 |
| Money (money entry) | 25 / 0 | 82 / 198 |

**Frames per second on Today (animated sky)**

- 1x: Today 60.1, Tasks 60.4. 4x: Today 59.6, Tasks 60.6.
- Running animations: 13 on Today, 0 on Tasks. `.td-hero` gets `td-paused` when Today is hidden (verified: true).
- Background tab: not verified. Headless `bringToFront()` did not hide the page (`visibilityState` stayed `visible`), so the `visibilitychange` pause is checked by code only (`today.js:776`, `fxSync`).

**Memory and listeners after 50 + 100 further tab switches (GC forced before each reading)**

- Empty: heap 3149 KB at 100 and 150 switches, growth 0 KB. Window listeners 18, document 7, intervals 3, DOM nodes 973 at both points.
- Seeded: heap 3538 KB at 100 and 150 switches, growth 1 KB. Listeners, intervals and DOM nodes unchanged.
- Conclusion: no leak from tab switching.

**DOM nodes per tab**

| Tab | Empty | Seeded |
|---|---|---|
| Today | 189 | 190 |
| Tasks | 39 | 2768 |
| Inbox | 30 | 30 |
| Calendar | 171 | 171 |
| Money | 209 | 808 |
| Ask | 48 | 48 |
| Whole document | 973 | 4128 |

**Scratch copy with fix 1 (cached formatters) and fix 3 (conditional scrollIntoView) applied (`app-fixed/`, not in the repo)**

| Measure | Current | Fixed |
|---|---|---|
| Interactive proxy, seeded startup | 2022 ms | 1286 ms |
| Tasks tab switch, seeded | 523 ms | 362 ms |
| Money tab switch, seeded | 298 ms | 157 ms |
| Today task write, seeded | 434 ms | 64 ms |
| Tasks task write, seeded | 452 ms | 122 ms |
| First tap response, seeded | 725 ms | 547 ms |

## Top 8 problems, ranked by user impact

**1. Date and currency formatters build a new `Intl` object on every call.** `core.js:48-51` (`PA.fmtDate`, `PA.fmtTime`, `PA.money`). Called once per row in Tasks, Money and Inbox. A CPU profile of one task write on Tasks showed `PA.fmtDate` at 371 ms self time, the largest item. A micro-benchmark gives about 126 µs per `toLocaleDateString` call against about 9 µs with a cached `Intl.DateTimeFormat`. Same pattern elsewhere: `core.js:456`, `money.js:168`, `inbox.js:147-148`, `inbox.js:410, 588, 615, 677`, `calendar.js:23, 228, 237`.
Fix (`core.js:48-51`, validated in the scratch copy):
```js
const DF_DATE = new Intl.DateTimeFormat(undefined, {weekday: 'short', month: 'short', day: 'numeric'}), DF_TIME = new Intl.DateTimeFormat(undefined, {hour: 'numeric', minute: '2-digit'});
PA.fmtDate = s => s ? DF_DATE.format(PA.parseDate(s)) : '';
PA.fmtTime = d => DF_TIME.format(d instanceof Date ? d : new Date(d));
const NF = {};
PA.money = (n, cur = 'USD') => { try { const f = NF[cur] ||= new Intl.NumberFormat(undefined, {style: 'currency', currency: cur}); return f.format(+n || 0); } catch { return '$' + (+n || 0).toFixed(2); } };
```

**2. Tasks and Money re-render on every store change, even when hidden, and Tasks search re-renders on each keystroke.** `tasks.js:617` (`PA.store.on(LIST, ...)` calls `render()`), `money.js:872` (`PA.store.on('money', ...)` calls `render()`), `tasks.js:614` (search `oninput` calls `render()` with no debounce). A Today task write also pays for the hidden Tasks render. The Today row above includes this.
Fix: in the listener, `if (viewEl.hidden) { dirty = true; return; }`; in `show()`, `if (dirty) { dirty = false; render(); }`. Wrap the search handler in the existing `PA.debounce(fn, 120)` (`core.js:36`).

**3. Tab switch forces a synchronous layout through `scrollIntoView`.** `core.js:569`. Profile of a switch to Money showed 162 ms self time in `scrollIntoView`; a switch to Today showed 51 ms. The call runs on every tab change even when the tab is fully visible.
Fix (validated in the scratch copy):
```js
try { const r = m._tab.getBoundingClientRect(), nv = m._tab.parentElement.getBoundingClientRect(); if (r.left < nv.left || r.right > nv.right) m._tab.scrollIntoView({block: 'nearest', inline: 'nearest'}); } catch {}
```

**4. Every tab mounts and renders at boot.** `core.js:622` mounts all six modules in `PA.start`. Money renders its full month at mount (`money.js:874`), and Tasks renders its full list at mount. At 4x with the seeded data, boot has 9 long tasks (1.57 s total) and the page is not interactive until about 2.0 s, against 0.8 s when empty.
Fix (medium risk, test Today cards and badges): keep Today and Tasks eager because Today's cards and the tab badges read their data. For Money, Calendar and Inbox, skip the render in `mount` when the view is hidden and render in `show()`. Measure with the harness before and after.

**5. The Tasks list is not capped.** `tasks.js:542` (`render()`) builds every open and done row. With 300 tasks the Tasks view has 2768 DOM nodes. Money already caps the list at 40 with a "Show all" button (`money.js:751`).
Fix: cap at 50 rows with a "Show all N" button, as Money does. This cuts the node count and the cost of each render.

**6. `PA.store.all()` clones and sorts the whole list on every call.** `core.js:268` calls `strip` (`core.js:204`) and `fix` (`core.js:194`) for each object. Callers run it in loops: `tasks.js:155` (`dueNow`), `today.js:22` (`openTasks`), `today.js:351` (`doneToday`), `today.js:358` (`moneyLeft`), and `tasks.js:485-487` (`renderStrip`). Profile self time was about 36 ms in `fix`, 22 ms in `strip` and 4 ms in `all` for one write.
Fix: cache the result per list and clear the cache in `put`, `del` and the snapshot handler (`core.js:250-270`).

**7. Press ripple forces layout on every tap.** `fx.js:205-217`. Each `pointerdown` on a button calls `getComputedStyle` and `getBoundingClientRect` before inserting the ripple. Low cost (under 5 ms in the profile), but it runs on every press.
Fix: set `position: relative` for `.btn` and `button` in `app.css` and drop the `getComputedStyle` call. Read the rect only when the press starts inside the element.

**8. Sky animation cost on low-end phones is unmeasured.** `today.js:156-170` and `today.js:241-260`. 13 running animations (SVG cloud, twinkle, rays, mist, shimmer) give 60 fps on this host at 4x throttle. The pause path works when Today is hidden (`td-paused`, zero animations on Tasks). Background-tab pause is code-checked only. Stars and rays use infinite CSS animations on SVG attributes (`tdspin`, `tdcloud`), which can cost on real hardware. Not a confirmed problem; re-check on a device.
Fix if needed: animate only `transform` and `opacity`, and drop the rays layer on phones.

## Checked and passing

- No listener leak: window 18, document 7 listeners before and after 150 switches.
- No interval leak: 3 intervals throughout. `tasks.js:618` (`setInterval(renderStrip, 60000)`) and `core.js:663` are set once per mount and never cleared. This is harmless because they are singletons.
- Scroll handlers are rAF-throttled (`commands.js:254-262`). Parallax runs only while the hero is in view (`today.js:283`).
- Heap flat across tab switches. DOM count flat across tab switches.
- Sky pauses when Today is hidden (`td-paused`, verified).
- Money list is capped at 40 rows (`money.js:751`).
- Page errors: none in any run.

## Not done

- Device timings. Only throttled headless Chromium was used.
- Background-tab pause in a real hidden tab (headless did not hide the page).
- Cloud snapshot cost against the real store: the mock delivers snapshots in-process.
- Only fixes 1 and 3 were applied and measured (in the scratch copy). Fixes 2 and 4 to 8 are proposals and were not measured.

Raw data: `/tmp/claude-0/s/911279228487/scratchpad/r6-perf/results.json`, `/tmp/claude-0/s/911279228487/scratchpad/r6-perf/results-fixed.json`, and profiles from `/tmp/claude-0/s/911279228487/scratchpad/r6-perf/profile.js`.
