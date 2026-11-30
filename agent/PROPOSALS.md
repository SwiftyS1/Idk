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

