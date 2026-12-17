# R6 audit 1: real connectors vs the app

Method: read every `PA.mcp.call` site, then made 9 read-only calls to the owner's real Gmail, Google Calendar and Google Drive, using the same arguments the app sends (`search_threads` with THREAD_VIEW_SUMMARY for the inbox, important and sent queries; `get_thread` PLAIN_TEXT; `list_events` with startTime/endTime/orderBy/pageSize; `search_files` with BRIEF snippets; `read_file_content`). No write tools were called. The `create_draft` and `create_event` schemas were read but never called. All values below are redacted.

## Ranked mismatches

### 1. HIGH: Ask never reads Drive file bodies (`ask.js:239`)
- **Real:** `read_file_content` returns `{"fileContent":"<markdown str>","title":"<str>","viewUrl":"<https url>"}`.
- **Code expects:** `r.content ?? r.text`, which is what the mock returns as `{content}`.
- **What the user sees:** `fileText` is always null, with no error. Answers come only from the ~400-character snippet, so the read-the-top-file feature does nothing.
- **Fix:** `str(r?.fileContent ?? r?.content ?? r?.text, MAX_FILE)`.

### 2. HIGH: Promotions and receipts land in "Needs you" (`inbox.js:227`)
- **Real:** Gmail puts `IMPORTANT` on marketing and order mail all the time. Seen in the data: `["CATEGORY_PROMOTIONS","UNREAD","IMPORTANT","INBOX"]` and `["UNREAD","IMPORTANT","CATEGORY_UPDATES","INBOX"]`. All 4 of 4 `is:important` results were promos, order confirmations or marketing notifications.
- **Code:** `if (!labels.has('IMPORTANT') && cat.length ...)`, so any IMPORTANT thread goes to `needs`.
- **What the user sees:** "Needs you", the Inbox sprint queue (`unread && section==='needs'`) and the Today "important" count (`inbox:summary`) fill with marketing.
- **Fix:** let the category win. PROMOTIONS or SOCIAL means `promos`. UPDATES or FORUMS means `updates`, even when IMPORTANT. Only no category, or CATEGORY_PERSONAL, means `needs`. Count `important` only for `needs` threads.

### 3. MED: Snippets show HTML entities and invisible padding (`inbox.js:233`, `ask.js:126`, `calendar.js:569`, `money.js:667`)
- **Real:** `"snippet":"<text> don&#39;t <text>"` and `"<text> \u034F \uFEFF \u034F ... (x80)"`. Marketing preheader padding is made of U+034F, U+FEFF and U+200C characters.
- **Code:** shows them as-is through textContent, so users see a literal `&#39;` and long runs of blank glyphs. They also eat the 140, 160 and 300 character budgets and the Claude prompt budget in money and ask.
- **Fix:** add one shared `PA.cleanSnippet(s)` that decodes `&#\d+;`, `&amp;`, `&quot;`, `&lt;`, `&gt;` and `&#39;` (decode to text, never to markup), strips `[\u034F\u200B-\u200D\u2060\uFEFF\u00AD]`, and collapses whitespace. Apply it to every snippet.

### 4. MED: Mail bodies are Markdown-ish (converted from HTML), not plain text (`inbox.js:405`, `:614`, `convoOf :163`, `nudge :474`)
- **Real:** `plaintextBody` of an HTML-only mail looks like `"| |\n| | ### <str> | |\n...[<str>](https://<tracking url, ~1.5k chars>)"`: Markdown table pipes, `###` headings, and very long tracking links.
- **Code:** shows it raw in the reader and sprint, and feeds it to Claude after cutting at 1500 or 3000 characters.
- **What the user sees:** pipe-and-hash noise in the reader. One tracking URL can use up half of the 3000-character prompt budget, so Summarize and Draft reply see little real text.
- **Fix:** a `bodyText()` helper that:
  - turns `[t](url)` into `t`
  - strips lines made only of `|`, spaces or `:-`
  - removes leading `#{1,6} `
  - replaces bare URLs over 80 characters with `[link]`
  - drops quoted history: lines starting with `>`, and everything after `On ... wrote:`

  Also make `convoOf` build from the newest message backwards (like `nudge`). Today it keeps the oldest 3000 characters, so the latest reply in a long thread is cut.

