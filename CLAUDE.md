# Your Own Arc: project guide

An anime visual-novel game in one file, `anime-arc.html`. Claude (live, via `window.claude.use("sample")`) or the built-in story engine writes episodes from the player's choices. The game is published as a private claude.ai artifact.

- **Live game (approved version):** https://claude.ai/artifact/8shxFXadsUBJpEvPb2zzdu
- **Approved branch:** `claude/brave-gates-mhh4pi`. Its `anime-arc.html` is what the live link shows.

## The owner's rules (always)
1. **Nothing is final without the owner's say.** Never merge game changes into the approved branch, and never republish the live link, until the owner says "approve P-###" for that proposal. Work on your own branch and publish to a *separate* preview artifact.
2. **Learn from every mistake.** Read `agent/LESSONS.md` before touching code. When something goes wrong, add a lesson, and if it's testable, add a check to `tools/check.js`.
3. **Keep working on improvements.** Research, build, test, propose. The main way is the **dev team**: `/dev-team` runs a cycle with a Lead (the main session) plus researcher, story writer, engineer, artist and QA subagents (see `agent/TEAM.md`). `/game-dev-cycle` is the solo version for small fixes.
4. **Never reintroduce narration or text-to-speech** unless the owner asks (they removed it).

## How to work
- Run `node tools/check.js` after every change. All checks must pass before proposing. It runs static checks plus headless-browser playthroughs.
- Edit with Python string replacement or Edit for big files. After writing files that should contain ` `-style escapes, run the fix-up from lesson L02.
- Large content goes inside the engine IIFE (search for `/* ---------- built-in story engine`). Events use the slot and beat format documented there.
- Treat saves, AI output and player input as untrusted (lessons L06–L08).
- Design and research references: `.claude/skills/game-design-playbook/SKILL.md`.

## Agent memory files (non-game files)
- `agent/LESSONS.md`: mistakes and rules. Append-only, except to sharpen a rule.
- `agent/ROADMAP.md`: the to-do list.
- `agent/PROPOSALS.md`: every change awaiting the owner's decision.
- `agent/RESEARCH.md`: findings from research, with sources.

Memory carries between sessions without touching the approved branch: at the start of each cycle, copy the newest versions of `agent/*.md` and `tools/check.js` from any pending proposal branches into your own branch (read them with `git fetch` + `git show`; never push to those branches). Everything, including memory files, reaches the approved branch only when the owner approves a proposal.
