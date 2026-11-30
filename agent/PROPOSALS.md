# Proposals

Every change the agent makes waits here for the owner's decision. Nothing is merged into the approved game or published to the live link until the owner says **approve P-###**. They can also say **reject P-###** or **change P-### …**.

Template for each entry (newest first):

```
## P-### · Short title · PENDING
- Date:
- Branch: (the branch holding the change)
- Builds on: (earlier pending proposal IDs, or "approved version")
- Preview: (link to the private preview artifact)
- What changed: (plain words, what the player will notice)
- Why: (research, playtest or owner request it comes from)
- Checks: `node tools/check.js` → N/N passed (paste the summary line). Anything not tested, said plainly.
- Lessons added: (IDs, or "none")
- Risks / open questions:
```

---

## P-005 · More story chains · PENDING
- Date: 2026-11-30
- Branch: `proposal/p-005-more-chains`
- Builds on: P-004 (pending). Approving P-005 also approves P-004, P-003 and P-002.
- Preview: https://claude.ai/artifact/7VALwGqX3aSqz2EStZCecZ (private; separate save from the live game)
- What changed:
  - **36 storylines instead of 18.** These are five-part stories that run a whole episode.
  - **12 world storylines, one per world, only in that world:** Last Job (neon), Culture Festival Duel (academy), First Hunt (wardens), Wind Map (sky), Guild Rank-Up (isekai), First Sortie (mecha), Last Stop (train), Final Course (kitchen), Night Infiltration (ninja), Live Concert (idol), Full Bloom (bloom), First Contact (space).
  - **6 new storylines for every world:** The Transfer Student, The Time Loop, The Secret Club, The Lost Signal, The Last Day, The Rumor.
  - **Better variety:**
    - storylines are shuffled per series and never repeat within a season;
    - each world's own storyline shows up early, around ep 2–10 in testing;
    - about 2 in 3 episodes are still storylines, as before.
  - **Season finales no longer cut a storyline off.** A finale episode never starts one, so every storyline gets its ending. This was an older bug that more storylines made more likely.
  - **Capital letters.** Sentences and speaker names always start with a capital, even when a name is "the Librarian" or "the Lighthouse Keeper". This applies in scenes, the backlog, intro lines and daily letters.
  - **Saves are safe.** A save in the middle of an episode keeps its current storyline to the end; the new mix starts from the next episode.
- Why: roadmap Next up ("More story chains: aim for 30+, including world-specific chains"). Research: kishōtenketsu and three-act structure, and genre staples per world (`agent/RESEARCH.md`).
- Team:
  - researcher: brief;
  - writer A: 12 world storylines, then a fix round;
  - writer B: 6 general storylines, then a fix round;
  - engineer: storyline picking, save continuity, finale fix, capitalisation, 3 new checks, plus a fix to a flaky test;
  - QA: a 4-persona playtest, then 2 re-tests.
- Lead fixes:
  - softened a Secret Club line (a note "pinned with a knife" became a note slipped under the door);
  - rewrote 3 slot lines QA found in round 2. Two were older lines: "'the Void Pirates knows.'" and "Follow the the Net Police agent". The third was a clunky line in The Rumor.
- Fix rounds: 2.
- Checks: `node tools/check.js` passes **50/50**, 3 runs in a row after the test fix. New checks:
  - L09: world storylines are well-formed;
  - R19a: picking is stable, no repeats in a season, the world storyline comes early, no storyline on a finale, old saves are kept, and every scene stays within 10 lines;
  - R19b: an old save mid-episode keeps its storyline;
  - R19c: no lowercase sentence starts or speaker labels across 9,000 scenes and letters.
- QA:
  - The first pass found these, all fixed and re-tested (PASS):
    - the season finale cut-off;
    - lowercase "the Lighthouse Keeper" at sentence starts and in speaker labels;
    - plural group names with singular verbs;
    - places that contradicted the scene;
    - a sentence fragment in The Time Loop;
    - a weak Secret Club ending;
    - a typed power read mid-sentence.
  - Round 2's three line fixes were re-tested across all 12 worlds (PASS).
  - Regressions passed: daily letter, bond moments, save codes, Claude-mode prompt names the same storyline.
