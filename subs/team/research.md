# Subscription tracker research (research squad)

Evidence note: WebSearch returned mostly roundups, App Store listings and vendor help pages. It returned no first-hand user threads (no Reddit), and nothing on "false positive" detection. Claims about user complaints below come from the FTC/press record on Rocket Money and from roundups, and are marked where thin.

## Top 10 patterns to copy
1. **Manual-first, no bank link.** Bobby and Subby are praised as the privacy-friendly option because they never touch bank accounts. Our Gmail scan with review-before-save follows the same idea. Sources: https://www.rocketmoney.com/learn/personal-finance/best-subscription-management-apps , https://www.subtracker.io/best/best-subscription-tracker-apps-2026
2. **Detect, then ask.** Monarch scans synced transactions for repeating charges and lets users add recurring items by hand. Keep the "Find" list as proposals the user approves. Source: https://help.monarch.com/hc/en-us/articles/4890751141908
3. **Calendar plus list for upcoming charges.** Monarch switches between list and calendar, with colour states (paid as expected, paid at a different amount, upcoming). On mobile it shows both together. Source: https://help.monarch.com/hc/en-us/articles/4890751141908 , https://monarchmoney.com/features/recurring
4. **Configurable renewal reminders.** Competitors offer lead times of 3 days, 1 day or same day (Bobby: days or weeks before). Ours: `remindDays` plus a calendar event on request. Sources: https://apps.apple.com/app/bobby-track-subscriptions/id1059152023 , https://apps.apple.com/us/app/-/id6757347320
5. **Reminders carry the price and the date.** One developer note says reminders without the price for that date, and missed trial ends or price changes, were real failures. Source: https://apps.apple.com/app/id6754086277
6. **Price-creep alerts.** Few apps do this (Subtrax advertises it). Our `priceHistory` field gives it for free. Source: https://apps.apple.com/ca/app/subtrax/id6780137126
7. **Trial countdown with the exact end date.** Free-trial warnings are table stakes. Apple says to cancel at least 24 hours before a trial ends; show "cancel by" dates, not just the end date. Sources: https://support.apple.com/en-us/118428 , https://help.doordash.com/en-us/consumers/article/how-do-i-cancel-my-dashpass-subscription
8. **Monthly and yearly totals with a toggle.** The headline numbers in every roundup are monthly cost and annualised cost. Show both and let the user flip. Source: https://www.rocketmoney.com/learn/personal-finance/best-subscription-management-apps
9. **Cancel helper that names the billing channel first.** Nearly every vendor page says: if you were billed by Apple, Google Play, Roku or a carrier, cancel there. Detect the channel from the receipt sender and lead with it. Sources: https://support.apple.com/en-us/118428 , https://help.netflix.com/en/node/407
10. **Direct link plus plain steps, free.** Rocket Money paywalls its cancellation concierge (Premium starts around $4 per month, per Time) and the FTC alleged a cancel flow of up to 15 screens. A free deep link and 3 to 4 steps is the differentiator. Sources: https://time.com/personal-finance/article/rocket-money-review , https://www.ftc.gov/system/files/ftc_gov/pdf/2323024-Complaint-RM.pdf

## 5 things to avoid
1. **Forcing a bank link.** Plaid linking can be slow, and a 2022 CFPB complaint alleged misrepresented data practices at Rocket Money. Never ask for credentials. Sources: https://time.com/personal-finance/article/rocket-money-review , https://epic.org/wp-content/uploads/2022/12/CFPB-Complaint-Final-Draft.pdf
2. **Paywalling or percentage-fee cancellation and negotiation.** Rocket Money's bill negotiation takes 30 to 60 percent of savings; BBB complaints cite unexplained fees. Sources: https://time.com/personal-finance/article/rocket-money-review , https://prod.bbb.org/us/md/silver-spring/profile/billing-services/rocket-money-inc-0241-236043013/complaints
3. **Dark-pattern flows in our own app.** Rocket Money settled with the FTC for about $27.5 million over savings claims and hard cancellation. Our cancel flow, and deleting data, must stay one or two taps. Sources: https://bankingdive.com/news/rocket-money-pay-27-million-unwanted-subscription-allegations-ftc/877204 , https://pirg.org/edfund/updates/rocket-money-settles-case-alleging-it-deceived-consumers-about-its-subscription-service/
4. **Auto-saving guesses (false positives).** No source quantified this, but the risk is obvious from the Gmail scan: newsletters, one-off receipts and shipping notices look like subscriptions. Always review before save, show the evidence email, and remember dismissed vendors.
5. **Free-tier caps and stale data.** Apps cap free tracking at about 3 subscriptions, and one fixed entries going stale when the app was not opened. No caps, and compute upcoming dates from `nextDate` and `cycle` on every load. Source: https://apps.apple.com/app/id6759149326