### 5. MED: Drive snippets are Markdown, and Ask reads the newest file, not the best match (`ask.js:118-120`, `calendar.js:572-574`)
- **Real:** `contentSnippet` is about 1000 characters even at BRIEF. It looks like `"# <str>\n\n## 1\\. <str> ... \\<- ... <!-- end list --> ... ``` csv,rows"`. It can also be `""`, for example for a `video/mp4`.
- **Code:** clips this to 400 or 160 characters and shows Markdown noise. `orderBy: 'modifiedTime desc'` replaces relevance ranking, so `items[0]` is the most recently changed match. In the real results that was an unrelated doc, and the list included shared sheets and an mp4. `read_file_content` then runs on that file. On a video it errors and the error is swallowed.
- **Fix:**
  - Remove `orderBy` in `ask.js`, so results are ranked by relevance.
  - Skip `video/*` and `image/*` for the read.
  - Run snippets through a small Markdown strip: drop `#`, `` ``` ``, `<!-- -->` and backslash escapes.

### 6. MED: Follow-ups will nag about automated sent mail (`inbox.js:9`, `:365`)
- **Real:** `in:sent` returns Gmail's auto-generated unsubscribe mails. They look like `{"subject":"unsubscribev1.<token>","toRecipients":["unsubscribe@<domain>"],"snippet":"This message was automatically generated by Gmail."}`.
- **Code:** any sent thread whose last sender is me becomes a follow-up, so the user would get "Draft nudge" for unsubscribe robots.
- **Fix:** in the follow-ups filter, skip a thread when `to` matches `/^(unsubscribe|no-?reply|noreply|donotreply|notifications?)@/i`, or when the subject matches `/^unsubscribe/i`. Optionally add `-subject:unsubscribe` to the query.

### 7. LOW: Free or transparent events count as busy (`calendar.js:164-176` normalize, then `core.js:152` freeSlots)
- **Real:** `FROM_GMAIL` events carry `"transparency":"transparent","availability":"AVAILABILITY_FREE"`. Some timed ones run 1 to 4 hours, for example reservations or tickets. Events can also include `attendees[{self:true,responseStatus:"declined"}]`.
- **Code:** sees no difference. Every timed event blocks free slots, and declined events still show.
- **Fix:** in `normalize`, carry `free: r.transparency==='transparent'`, and drop events where `attendees.find(a=>a.self)?.responseStatus==='declined'`. `freeSlots` should then skip `e.free`.

### 8. LOW: Calendar time zone vs browser time zone (`calendar.js:201`, `:16`, `tasks.js:320`, `:383`)
- **Real:** inputs with no offset are resolved in the calendar's zone (the response has `"timeZone":"<IANA>"`).
- **Code:** builds `startTime`/`endTime` from the browser's local clock.
- **What the user sees:** when the device zone differs from the calendar zone (travel, or a VPN browser), the week window shifts and Plan, Focus or create_event books at the wrong hour.
- **Fix:** send `timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone` on `list_events` and every `create_event`.

### 9. LOW: Sender names (`inbox.js:133`, `ask.js:125`)
- **Real:** `sender` is a bare address (`"<addr>"`), never `Name <addr>`. The name is only in `addressDisplayNames:[{displayName,emailAddress}]`. In real data that array held only the sender, including on sent mail.
- **inbox.js:** `nameOf` works today through its fallback. Make it match `emailAddress` (case-insensitive) to the sender instead of taking the first entry.
- **ask.js `searchMail`:** shows the raw email address as "From". It should use the same display-name lookup.

### 10. LOW: Payload robustness (`core.js:333-339`)
- **Real:** empty results come back as `{}`. Calendar omits `events`, Gmail omits `threads`. All callers already guard with `Array.isArray`, so this is fine.
- **Untested:** whether the runtime's `payload` is always parsed JSON. `rawCall` returns `r.payload` as-is.
- **Fix:** `if (typeof p === 'string') try { return JSON.parse(p) } catch {}` so a string payload doesn't silently empty every list.

## What matched fine
- **Calendar:** `{events[], nextPageToken, timeZone}` and the event fields `id`, `summary`, `location`, `description`, `htmlLink`, `status`, `start/end.{date | dateTime+offset, timeZone}`. All-day end dates are exclusive, which `normalize` handles. Recurring instances come pre-expanded (`recurringEventId`). The 3-page loop works with the real `nextPageToken`.
- **Gmail search:** `{threads[], nextPageToken, resultCountEstimate}` (the estimate is a string, but unused). Each thread is `{id, messageCount, viewUrl, messages[≤1]}` and each message is `{id, threadId, subject, snippet, sender, date (ISO Z), labelIds, toRecipients, addressDisplayNames}`. `toRecipients` case varies, which is fine because `emailOf` lowercases. `viewUrl` is `https://mail.google.com/mail/?authuser=…#all/thread-f:…`, which passes `safeUrl`. `ago()` parses the dates.
- **Gmail get_thread:** `{id, messageCount, viewUrl, messages[]}`, with `plaintextBody` present on each message.
- **Drive search:** `{files[], nextPageToken}` with `id`, `title`, `mimeType`, `modifiedTime`, `viewUrl` and `contentSnippet`, exactly as the code reads them.
- **Write schemas (read only, not called):** the `create_draft` args (`to[]`, `subject`, `body`, `replyToMessageId`) and the `create_event` args (`summary`, `startTime`, `endTime`, `allDay`) match what the app sends.
- **Money:** `scanLines` uses `addressDisplayNames[0].displayName`, which is correct for real mail.

## Mock changes so tests reflect reality (`test/mock-claude.js`)
1. `read_file_content` should return `{fileContent, title, viewUrl}` instead of `{content}`. This turns finding 1 into a failing test.
2. Gmail messages should use a bare-address `sender`, with the name only in `addressDisplayNames`. On sent mail, `addressDisplayNames` should hold the sender (me), not the recipients.
3. Add rows with `IMPORTANT` plus `CATEGORY_PROMOTIONS`, and `IMPORTANT` plus `CATEGORY_UPDATES`, and assert they are not in "Needs you" or the sprint.
4. Add snippets containing `&#39;` and a run of `\u034F \uFEFF` padding, and assert neither is rendered.
5. Add an HTML-converted `plaintextBody` (pipe tables, `###`, `[t](https://long…)`) and a reply that quotes the previous message with `On … wrote:` / `>`.
6. Drive `contentSnippet` values should be Markdown with escapes and `<!-- end list -->`. Add an `video/mp4` file with an empty snippet.
7. Calendar should:
   - return `{}` (no `events` key) for an empty week
   - include a timed `FROM_GMAIL` event with `transparency:"transparent"`
   - include an event the user declined
   - add `timeZone` to each `start` and `end`
8. `search_threads` should return `resultCountEstimate` as a string, and `{}` for an empty `in:sent` follow-ups query.
9. Add an `in:sent` thread to `unsubscribe@…` with an `unsubscribev1.<token>` subject.
