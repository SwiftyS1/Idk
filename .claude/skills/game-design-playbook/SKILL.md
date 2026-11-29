---
name: game-design-playbook
description: Design, review or fix a game (browser, mobile, Roblox, visual novel, AI-written story games) for kids and teens using researched rules on core loops, fair monetization, UI/game feel, and the mistakes that kill new games. Use when building a new game, reviewing one before launch, planning monetization, improving retention or onboarding, or running fake-player playtests.
---

# Game Design Playbook

Research-backed rules for making a game people keep playing, distilled from four research passes (core loops, monetization, UI tricks, launch mistakes) plus a fake-player playtest method. Sources were read as search summaries of Roblox Creator Docs, GDC talks, FTC/COPPA material, VN dev blogs and postmortems (list at the end). Numbers marked *(tune)* are starting points, not sourced facts.

## How to use this skill

1. **Building a game:** walk sections 1–3 while designing; check section 4 before calling it done.
2. **Reviewing a game:** score it against the checklist at the bottom, then run the fake-player playtest (section 5).
3. **Monetizing:** read section 2 fully, including the red lines. Never ship anything in "Never do".

---

## 1. Core loop — what keeps players playing

- **Loop under a minute.** The core loop is the action repeated to make progress in one session (do → result → small reward). For a story game: read beat → choose → see consequence → small reward (bond up, clue, item). If this 30-second loop isn't fun, no meta layer saves it.
- **First choice within ~15 seconds** of pressing Play; fun within the first minute, never later than 5 min (Roblox docs). Don't make kids read before they play.
- **Nest loops.** Session loop (~2 min scene) inside a longer loop (~8 min chapter/episode) inside a long goal (endings, arcs, collections). Give short-, mid- and long-term goals at once.
- **Natural stopping points with a hook.** End each chunk on a cliffhanger (new character, raised stakes, new place) — GDC 2024 writers rank cliffhangers #1 for return rate, meaningful decisions #2. Hooks must be earned, not every scene.
- **Show what's locked.** Collections with visible empty slots (endings shelf, character cards, memory album) create pull. Make the first completion feel great.
- **Variable rewards = content, never gambling.** Rare scenes, surprise callbacks, secret characters. Never random paid rewards.
- **Remember choices and call them back.** Forgotten or contradicted choices break trust; this is the #1 risk in AI-written games. Keep persistent memory and feed it back every generation.
- **Light social hooks.** Share codes, "73% chose this", compare endings, co-op voting. For young kids: no open chat with strangers.
- **Gentle daily reasons to return.** New chapter tomorrow, a small daily scene, a letter from a character. Never punish a missed day.
- **Measure each loop step.** Log per-scene drop-off and per-choice pick rates; find the exact beat where players leave.

## 2. Monetization — fair, legal, kid-safe

**What sells (mostly anecdotal, verify with your own data):**
- Permanent unlocks (passes: VIP, cosmetic packs) vs repeatable consumables (products: hint tokens, boosts).
- Three price tiers, best value on the largest.
- Identity and self-expression: cosmetics, portraits, outfits, nameplates.
- Measure conversion (% of unique players who buy at least once) for ~2 weeks before testing prices.

**Fair rules for a mixed kid audience:**
- Sell expression, not power or progress. Core experience and main ending stay free.
- Show real money prices; no confusing currency math.
- Every purchase is deliberate: clear confirm screen, obvious cancel, no one-tap buys.
- Parent controls: spend caps, purchases off by default, "what you get" preview, parent-friendly summary.
- Cosmetics earnable by playing too. Paid unlocks are permanent.

**Story / visual-novel ideas:** cosmetic portrait sets, extra worlds, side-story chapter packs (clearly optional), supporter pack (art gallery, bonus scenes). One-time purchases, no subscriptions, never gate endings.

**Never do (legal and ethical red lines):**
1. **Dark patterns**: hidden or confusing buy buttons, one-click purchases, locking accounts after chargebacks. FTC v. Epic: $245M refund order (2023) for exactly this.
2. **Collecting kids' personal data without verifiable parental consent** (COPPA; Epic paid $275M separately, Cognosphere $20M in 2025; 2025 amendments add rules). Safest: collect no personal data, no ad SDKs.
3. **Paid loot boxes / gacha**: treated as gambling in Belgium, sometimes in the Netherlands. Sell known items at known prices.
4. **Fake urgency**: countdown timers, "limited time" pressure, FOMO events, guilt messages ("your character misses you").
5. **Pay-to-win, paywalled core content, pay-to-skip manufactured waits.**
6. **Streaks that punish, endless scroll with no stopping cue.**

Get real legal advice before launching paid features to kids.

## 3. UI tricks — what top games copy

- **Feedback on every input, in several channels.** Scale + sound + particles + shake ("Juice it or lose it", GDC 2012). Buttons: squash to ~92%, overshoot back over 100–150 ms *(tune)*.
- **Number popups**: ease-out scale, drift up, fade over 600–800 ms *(tune)*; bigger and differently colored for crits; jitter so stacks don't overlap. In story games: "+1 BOND", "Rin ♥+1" pops near the HUD when a choice lands.
- **Reward screens**: stagger reveals, count numbers up, save the rarest for last; tap skips straight to final values.
- **Onboarding (FTUE)**: teach only what's needed, reach the fun fast, unlock one UI element per lesson, let tutorial steps be retried, A/B test it.
- **Touch targets** at least ~10 mm (≈44 pt); frequent controls in the thumb zone; bigger hit areas near screen edges.
- **Safe areas**: backgrounds edge to edge, critical HUD inside safe areas (notches, rounded corners, home bar).
- **Accessibility**: scalable text, don't rely on color alone, remappable input, reduced-motion option.
- **Waiting must never be dead air.** Rotate tips/teasers every ~3 s, show progress, offer cancel and a fallback after ~12 s. Never block input on a network or AI call without a timeout.

