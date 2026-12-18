# Gmail study: what real subscription mail looks like (REAL-DATA squad)

Date: 2026-12-18. Method: 11 read-only Gmail MCP calls (8 `search_threads`, 3 `get_thread`) on the owner's real mailbox, 400-day window.
No write tools were called. No names, addresses, subjects, amounts or vendor names from the mailbox appear here.
Platforms (App Store, Google Play, Stripe) are named only because the parser has to handle their templates.
Every subscription vendor is written as `<vendor>`.

## 1. Headline numbers

| Query (400 days) | Threads read | Subscription-related | Notes |
|---|---|---|---|
| A. `subject:(receipt OR renewal OR subscription OR trial OR membership OR "your plan")` | 100 (2 pages) | ~79% | About 25 distinct subscriptions in ~79 relevant threads (≈3.2 threads per subscription). |
| B. `from:(email.apple.com OR googleplay-noreply@google.com OR stripe.com OR <wallet>) -category:promotions` | 50 | ~76% | Almost all overlap with A. The wallet's mail was mostly account or security notices. |
| C. lifecycle words `(cancelled OR canceled OR "has ended" OR expired …) (subscription OR membership OR plan) -category:promotions` | 30 | ~73% | Mostly overlaps with A. Found 2 status events that A missed. |
| D. body phrases `("free trial" OR "trial ends" OR "will renew" OR "auto-renew" OR "next billing" OR "billing date") -category:promotions` | 26 | ~54% | Found **3 subscriptions A never saw** (older, no keyword in the subject). |
| E. price change `("price increase" OR "price change" OR "new price" …)` | 22 | **~5%** (1/22) | Shop price-drop newsletters swamp it. Must be ANDed with subscription words. |
| F. `category:purchases` | 30 | ~13% | Deliveries, store orders, mail digests. Do not use. |

- **Duplication is heavy.** One storage subscription caused ~18 of the 100 threads in A: 6 monthly receipts, 6 "payment declined" notices, 2 "suspended", 2 "fix payment" and 2 "membership ended". Another vendor sent 5 failed-payment notices in 2 weeks. Without grouping, Claude sees the same subscription 5–18 times.
- **`resultCountEstimate` is useless.** For the same query it said 201 on page 1 and 65 on page 2; 201 looks like a cap. Never show it as a count.
- **Pagination:** `pageSize` max 50. `nextPageToken` is an opaque numeric string. 400 days of query A needed more than 2 pages (a 3rd token was still returned). Cap at 3–4 pages per query.
- **Message counts:** 93% of threads had 1 message and the rest 2. The SUMMARY view returns only the newest message, which is fine here.
- **Where the mail lands:** all real billing events were in CATEGORY_UPDATES. **Exception:** one vendor's trial-start and trial-ending mails were in CATEGORY_PROMOTIONS (2 of ~8 trial notices seen). So `-category:promotions` is safe for receipts, but not for trials.

## 2. Recommended query set (ranked)

Run all with `view: THREAD_VIEW_SUMMARY` (or MINIMAL), `pageSize: 50`, `newer_than:400d`. Union the results by thread id.

| # | Query | Expected precision | Why |
|---|---|---|---|
| 1 | `from:(email.apple.com OR googleplay-noreply@google.com) subject:(subscription OR receipt OR "order receipt" OR "billing problem")` | 85–90% | The biggest source. The noise is App Store receipts that hold only one-off in-app items (~10%). |
| 2 | `from:stripe.com` | ~95% (billing) | Merchants' Stripe mail: receipts, upcoming renewals, failed payments. The sender carries a stable merchant id (see §5). |
| 3 | `subject:(subscription OR membership OR renewal OR renew OR "your plan" OR "free trial" OR "trial ends" OR "trial ending") -category:promotions` | ~85% | Direct-billed vendors. |
| 4 | `("auto-renew" OR "automatically renew" OR "will renew" OR "next billing" OR "billing date" OR "trial ends" OR "free trial") -category:promotions` | ~55% | Lower precision, but finds subscriptions whose subjects have no keyword. Keep it. |
| 5 | `(cancelled OR canceled OR "has ended" OR expired OR expiring OR paused OR "payment declined" OR "billing problem" OR "update your payment") (subscription OR membership)` | ~73% | Status changes, needed for active, cancelled and paused. |
| 6 | `("price will change" OR "price is changing" OR "price increase" OR "new price") (subscription OR membership OR plan) -category:promotions` | not measured; est. >60% with the AND (5% without) | Price-change notices. |
| 7 | `category:promotions subject:(trial) ("trial ends" OR "trial starts" OR "your trial") newer_than:120d` | est. ~50% | Picks up trial notices that land in Promotions. Shorter window. |

**Do not use:** `category:purchases`, a bare `subject:receipt` (matches grocery and delivery receipts and betting deposits), or a price query without the subscription AND.