- Lessons added:
  - L27 (slots that start a sentence or take a verb);
  - L28 (two features claiming the same episode);
  - L15 sharpened (fixed-point taps behind an animating card).
- Known small issues (not fixed, on the to-do list):
  - some older lines read oddly with long threat names, e.g. "{T}'s plan" becomes "the Sinking that's speeding up's plan";
  - on an old save, a "the ..." character name shows lowercase on the Menu's cast card;
  - one magical-girl line says "far across the field" even if the scene is indoors.
- Not tested: real Claude-written storylines (mocked only), real phones, every place and object combination.

## P-004 · Daily letter · PENDING
- Date: 2026-11-30
- Branch: `proposal/p-004-daily-letter`
- Builds on: P-003 (pending), which builds on P-002. Approving P-004 also approves P-003 and P-002.
- Preview: https://claude.ai/artifact/EqAguk8xEkKm1gWVYnfNH9 (private; separate save from the live game)
- What changed:
  - **A daily letter.** Once per day (your device's date), from scene 3 of a story, the friend you're closest to writes you a short letter. It can be your ally, rival or mentor: whoever has the highest bond, as long as that bond isn't negative.
  - **Where to find it.** A small envelope appears on the Menu button. "✉ A letter from NAME" sits at the top of the Menu and opens a paper letter card with a wax seal and a soft paper-and-chime sound.
  - **What it says.** Letters grow warmer as the friendship deepens (4 levels per role, each in its own voice), and may mention your latest episode by name. Same letter if you re-read it that day.
  - **Optional reply.** 3 one-tap replies, matched to how close you are, with no wrong answer. Your reply is noted in the story log.
  - **Keepsakes.** A small keepsake the first time each friendship level writes to you (up to 9), shown under Keepsakes in the Menu.
  - **No pressure.** No streaks, no counters, no "you missed" wording, and no pile of missed letters (only today's). No stats or bonds change. No Claude usage, even in Claude mode.
  - **Readable while you wait.** You can read and reply while Claude writes the next scene. On an end or title card the button is greyed out with "Open after this card".
- Why: roadmap Next up (Daily letter), master priority #8. Research: Neko Atsume (no timers, no punishment), Kind Words (keepsakes, no scores), Animal Crossing letters, and criticism of streak pressure (`agent/RESEARCH.md`).
- Team:
  - researcher: brief;
  - writer: letters, replies and keepsakes for 3 roles × 4 levels, then a tone rewrite;
  - engineer: logic, saves, input guards, 7 new checks;
  - artist: letter card, menu envelope, keepsake list, letter sound, Close and disabled-button fixes;
  - QA: a 4-persona playtest, then a re-test of every fix.
  - Fix rounds: 1.
- Lead fix: no letter from someone whose bond is below 0.
- Checks: `node tools/check.js` gives **47/47**, passing 3 runs in a row. New checks:
  - R18a: letter data shape, and a sweep of 1,000+ letters for no unfilled slots and literal `$` and slot text;
  - R18b: reading changes nothing; one reply only;
  - R18c: tampered saves;
  - R18d: one letter per day, no backlog, keepsakes once per level;
  - R18e: input is blocked behind the card;
  - R18f: the card clears the top bar at 320–375 px;
  - R18g: readable while a Claude scene loads; disabled with a reason on end cards.
- QA:
  - The first pass found 3 bugs and some tone issues, all fixed and re-tested (PASS):
    - the letter button did nothing while a scene loaded or on end cards;
    - `$&` in an episode title garbled the letter;
    - the Close button covered replies at 320 px;
    - casual sign-offs ("Always on your side") came from new acquaintances, and replies mentioned things the letter didn't (tea, a seat).
  - Regressions passed: bond moments, save codes, the season finale card, 2 episodes with a letter between them.
- Lessons added: L26 (a button that silently does nothing).
- Accepted on purpose:
  - the one-letter-a-day limit is per story, so a new story or a changed device clock gives another letter (there's nothing to farm);
  - a sender name such as "the Librarian" shows as written.
- Known small nits (not fixed):
  - in about 4 of 480 mentor tier-0 letters a tea image appears twice;
  - "taught" and "Whatever" can each appear twice in one letter.
- Not tested: real phones and Safari, landscape phones, how the letter sound actually sounds, a real midnight rollover with the card open (date changes were simulated), and a screen reader.

## P-003 · Season finales + endings shelf · PENDING
- Date: 2026-11-30
- Branch: `proposal/p-003-season-endings`
- Builds on: P-002 (pending), so approving P-003 also approves P-002 Save codes.
- Preview: https://claude.ai/artifact/CErkKhrys3QAvzFGUqSkjm (private; separate save from the live game)
- What changed:
  - **Seasons.** Every 6 episodes is a season. Episode 6, 12, … ends with a season finale and one of 6 endings, decided by the game (never the AI) from your stats and bonds:
    - Stronger Together (bond 14+ and ally Soulbound)
    - Rivals No More (rival Confidant+ and Power 12+)
    - The Torch (mentor Confidant+ and Resolve 12+)
    - Lone Star (Power 14+ and Bond 8 or less)
    - Still Waters (Resolve 14+)
    - A New Dawn (otherwise)
    No ending is a "bad" ending.
  - **Season complete card.** A gold-framed card shows the ending name, its tone, and plain-words reasons ("Bonds 14: you let people in"), with a new finale music cue.
  - **Endings shelf** (Menu → Endings). Found endings are kept across every story; locked ones show "???" with a hint. Counts "n of 6".
  - **New seasons** open with "SEASON 2 · EPISODE 7" and a new-season scene, with the same cast. A new "Season Finale" badge.
  - Both built-in mode (6 handwritten endings, 5 season openers) and Claude mode (the finale prompt carries the ending) are supported.
  - **Housekeeping:**
    - the yellow toast has its own spot and no longer covers the top bar;
    - end cards leave room for the top bar on small phones, with a sticky continue button;
    - P-002's lost checks are rebuilt (save-code round trip, double-click guards, phone top-bar sweep);
    - built scenes can no longer exceed the 10 lines the game shows.
- Why: master priority #1 (season finales + endings shelf). Research: VN endings, Undertale, NieR, and the criticism of Mass Effect 3's ending (`agent/RESEARCH.md`).
- Team: researcher, writer (6 endings, 5 openers), engineer (logic, shelf, 13 new checks), artist (season card, shelf, finale cue, toast and card layout), QA (4-persona playtest, plus a re-test of every fix). Fix rounds: 2.
- Checks: `node tools/check.js` gives **40/40** (checks now run over a local http server).
- QA:
  - The first pass found 6 issues, all fixed and re-tested (PASS):
    - the card header was hidden under the top bar on phones of 375 px and less;
    - the shelf sentence ran together;
    - the ending reasons were bare numbers;
    - a forged save could show a season card;
    - a finale could introduce a character who was already in the cast;
    - the save-code test was flaky (a test harness problem, not the game).
  - The regression pass played a full season (ep 1–7) with 0 errors; bond moments and save codes still work.
- Lessons added: L22 (double-click guards), L23 (phone top bar), L24 (scenes longer than the 10-line limit), L25 (tall cards under the top bar), and L15 sharpened (http, not file://).
- Not tested: real Claude calls (mocked only), how the finale music sounds, real phones, Safari (the sticky button's band always shows there), season 2's finale played through.
- Decision noted: the toast stays above the Menu on purpose, so "Look saved" is readable on phones; it ignores taps (a deliberate exception to L20).

## P-002 · Save codes + phone top-bar fix · PENDING
- Date: 2026-11-30
- Branch: `proposal/p-002-save-codes`
- Builds on: P-001 (approved)
- Preview: https://claude.ai/artifact/8ovPWUvoQXz2CPEK5qtDEQ (private; separate save from the live game)
- What changed:
  - **Save codes.** In Menu → Save code you can copy your whole story as a text code (starts with `YOA1.`). Paste it on another device or browser to carry on. "Have a save code?" on the setup screen loads one.
  - **Backups.** Loading a code keeps a backup of the story it replaced, with a "Bring back" option.
  - **Edited codes are flagged.** Hand-edited or damaged codes get an "Edited save" label. Broken codes get a clear message, not a crash.
  - **Codes are treated as untrusted.** Code contents are cleaned like any save (L06, L08).
  - **Phone top-bar fix.** On phones from 320 to 389 px wide the top bar now uses a fixed 3-row layout, so the location label no longer overlaps the series title (the 320 px issue QA found in P-001).
- Why: roadmap item 1 (hacker playtester), plus the known 320 px issue from P-001.
- Team: built by the scheduled dev-team run (all roles, 2 QA rounds).
- Checks: that run reported 34/34 on its own branch. After the rescue, `node tools/check.js` on this branch gives **27/27** (the 7 extra checks it wrote weren't recoverable).
- QA (from the run's report): double-click guards on Replace, Bring back and Erase all passed, so no story can be lost by repeated taps. The phone top bar was swept from 320 to 430 px with no overlap or sideways scroll.
- Rescue note: the run couldn't push to GitHub, so this branch's game file was restored from its published preview. Its extra checks and two lessons (L22 double-click guards, L23 phone top bar) were lost with its container; the Lead will re-add them.
- Known issue: the yellow toast pop-up (e.g. "Badge unlocked") briefly overlaps the top bar or location label for 3.5 s at most widths. It's older behaviour that the new layout makes more visible. Next fix: move the toast below the location label.
- Not tested: real phones, touch taps (mouse clicks only), a browser where saving fails.

## P-001 · Bond moments · APPROVED (2026-11-30, by the owner)
- Date: 2026-11-29
- Branch: `proposal/p-001-bond-moments`
- Builds on: approved version
- Preview: https://claude.ai/artifact/WyWhAAcSUZHKZJgJdxHeYe (private; separate save from the live game)
- What changed:
  - **Bond moments.** When your bond with your ally, rival or mentor first reaches 3 (Friend), 6 (Confidant) or 9 (Soulbound), the next scene is a personal interlude: their backstory, a fear, a promise, or for the rival a choice between joining forces and staying rivals. Interludes don't use up the episode's 5 scenes, so story chains stay intact.
  - **18 handwritten scenes** (3 roles × 3 tiers × 2 versions) for the built-in engine. In Claude mode, Claude gets a "bond moment" instruction with the theme.
  - **A "♥ Bond moment" banner, a warm glow and a new chime** when one starts.
  - **Unlocked backstory facts** on each character card, with tier labels (Acquaintance, Friend, Confidant, Soulbound).
  - **At least 2 normal scenes between bond moments**, so they don't cluster.
  - **Faster rival and mentor bonds:** Power choices now always raise the rival's bond, and Resolve choices the mentor's.
  - **Old saves upgrade cleanly** (each existing friendship gets one catch-up moment, not a flood).
- Why: top roadmap item. Research: Persona confidants, Fire Emblem supports, Hades keepsakes, Stardew heart events (`agent/RESEARCH.md`).
- Team: researcher (brief), writer (18 scenes plus a rewrite round), engineer (logic, saves, prompt, pacing, 6 new checks), artist (banner, glow, tier labels, sound, then a layout fix round), QA (4-persona playtest, about 150 scenes).
- Checks: `node tools/check.js` gives 27/27 passed. New checks: bond content and engine (L09, L10), tampered tiers (R09a), built-in and Claude-mode bond moments (R09c, R09d), banner overlap (R10), pacing (R11).
- QA results:
  - 6 issues found, all fixed: the banner overlapped the badge toast and the Menu; "+1" pops collided with it; it overlapped the top bar at 320 px; it lingered over the next scene; bond moments clustered; the mentor's top tier read as a farewell. A few awkward reveal lines were also rewritten.
  - The Lead fixed one last spacing glitch next to the tier label.
  - Not re-run by QA after the fixes; covered by R10 and R11 plus the Lead's phone screenshot.
- Lessons added: L20 (new pop-ups must not land on existing ones).
- Not tested: real Claude calls (mocked only), how the new chime sounds, real phones, landscape phones.
- Known issues (not from this change): at 320 px wide the location label overlaps the series title; in landscape the banner may sit close to the text box.