**Visual novel conventions players expect:**
- Quick menu: **Skip, Auto, Log, Save/Load** (players complain when Auto is missing).
- Skip defaults to already-read text; Auto shows a lit "AUTO" indicator, has adjustable delay, and pauses on choices.
- Text speed setting with an instant option. Tap once finishes the line, tap again advances.
- Backlog/history is baseline; without it readers feel trapped.
- Nameplate at top-left of the text box in a per-character color.
- Choices disappear once picked; never let a choice fire twice.

## 4. Mistakes that kill new games (ranked)

1. **Slow first minute / bad onboarding.** Symptom: low D1, short sessions. Fix: drop players into play in seconds; fix before promoting.
2. **No retention targets.** Rough mobile benchmarks: median ~25% D1 / 8% D7 / 4% D30; good ~35–40% D1 / 18–22% D7 / 8–10% D30. Track D1/D7 from day one; don't scale marketing until D1 hits your genre benchmark.
3. **Scope creep.** Define an MVP, keep a "later" list, build the core loop small first.
4. **No real playtesting.** Put it in front of strangers and watch silently; friends are biased. Run the fake-player pass in section 5 first.
5. **No marketing / bad thumbnail or store page.** Start the page early; thumbnail and icon are part of the product; one-sentence pitch and clear hook.
6. **No clear goal or audience.** Write the pitch and target player first; define success metrics before building.
7. **Launching buggy.** Soft launch or closed beta, error logging, small polished slice over big buggy one.
8. **AI-game pitfalls:**
   - *Latency*: never block input on an LLM call; use fast models, prefetch, pre-generate, show something while waiting, add timeouts.
   - *Cost*: calls scale with players; add per-user caps, caching, cheap-model fallback.
   - *Consistency*: output drifts and contradicts; keep memory, use constraints/templates for tone, validate every field.
   - *Safety*: treat model output as untrusted user content; escape it, never put it into innerHTML or attributes unchecked; filter for age-appropriateness.
   - *Offline*: always have a handwritten fallback path.

## 5. Fake-player playtest (run before any real player sees it)

Send four subagents to play the build with a headless browser (mock any AI/network calls so both live and fallback paths are exercised). Each reports only reproduced bugs with repro steps and the culprit line, plus its top 3 feature ideas from that persona's point of view with an implementation sketch; the main agent fixes them all, builds the strongest features, then re-runs. On later rounds, also send the four research lenses (core loops, monetization, UI, mistakes) to read the game and this playbook and pitch features for that specific game. Mock tip: test taps by clicking the actual text element, since buttons inside a tap area silently swallow taps.

| Persona | Tries to | Catches |
|---|---|---|
| **Speedrunner** | Skip everything: spam keys/taps, click choices during typing or loading, double-submit | Double-fired actions, duplicate requests, stats counted twice, skipped or stuck scenes |
| **Hacker** | Get free stuff: edit saves, inflate stats/currency, inject HTML/script via names, inputs, saves and AI output | XSS, save tampering, exploits, crashes on malformed data |
| **Little kid** | Mash every button in random order, open/close menus mid-action, silly input, resize phone↔desktop | JS errors, stuck overlays, unclickable UI, overflow, clipping |
| **Bored player** | Quit the second nothing happens; time every wait | Dead air, slow first hook, missing feedback, waits with no escape |

## Pre-launch checklist

- [ ] First choice or action within ~15 s of Play
- [ ] Every input gets visible (and ideally audible) feedback
- [ ] No wait over ~3 s without changing content; every network/AI call has a timeout, cancel and fallback
- [ ] Short, mid and long goals all visible; something locked to chase
- [ ] Episodes/sessions end on an earned hook at a natural stopping point
- [ ] Choices remembered and called back
- [ ] VN games: Skip, Auto, Log, text speed
- [ ] Touch targets ≥ ~10 mm, works at phone width, respects safe areas and reduced motion
- [ ] All untrusted text (player input, saves, AI output) escaped; saves validated on load
- [ ] Monetization: cosmetic-only, real prices, deliberate confirm, parent controls, nothing from "Never do"
- [ ] No personal data collected from kids
- [ ] Fake-player playtest passed; D1/D7 tracking in place

## Sources (read as search summaries)

- Roblox Creator Docs: core loops, onboarding, retention, monetization — create.roblox.com/docs
- Jonasson & Purho, "Juice It or Lose It", GDC Europe 2012 — gdcvault.com/play/1016789
- Narrative News, GDC 2024 takeaways for game writers; Emily Short on Choices (Episode)
- Deconstructor of Fun, "Mid-Core Success Part 1: Core Loops"; GameAnalytics meta-mechanics and retention posts
- FTC Epic Games refunds (2024); NPR on the $520M Epic settlement; Federal Register COPPA Rule (Apr 2025); CMS on loot box regulation
- NN/g touch target size; arXiv 2110.08753 mobile game UI patterns; Apple safe areas
- VN UI: "Anatomy of Visual Novels" (skip button, UI design), itch.io "Polishing your release" and "Visual novel UI and accessibility"
- Retention benchmarks: AppAgent, Mistplay, Amplitude caveats
- Postmortems: Game Developer (Starlicker, Find Yo Nuts), Game Wisdom "50 ways to ruin your indie game"
- LLM games: arXiv LLM-NPC mapping study, LLMs and Games survey (2402.18659)