## 3. Two-pass pipeline

**Pass 0: local, free**
- Fetch queries 1–7, up to 2 pages each (3 for #1). That is ≤ ~16 search calls, typically 150–250 unique threads.
- Normalise each preview:
  - decode HTML entities (`&#39;`, `&amp;` seen in ~40% of snippets);
  - strip invisible padding (U+034F, U+FEFF, U+200C, U+00A0 runs; ~30% of snippets are mostly padding);
  - NFKC-normalise;
  - collapse whitespace;
  - cut to 200 chars.
- Drop obvious noise by rule:
  - category Promotions, except trial subjects;
  - "Delivered:" and order-delivered mail;
  - deposits and betting;
  - buy-now-pay-later installment mail (see §7);
  - wallet account notices (card added, security);
  - newsletters about the user's bank or card.
- Group by vendor key (§5). Per group, keep the newest 3 threads, plus every lifecycle or price thread.

**Pass 1: Claude shortlist (1–3 `sample` calls)**
- Send compact lines: `threadId | date(YYYY-MM-DD) | senderDomain | displayName | subject | snippet`, ~60 lines per call, inside `<emails>` with `PA.ai.DATA_NOTE`.
- Ask for strict JSON per group:
  - `{groupKey, isSubscription, name, vendor, amount?, currency?, cycle?, nextDate?, status?, trialEnd?, needBodyThreadId?}`
- Rules for Claude:
  - Set `needBodyThreadId` only when amount, cycle or nextDate is missing.
  - Pick the newest receipt-type thread.

**Pass 2: bodies, capped**
- Call `get_thread` with `messageFormat: PLAIN_TEXT` only for `needBodyThreadId`.
- **Cap: 15 per scan** (hard max 25), newest first. The UI offers "scan more" for the rest.
- Trim each body before the prompt:
  - redact PII (§7);
  - remove duplicated blocks;
  - cut at the footer;
  - cap 2,500 chars.
- One `sample` call per ~5 bodies, strict JSON, validated and capped per CONTRACT.

**Budget:** ≤16 search + ≤15 get_thread + ≤6 sample calls per full scan. Re-scans use `newer_than:` since `scan.lastScan`.

## 4. What is in the snippet vs. only in the body

| Template (abstract) | Amount in snippet? | Cycle | Next / expiry date | Notes |
|---|---|---|---|---|
| App Store "Subscription Confirmed" | Sometimes (~40%). Often cut off by card-ad boilerplate before the price. | Sometimes ("(1 month)", "/month", "Weekly", "Annual") | No | Name of app + plan is reliable. "Trial $X every month for N months" = **intro price**, not a free trial. |
| App Store "Subscription Expiring" | **Yes** | Yes ("(Monthly)", "(Annual)") | **Yes** ("Expires <date>") | Means auto-renew is off: cancelled, with access until the date. |
| App Store "Subscription Billing Problem" | Yes | Yes | No | Payment at risk; still subscribed. |
| App Store "Your receipt" | **No** (order id and ad text only) | Body | Body ("Renews <date>") | **May bundle several lines** (seen: 1 subscription + 1 in-app item). See §6. |
| Google Play renewal receipt | **No** | Body ("$X/month") | No | Body is clean plain text. |
| Google Play new subscription | Yes, intro and later price | Yes | Yes (date the full price starts) | Pattern: "charged $A/month for N months, then $B/month starting <date>". |
| Google Play declined / suspended | No | No | Sometimes (a "take action by <date>" mail from the vendor) | Lifecycle only. |
| Stripe receipt (`invoice+statements+acct_…`) | **No** (snippet = subject + padding) | Body: plan "(monthly)" and a period "Mon D–Mon D, YYYY" | Body: period end = next date | Plaintext is ~1 KB even when `sizeEstimate` is 0.3–1.2 MB (images + 2 PDF attachments). |
| Stripe older receipt (`receipts+acct_…`) | **Yes** ("Amount paid $X Date paid …") | No | No | |
| Stripe upcoming (`upcoming-invoice+acct_…`) | No | Sometimes (plan name "(monthly)") | **Yes** ("will automatically renew on <date>") | Arrives ~3 days before. |
| Stripe failed (`failed-payments+acct_…`) | No | No | No | Lifecycle only; repeats every 1–3 days. |
| Direct vendor trial-ending | Rarely | Rarely | Often ("trial ends on <weekday>, <date>") | Some have a snippet of only a slogan. |
| Direct vendor "free trial receipt" | "Total: Free" | No | No | Status: trial. |
| Direct vendor price-change notice | **Yes, old and new** ("from $A/month to $B/month") | Yes | Month only ("billing date in <Month>") | Best price-history source. |
| Direct vendor paused / pause ending | No | No | No | Status: paused. A "pause ending" mail means it resumes soon. |
| Vendor renewal reminder (marketing template) | No | No | No | Snippet is a slogan; the body is needed. |
| Store membership purchase receipt | **No snippet at all** (field missing) | n/a | n/a | Not a subscription charge. Exclude. |

**Rough share:** about 30–35% of subscription threads give an amount in the snippet. About 25% give a usable date. Cycle can be inferred in ~45%. So bodies are needed for most new groups. The fix is to fetch **one** body per group, not one per thread.

## 5. Vendor key and dedupe rules

Vendor key, in priority order:
1. **App Store:** the sender is always the platform, so **never key on the sender**. Key on `app name + subscription product` from the snippet or body ("App <X> Subscription <Y> Content Provider <Z>"). The content provider is a good tiebreak.
2. **Google Play:** key on the item "(by <developer>)" plus the product. The order number has the form `SOP.<base>..N`. **`<base>` stays the same across renewals and `N` goes up by 1 each charge.** It is the perfect dedupe key and also counts renewals. A refund mail quotes the same id.
3. **Stripe:** the sender local part has `+acct_<id>@stripe.com` with prefixes invoice+statements, upcoming-invoice, failed-payments or receipts. **`acct_<id>` is a stable merchant key across all 4 kinds.** The display name is the merchant brand.
4. **Direct vendors:** use the registrable domain of the sender. One vendor used 2–3 subdomains (`email.`, `update.`, `notifications.`, `orders.`, `info.`, `news.`, `e.`, `mg.`). Strip down to eTLD+1.
5. **Cross-channel:** the same brand can bill through the App Store **and** directly, or mail from a course or marketing platform domain. Keep separate records when the billing channel differs, because they have different cancel paths. Offer a merge only when the normalised brand name matches.

Merge rules:
- One record per vendor key. `sourceThreadIds` = the newest ≤10.
- **amount** = the newest *charge* amount (receipt or renewal), not an intro or ad price. Store the line price before tax; the App Store shows tax only on the total.
- **priceHistory:** add an entry each time a receipt amount differs from the previous one. Sort by date, keep ≤24.
  - An explicit price-change notice adds a future entry, flagged as such.
  - Intro pricing ("$A for N months, then $B") adds `{date: switchDate, amount: B}`. Raise an insight: "price goes up on <date>".
- **nextDate:**
  1. explicit "Renews <date>" or "will automatically renew on <date>" or a Stripe period end;
  2. otherwise the last charge date + cycle;
  3. if that is in the past, roll forward.
- **cycle** from text ("/month", "(Monthly)", "(1 month)", "Weekly", "(Annual)", "/year"). Otherwise infer from the gap between ≥2 receipts: 6–8 days = weekly, 27–32 = monthly, 85–95 = quarterly, 360–370 = yearly.

## 6. App Store receipts that bundle items

- The PLAIN_TEXT body is a markdown pipe table, ~9 KB, and **the whole receipt appears twice** (an HTML part and an alt part flattened together).
- About 75% of it is legal and card-ad boilerplate.
- Item rows look like:
  - `| | <App> <Product> (<Cycle>) Renews <Mon D, YYYY> <device> [Report a Problem](…) | |` followed by `| $X.XX |` on its own row
  - `| | <Item> <Item> In-App Purchase | |` followed by `| $X.XX |`
- Then come `Subtotal`, `Tax` and `TOTAL`.
- Rules:
  - A line with **"Renews"** is a subscription.
  - A line with **"In-App Purchase"** is one-off. Ignore it.
  - Split per line.
  - Never use TOTAL as a subscription amount.
  - De-duplicate repeated item lines by (product, price).
- Snippets of the form "…used to purchase <first item> and other items" mean the receipt has several lines; the body is needed.
- Seen in the 100-thread sample: ~8 bundle or one-off receipts, of which ~2 contained a subscription line.

## 7. Status rules (latest event wins, with precedence)

Sort each group's events by date. Apply the newest *decisive* event:

| Signal (abstract wording) | Status |
|---|---|
| Charge receipt or renewal ("continues and you've been charged", "Renews <date>", Stripe receipt) | active |
| "Subscription Confirmed" with a price | active (or trial if the line says free trial) |
| Intro offer ("$A for N months, then $B", "Trial $X every month for N months") | **active** at amount A, with a scheduled price change. *Not* 'trial': it is not free. |
| "Free trial", "Total: Free", "trial starts", "trial ends on <date>" | trial (trialEnd = the date; if missing, start + 7/14/30 per text) |
| "Subscription Expiring … Expires <date>" | cancelled (`cancelledAt` = mail date; keep nextDate = expiry as "access until") |
| "successfully cancelled", "membership ended", "downgraded to a free membership", a creator's "I saw you cancelled" retention mail | cancelled |
| "membership is paused" | paused; "pause is ending" → active on the date |
| "Payment declined", "Billing Problem", "suspended", failed-payments, "update your payment method" | **not decisive.** Keep the previous status and flag "payment problem". It becomes cancelled only if an "ended" mail follows. |
| Refund approved quoting the same order id, followed by a new purchase | treat the new purchase as the current state |

## 8. Pitfalls seen in real data

1. **Noise that matches the keywords:**
   - betting "deposit receipts";
   - grocery and delivery receipts;
   - warehouse-store receipts (the store sells memberships, but these are purchases);
   - a promo saying "no subscription needed";
   - "Subscription Killer / lifetime" upsells;
   - "3 free months" device offers;
   - "40% off membership" from a creator platform;
   - credit-card invitations saying "no annual fee".
2. **Buy-now-pay-later installments look exactly like subscriptions** ("Your next payment of $X will be charged on <date>"). Exclude known installment providers and phrases like "payment N of 4" or "1st payment received".
3. **Self-referential:** subscription-manager apps are themselves subscriptions, and their marketing uses every keyword.
4. **Sender display name can be the user's own name** (a wallet's notice showed the account holder's name as the display name). Never take the vendor from `displayName` alone; prefer the domain or `acct_` key.
5. **Homoglyphs:** an app name contained a Cyrillic "о" inside a Latin word. NFKC does not fix this. Compare on a confusable-folded key (or ASCII-fold Latin-lookalikes) so the same app does not become two vendors. Show the original only via textContent.
6. **Snippet hygiene:** HTML entities, long invisible-character padding, emoji in subjects, a missing `snippet` field (2/100), and truncation at ~200 chars. The App Store's card-ad text uses ~80 of those chars.
7. **PII inside bodies:** App Store receipts include the account email, **full name and postal billing address**, and the payment method. Stripe bodies include the merchant's support email and phone. Google Play includes the card brand and last 4. **Redact before sending to Claude:**
   - drop the "BILLED TO …" cell up to the next `|`;
   - drop `APPLE ACCOUNT <email>`;
   - mask digits after "ending in", "Visa-", "MasterCard ….", "Credit Card:" and "Payment method -";
   - drop the user's own address.
   - Never store raw bodies.
8. **`sizeEstimate` is not body length.** Stripe mails were 0.3–1.2 MB because of images and PDFs, but only ~1 KB as plaintext. Don't skip big mails, and never fetch FULL_CONTENT (HTML); PLAIN_TEXT is enough.
9. **Dates:**
   - Header `date` is UTC while body dates are local ("9:12:36 PM EST"). Prefer the body date for charges, or the header in the user's timezone, to avoid off-by-one days.
   - Formats seen: "Nov 22, 2026", "December 21, 2026", "Thursday, August 27, 2026", "Aug 11–Sep 11, 2026" (en dash), "billing date in March" (month only).
10. **Currency:** only "$" in this mailbox; ISO codes never appear. Default to `settings.currency` and let Claude return the currency only when a non-$ symbol or code appears.
11. **Weekly plans exist** ("Pro Weekly Plan", "Pro Weekly"). Monthly-equivalent cost = weekly × 52/12; they are the biggest hidden-cost insight.
12. **Annual plans** appear only once a year. 400 days is the right window; anything shorter misses them.
13. **Repeated lifecycle spam** (declined ×6, failed-payment ×5) must collapse to one status flag, not 6 alerts.
14. **"Membership" mail that isn't billing:** benefits updates, "more reasons to love your membership" and travel cross-sell from a membership vendor. Useful only as weak evidence that a membership exists. Never take an amount from them.
15. **Prompt injection surface:** snippets are vendor-written marketing ("Act now", "Final call"). Pass them only as data in tags. Claude output validated per CONTRACT.

## 9. Fields: where to get them

| Field | Snippet reliable? | Body needed? |
|---|---|---|
| name | Yes for App Store (app + product), Stripe ("subscription for <plan>"), price notices; partial elsewhere | Sometimes |
| vendor key | Yes (sender + rules in §5) | No |
| amount | ~1/3 of threads | Usually (App Store receipts, Play renewals, Stripe receipts) |
| currency | Symbol present whenever an amount is | No |
| cycle | ~45% | Often; else infer from receipt spacing |
| nextDate | Expiring, upcoming-invoice, trial-ending, intro-price mails | App Store receipts ("Renews"), Stripe period |
| status | Yes, from the subject and the first snippet words (Confirmed / Expiring / Billing Problem / declined / ended / paused / trial) | Rarely |
| trialEnd | Trial-ending mails | Sometimes |
| cancelUrl | Never in the snippet | Body links: App Store/Play "manage subscriptions" links are https and platform-owned. Use only https links, per CONTRACT. |
| priceHistory | From the series of receipts plus price-change snippets | Per-receipt amounts |