Legal context: the federal click-to-cancel rule was vacated in July 2025 and the FTC restarted rulemaking in March 2026, but ROSCA and state auto-renewal laws still apply. Source: https://www.jonesday.com/en/insights/2026/05/ftc-revives-clicktocancel-rule-new-risks-for-subscription-businesses . Do not give legal advice in the app.

## vendors.json
45 entries. **38 have a cancelUrl**, each taken from a URL that appeared in search results restricted to the vendor's own domain (or Apple, Google, Microsoft, Amazon as the official store or platform page). Each `source` is that same help page. Entries with `cancelUrl` "" (7): Disney+ (only regional help pages found), Grubhub+, NYT, WSJ, Verizon, AT&T, T-Mobile (no result found; generic steps). Limits of "verified": the URL was seen in search results and the page snippet matched cancelling; pages were not fetched, so step wording is from snippets and the vendor page is the authority. Duolingo steps are intentionally generic (snippet had no steps). Apple Music, Apple TV+ and iCloud+ share Apple's single cancel article. Re-check URLs occasionally; vendors move pages.

## Gmail search queries
Use via search_threads. Combine with `-category:promotions` only as a second pass, since many receipts land in Promotions or Updates. Operators per https://support.google.com/mail/answer/7190 (`subject:`, `newer_than:Nd/m/y`, `from:`, parentheses, OR, quotes).

Broad receipts and renewals:
- `subject:(receipt OR invoice OR renewal OR "subscription" OR "your payment") newer_than:400d`
- `subject:("renews" OR "will renew" OR "auto-renew" OR "automatic renewal" OR "billing") newer_than:400d`
- `("monthly plan" OR "annual plan" OR "yearly plan" OR "membership") (receipt OR charged OR payment) newer_than:400d`
Trials:
- `subject:("trial ends" OR "free trial" OR "trial is ending" OR "trial will end" OR "your trial") newer_than:120d`
- `("your free trial" OR "trial period" OR "first charge" OR "you will be charged") newer_than:120d`
Price changes:
- `subject:("price change" OR "price increase" OR "new price" OR "pricing update" OR "we're updating our prices") newer_than:400d`
- `("price will increase" OR "increasing the price" OR "rate change") newer_than:400d`
Cancellation and failed payments:
- `subject:(cancelled OR canceled OR "subscription ended" OR "membership ended" OR "we're sorry to see you go") newer_than:400d`
- `subject:("payment failed" OR "payment declined" OR "update your payment" OR "card expired") newer_than:200d`
Per-vendor pass (cheap and precise): `from:(netflix.com OR spotify.com OR hulu.com ...)` built from vendors.json `domains`, grouped about 8 domains per query with `newer_than:400d`.
Platform receipts: `from:(apple.com OR google.com OR paypal.com) (receipt OR "your subscription" OR invoice) newer_than:400d`.

Phrases that signal status (for Claude classification, with the email text passed as untrusted data):
- Trial: "free trial", "trial ends on", "you won't be charged until", "first billing date", "cancel before".
- Price increase: "price is changing", "new price", "starting [date] your plan will cost", "increase".
- Cancellation: "has been cancelled", "will not renew", "your membership ends on", "access until".
- Recurring evidence: "renews on", "next billing date", "your next payment", "billed monthly/annually", "receipt for your subscription".
- Not subscriptions (reject or down-rank): "order confirmation", "your package", "shipped", "one-time purchase", "gift card", "newsletter", "unsubscribe from marketing".
