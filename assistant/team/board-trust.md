# Board seat: trust, privacy, accessibility

Read: CONTRACT.md, core.js, inbox.js, ask.js. Seat owner: TRUST, PRIVACY & ACCESSIBILITY.

## What the code shows today
- All connector calls go through one choke point, `PA.mcp.call` (core.js). All Claude calls go through `PA.ai.ask` / `PA.ai.json`. Both are good places to log activity.
- `PA.store.del` (core.js) deletes at once with no undo. Only `PA.toast` has an action button, and nothing uses it for undo.
- Store write failures only reach `console.warn` (`dbErr`, core.js). The user is told only on quota errors, so a failed cloud sync is silent.
- ask.js saves every question to prefs `ask.recent`, which is cloud-synced. Drive text up to 6000 chars goes to Claude (ask.js:217).
- Modals trap focus and close on Esc. `aria-live` is used in ask.js and inbox.js. Tabs support arrow keys. There is no shortcut or command palette.

## 10 changes

1. **Activity log ("What Claude and connectors touched")**
   Pitch: a page listing every connector call and Claude prompt: time, server, tool, query (not the body), and result count. Hook it in `PA.mcp.call` and `PA.ai.ask/json`.
   Trust: the owner can check what left the app. Effort: S.

2. **"What Claude saw" panel**
   Pitch: next to each AI answer, a "See what was sent" button showing the exact prompt after truncation and `PA.ai.data` escaping.
   Trust: answers can be checked against their sources. Effort: S.

3. **Undo for every delete and draft save**
   Pitch: `PA.toast(msg, {action:{label:'Undo'}})` is already in core. Keep deleted items as tombstones for 10 s and restore them on Undo. Use it for tasks, bills, drafts and follow-up dismissals.
   Trust: a mis-tap is never permanent. Effort: S.

4. **Visible sync status**
   Pitch: a small dot in the header: "Saved to cloud / Saving / Offline, saved on this device / Sync failed, tap to retry". Show it from `store:error` and `store:mode`, which already exist.
   Trust: the owner knows whether data is safe. Effort: S.

5. **Data export and delete-all**
   Pitch: a Settings page that exports all lists and prefs as JSON, and "Delete everything" behind a typed confirmation. It also clears `ask.recent` and the `pa:` localStorage mirror.
   Trust: the owner can leave with their data. Effort: M.

6. **Offline resilience**
   Pitch: show cached connector data with its timestamp (already in the contract). Queue local writes and replay them when online. Show "Not sent, will retry when online" for drafts. Never replay a draft automatically.
   Effort: M.

7. **Large-text and reduced-motion mode**
   Pitch: a text-size toggle (up to 200%) using rem-based sizing, plus `prefers-reduced-motion` support for the sounds and animations. Check that the 360 px layout still holds.
   Effort: S (CSS variables) to M (full audit).

8. **Screen-reader flows**
   Pitch: a live region announcing "3 drafts saved", "Sent to Calendar", and "Loaded 20 threads". Give each list a heading. Make the bundle buttons say which bundle they summarize.
   Effort: S.

9. **Keyboard shortcuts and command palette**
   Pitch: `/` or Ctrl+K opens a palette listing tabs and actions ("New task", "Ask", "Search mail"). Use `?` for the help list. Add a visible focus ring everywhere.
   Effort: M.

10. **Error recovery with a plain next step**
    Pitch: each error says what failed, what was not changed, and one action ("Reconnect Gmail", "Try again"). Use `PA.mcp.errText` and `PA.ai.errText`. Make sure no error leaves the UI half-updated.
    Effort: S.

## Top 3 (ranked)
1. Activity log plus "What Claude saw" (1, 2): the strongest trust signal, and cheap because both go through one function each. S.
2. Undo on every delete and draft (3): removes the fear of mistakes. S.
3. Visible sync status (4): stops silent data loss. S.

## Three riskiest things no future feature may do
1. **Send, or write to the outside world, without a click and a confirm.** Mail may only be saved as a draft (`create_draft`). Calendar writes and drafts need a click plus `PA.confirm`. No timer, no background job and no Claude output may trigger a write.
2. **Let untrusted content steer actions or leave the device unseen.** Email and Drive text is data, not instructions. Claude output is never executed, and no connector text reaches an action. Anything sent to Claude must be visible in the activity log.
3. **Store more than the user chose, or sync it silently.** Do not save answers, email bodies or file text to prefs or the cloud (ask.js already avoids this: keep it that way). Any new stored field needs a clear purpose, a delete path, and a line in the export.
