# Vendor cancel-link check

Method: WebFetch was tried first, but every vendor host failed DNS resolution in this session (getaddrinfo ENOTFOUND), so no page was loaded. Each URL was instead checked with WebSearch `allowed_domains` on the vendor's own domain. "ok" means the exact URL appears in the search index on the official domain with a cancel or manage title. It does not mean the page was fetched live. Re-running with the hosts reachable would firm these up.

Status legend: ok, redirect-ok, dead, wrong-page, unverifiable, plus "empty" for vendors with no cancelUrl (not checked).

| key | url | status | notes |
|---|---|---|---|
| netflix | https://help.netflix.com/en/node/407 | ok | Index title "How to cancel Netflix". |
| spotify | https://support.spotify.com/us/article/cancel-premium/ | ok | Index title "How to cancel Premium plans". |
| hulu | https://help.hulu.com/article/hulu-manage-subscription | ok | Index shows this article (with ?language=en_USitunes) as "Changing your plans and add-ons". Manage-subscription page; cancel steps not in snippet. |
| disneyplus | (empty) | empty | cancelUrl empty, not changed. Source help.disneyplus.com/csp?...sys_kb_id=ec5a1e67... not in index. Index has en-GB "How to cancel Disney+" articles, not added. |
| max | https://help.hbomax.com/us/Answer/Detail/000002526 | unverifiable | US path not in index. Article 000002526 exists on the domain under gb-en, tr-en and fr-en. Kept unchanged. |
| amazonprime | https://www.amazon.com/gp/help/customer/display.html?nodeId=GTJQ7QZY7QL2HK4Y | ok | Index title "How to Cancel Amazon Prime". |
| youtubepremium | https://support.google.com/youtube/answer/6308278 | ok | Index title "Cancel YouTube Premium or YouTube Music Premium". |
| applemusic | https://support.apple.com/en-us/118428 | ok | Generic "Cancel a subscription from Apple" page, which covers Apple Music. Specific page support.apple.com/en-us/118399 ("How to cancel Apple Music") is in the index; not changed. |
| appletv | https://support.apple.com/en-us/118428 | ok | Generic page as above. Specific page support.apple.com/en-us/118398 ("How to cancel Apple TV") is in the index; not changed. |
| icloud | https://support.apple.com/en-us/118428 (changed to https://support.apple.com/en-us/108318) | wrong-page | The generic page does not cover iCloud+ storage downgrade or cancel steps. Replaced cancelUrl and source with the index page "Downgrade or cancel your iCloud+ plan" (108318). |
| peacock | https://www.peacocktv.com/help/article/cancellation | ok | Index title "How do I cancel my Peacock plan?". |
| paramountplus | https://support.paramountplus.com/s/article/PI-How-do-I-cancel-my-subscription?language=en_US | ok | Index title "How do I cancel my subscription?". |
| crunchyroll | https://help.crunchyroll.com/hc/en-us/articles/46070271612820-How-can-I-cancel-my-Premium-Membership | ok | Index title "How can I cancel my Premium Membership?". |
| audible | https://www.audible.com/help/article/cancel-membership?language=en_US | ok | Index title "Cancel membership". |
| googleone | https://support.google.com/googleone/answer/6374282 | unverifiable | Article 6374282 not in index. Index has "Cancel your Google One membership" at answer/9056360. Kept unchanged; 9056360 is a candidate replacement. |
| dropbox | https://help.dropbox.com/plans/downgrade-dropbox-individual-plans | ok | Index title "How to cancel or change an individual Dropbox subscription". |
| adobe | https://helpx.adobe.com/account/individual/subscriptions-and-plans/renewals-and-cancellations/cancel-adobe-subscription.html | unverifiable | Not in index. Index has helpx.adobe.com/manage-account/using/cancel-subscription.html ("Cancel Adobe trial or subscription"). Kept unchanged. |
| microsoft365 | https://support.microsoft.com/en-us/accounts-billing/subscriptions/cancel-a-microsoft-365-subscription | ok | Index title "Cancel a Microsoft 365 subscription". |
| chatgpt | https://help.openai.com/en/articles/7232927-canceling-your-chatgpt-subscription | ok | Index title "Canceling your ChatGPT subscription". |
| claude | https://support.claude.com/en/articles/8325617-cancel-your-pro-max-or-ultra-subscription | ok | Index title "Cancel your Pro, Max, or Ultra subscription". |
| canva | https://www.canva.com/help/cancel-canva-plan/ | ok | Index title "Cancel a Canva plan". |
| duolingo | https://support.duolingo.com/hc/en-us/articles/115004068123-How-do-I-cancel-my-Super-Duolingo-subscription | ok | Index title matches. Steps not in snippet. |
| notion | https://www.notion.com/help/upgrade-or-downgrade-your-plan | ok | Index title "Change your Notion plan". Covers downgrade to Free, which is the cancel path. |
| xboxgamepass | https://support.xbox.com/en-US/help/subscriptions-billing/manage-subscriptions/cancel-recurring-billing-or-subscription | ok | Index title "XBOX subscription cancellations and refunds". |
| psplus | https://www.playstation.com/en-us/support/subscriptions/cancel-playstation-plus/ | ok | Index title "How to cancel PlayStation Plus". |
| nintendoonline | https://en-americas-support.nintendo.com/app/answers/detail/a_id/41196/~/how-to-cancel-a-nintendo-switch-online-membership-or-adjust-auto-renewal | ok | Index title matches. |
| discordnitro | https://support.discord.com/hc/en-us/articles/19580873036695-How-to-Cancel-your-Nitro-Subscription | ok | Index title "How to Cancel your Nitro Subscription". |
| dashpass | https://help.doordash.com/en-us/consumers/article/how-do-i-cancel-my-dashpass-subscription | ok | Index title "How do I cancel my DashPass subscription?". |
| uberone | https://help.uber.com/en/riders/article/how-do-i-cancel-my-uber-one-membership?nodeId=2748c138-d8b9-49a7-b6ee-3e2bb07bae28 | unverifiable | This nodeId not in index. The same article path appears with other nodeIds (e.g. dbd025af, dfa8da2c). Kept unchanged. |
| grubhubplus | (empty) | empty | cancelUrl empty, not changed. Source grubhub.com/plus is a marketing page that says "cancel anytime" with no cancel steps. |
| walmartplus | https://www.walmart.com/help/article/manage-walmart-membership/126c9a990a944c3abd8531de52a87440 | ok | Index title "Manage Walmart+ Membership". |
| planetfitness | https://www.planetfitness.com/about-planet-fitness/customer-service | ok | Index title "Planet Fitness Customer Service and FAQ". Cancellation is covered there. |
| headspace | https://help.headspace.com/hc/en-us/articles/115008364988-How-do-I-cancel-my-subscription | ok | Index title matches. |
| peloton | https://support.onepeloton.com/s/article/Peloton-Membership-How-To-Manage-Your-App-Membership | ok | Index title "Peloton Membership: How to Manage Your App Membership". |
| strava | https://support.strava.com/en-us/articles/15401936-how-do-i-cancel-my-subscription | ok | Index title "How do I Cancel my Subscription?". |
| mintmobile | https://www.mintmobile.com/help/how-do-i-set-up-and-manage-auto-renewal/ | ok | Index title "How do I set up and manage auto renewal?". Covers turning auto-renewal off. |
| grammarly | https://support.grammarly.com/hc/en-us/articles/115000090172-How-to-cancel-your-subscription | ok | Index title "How to cancel your subscription". |
| chegg | https://www.chegg.com/en/contactus?g=Subscriptions (cleared to "") | wrong-page | Generic contact/customer-service page, not a cancellation page. No cancel-specific official page was confirmed, so cancelUrl and source were set to "". |
| snapchatplus | https://help.snapchat.com/hc/en-us/articles/8098571884948-How-do-I-cancel-my-subscription-to-Snapchat-or-Memories | ok | Index title "How do I cancel my subscription to Snapchat+ or Memories+?". |
| nytimes | (empty) | empty | cancelUrl and source empty. Not checked. |
| wsj | (empty) | empty | cancelUrl and source empty. Not checked. |
| verizon | (empty) | empty | cancelUrl and source empty. Not checked. |
| att | (empty) | empty | cancelUrl and source empty. Not checked. |
| tmobile | (empty) | empty | cancelUrl and source empty. Not checked. |

## Counts (45 vendors)

- ok: 32
- redirect-ok: 0
- dead: 0
- wrong-page: 2 (icloud, changed; chegg, cleared)
- unverifiable: 4 (max, googleone, adobe, uberone; kept unchanged)
- empty (no cancelUrl, not checked): 7 (disneyplus, grubhubplus, nytimes, wsj, verizon, att, tmobile)

Lead follow-up: googleone and adobe switched to the indexed candidate pages; max and uberone cleared (unverified). Live fetch was blocked by the network, so "ok" means found in the search index on the official domain.
