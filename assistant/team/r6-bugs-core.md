# Release 6 audit 2: core / commands / settings / sounds / fx / icons / index.html

Auditor 2 of 12. Read-only on app code. Every finding below was traced through the code end to end. Findings 1–4 were
also reproduced in headless Chromium with test/mock-claude.js (scripts in
/tmp/claude-0/s/911279228487/scratchpad/r6/a2/t1.js … t5.js). They are ranked by severity.

---

## 1. HIGH: a pref write before the first cloud snapshot wipes the user's whole cloud pref (settings, today, money…)
**Where:** core.js:251 (`onSnap`: `if (cur && cur._dirty && (cur.updated||0) >= (data.updated||0)) continue;`). Pref writers
build the whole document from the local copy: core.js:293 `setPref`, sounds.js:139-140, settings.js:14 `save`, settings.js:70-75 `saveDay`.

**Path:** on a new device, or after site data is cleared, `PA.store.pref('settings')` is `{}` until the first non-cache
snapshot arrives. That snapshot comes after `cap('db')`/`cap('user')` resolve (up to 12 s), and never arrives while the
app is offline, because `fromCache` snapshots are ignored. Any pref write in that window stores `{...{}, patch}` with
`updated = now`. When the snapshot arrives, the local dirty copy is newer, so the app keeps it and pushes it, and the cloud
document is replaced.
Triggers include: tapping the bell in the app bar (sound.set), opening and closing Settings (its onclose always calls
`commit()`, which writes the `settings` and `today` prefs), and any connector or Claude call (`actSave` writes the
`activity` pref 1.5 s later).

**Repro (t3.js):** seed the cloud with `prefs/settings = {accent:'teal', welcomed:true, memory:['I work nights'], name:'Omar'}`
and delay `claude.use('db')` by 2.5 s. Click `#sound-btn` right after load.
Result: cloud and local are both `{"sound":false,"id":"settings",…}`. Accent, name, memory and welcomed are lost on every device.

**Impact:** silent loss of settings, "things Claude should know", Today profile, budgets and pay cycle (money pref), for the
user's whole account, on their first visit from a new phone.

**Minimal fix (core.js onSnap):** on the list's first real snapshot, merge local fields over cloud fields for prefs, so cloud
fields are not dropped:
```js
if (cur && cur._dirty && (cur.updated || 0) >= (data.updated || 0)) {
  if (!s.synced && n === 'prefs') s.m.set(id, {...data, ...cur});   // keep cloud fields the stale local copy never had
  continue;
}
```
(Or make `setPref` patch-based and keep the set of changed keys on the dirty copy.)

---

## 2. HIGH: a failed cloud write is never retried, and the sync pill then says "Saved"
**Where:** core.js:227-236 (`push` catch → `dbErr` only), core.js:245 (`onSnap` sets `syncErr = false` for *any* list),
core.js:178 (`syncState` ignores `_dirty` items), core.js:302 (the `online` event only repaints).

**Path:** a write rejects (network blip, server_unavailable). The item stays `_dirty` in memory and localStorage, but
nothing re-pushes it until a snapshot arrives for the same list. That only happens after another write to that list, or
on reload. Meanwhile, a snapshot of any other list (for example the `activity` pref that every connector call writes)
sets `syncErr = false`, so the pill shows "Saved".

**Repro (t5.js):** `__mockDbFail='unavailable'`, then `PA.store.put('tasks',{id:'t1',…})`. Clear the failure and fire
`online`. After 3 s: `syncState()` is `"saved"` and the cloud has no `t1`.

**Impact:** the user is told their task, expense or setting is saved when it exists only on this device. If they
switch devices, it is missing.

**Minimal fix:**
- Add `const retryDirty = () => { for (const n in states) { const s = states[n]; if (db && s.synced) for (const o of s.m.values()) if (o._dirty) push(n, o); } };`
  and call it on `online` and on a backoff timer (for example 5 s, then 30 s) after a write error.
- In `syncState`, report `offline` (or `saving`) while any synced list holds `_dirty` items. Do not let `onSnap(n)` clear an
  error that came from a different list.

---

## 3. MEDIUM: closing the command bar leaves the microphone listening, and the reopened mic shows "off"
**Where:** commands.js:192-207 (`present` attaches a new mic every time; `modal.onclose` never stops dictation);
core.js:516-547 (`PA.dictation` has no stop or detach; `dictActive` keeps pointing at the detached button).
The same happens when Approve on an event or draft swaps the sheet for `PA.confirm` (commands.js:95/106), and in
ask.js and tasks.js wherever their mic's container goes away.

**Repro (t4.js):** open the command bar, click the mic (aria-pressed=true), press Escape. The recogniser had `start` 1
and `stop` 0 calls. Reopen: the new mic shows `aria-pressed="false"` while the old session is still live. Its
`onFinal` still appends to `st.text`, so speech captured after closing turns up, or is wiped, in a later command.

**Impact:** the microphone keeps listening after the user believes they closed it. This is a privacy and trust problem.
The UI state is also wrong.

**Minimal fix:** add `PA.dictation.stop()` to core.js (`if (dictActive) { dictActive.set(false); dictActive = null; try { dictCap.now()?.stop?.(); } catch {} }`)
and call it from the command bar's `modal.onclose` and before `PA.confirm` in `approve`. Alternatively, have `attach` stop
when `btn.isConnected` is false at the next partial/final event.

---

## 4. LOW-MEDIUM: two writes to the same item in the same millisecond lose the second write (locally and in the cloud)
**Where:** core.js:271-273 (`updated: Date.now()`), core.js:230 and core.js:235 (`push` identifies the version by `updated`).

**Path:** the 1st put pushes and goes in flight. The 2nd put in the same ms has an equal `updated`, so `push` returns
(inflight). When the 1st write resolves, `cur.updated === o.updated`, so `_dirty` is deleted and no re-push happens.
The next snapshot then overwrites local with the 1st version.

**Repro (t2.js):** 50 × `put('zz',{id,v:1}); put('zz',{id,v:2})` in cloud mode. 47 of 50 end with `v:1` locally and in the cloud.
In-scope caller at risk: settings.js:160-164 (welcome `finish` writes `settings` twice in one handler: `saveDay` and then
`save(patch)`). In a headless run there were 15 ms between them because of the Today re-render, so this mostly bites
fast devices and any module that writes the same pref twice synchronously.

**Impact:** a lost welcome result (accent, fact, `welcomed`), or another lost edit.

**Minimal fix (core.js put):** `const now = Math.max(Date.now(), (old?.updated || 0) + 1);` so each version is unique.

---

## 5. LOW-MEDIUM: command bar silently drops events that cross midnight
**Where:** commands.js:42 `… || a.end <= a.start) continue;`

**Path:** "movie at 11pm" gives Claude's default one-hour event `start:'23:00', end:'00:00'`. Validation drops it. If it
was the only action, the user sees "I could not turn that into anything I can do."

**Fix:** accept `end <= start` as ending the next day. Keep an `endDate` (`PA.addDays(a.date, 1)`), use it in
`create_event.endTime` and in the confirm/summary text. Still reject `end === start`.

---

## 6. LOW: closing the welcome with Escape, X or the backdrop keeps the preview accent
**Where:** settings.js:180 (the swatch sets `documentElement.dataset.accent` directly). Only `finish()` re-applies the saved
accent (settings.js:164/165 through the prefs listener). Closing the modal any other way does not.

**Impact:** the app shows an accent the user never saved. It reverts at the next pref change or reload.

**Fix:** in `welcome()`, after `m = PA.modal(...)`, add `m.onclose = applyAccent;`.

---

## Checked and found OK (no action)
- core dates: `PA.addDays` and `freeSlots` use local `setDate`/`setHours` and are DST-safe. `PA.today()` is local. `isDate` round-trips.
- Modal stacking: `PA.confirm` replaced by another modal resolves `false`. The opener is captured after the previous close, so
  focus returns correctly. The keydown and click listeners are removed on close.
- Command bar: `go()` is guarded by `busy` and `seq`; `approve` is guarded by `busy`, `done` and `confirming`; approve-all only takes pending local
  cards. The `go` and Approve buttons are re-enabled on every error path.
- `amountOf`, `isTime`, `isEmail` and category whitelists are sound. Every icon name used in code exists in icons.js.
- Lower confidence, not filed: on iOS, sounds.js `ensure()` only resumes a `suspended` context, and `sound()` returns on
  WebKit's non-standard `interrupted` state (sounds.js:107/131). Sounds may stay silent after a phone call until reload.
  Worth a device check: treat `interrupted` like `suspended`.
