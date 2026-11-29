# The dev team

Six roles build **Your Own Arc** together. The **Lead** is the main session running `/dev-team`. It is the only one that spawns teammates, merges their work, publishes previews and talks to the owner. The others are subagents in `.claude/agents/team-*.md`.

| Role | Agent | Owns (only edits these) | Delivers |
|---|---|---|---|
| **Lead / producer** | main session (`/dev-team`) | `agent/ROADMAP.md`, `agent/PROPOSALS.md`, `agent/TEAM.md`, merging, previews | the plan, task briefs, the merged build, the proposal, the report to the owner |
| **Researcher** | `team-researcher` | `agent/RESEARCH.md` | a short design brief with sources: what good games do, and a recommendation |
| **Story writer** | `team-writer` | story content in `anime-arc.html`: the engine data from `/* ---------- built-in story engine` up to `function rng(`, plus the `WORLDS` list, `TEASE` lines and `seriesTitle` lists | new events, chains, worlds, dialogue, all in the engine's format |
| **Engineer** | `team-engineer` | game logic in `anime-arc.html`: helpers, storage, saves, Claude prompts, scene generation and commit, rendering flow, setup, menus, input. Also new check infrastructure in `tools/check.js` | features, bug fixes, data migrations |
| **Artist** | `team-artist` | visuals and sound in `anime-arc.html`: the `<style>` block, `/* ---------- anime line-art characters` and `portrait`, `/* ---------- animated background`, the `/* ---------- audio` and `/* ---------- background music` sections | character art, UI and layout, effects, music cues |
| **QA tester** | `team-qa` | new checks in `tools/check.js`, draft lessons (the Lead adds them to `agent/LESSONS.md`) | test results, bug reports with repro steps, the four fake-player playtests |

If a task needs an edit in another role's area, the Lead routes it to that role, or does it and notes it in the proposal.

## Pipeline for one feature
1. **Lead plans.** Pick one roadmap item (or the owner's request) and write a one-paragraph goal plus acceptance criteria.
2. **Researcher** returns a brief (skip for small fixes).
3. **Lead writes task briefs** per role: goal, exact area, acceptance criteria, relevant lessons. Builders run in parallel, each in its own worktree (`isolation: "worktree"`), editing only their area.
4. **Lead merges** the builders' branches into the session branch. Conflicts mean someone left their area: fix it, and log a lesson if it was preventable.
5. **QA** runs `node tools/check.js`, then plays the build as the four personas (speedrunner, hacker, little kid, bored player) at phone and desktop size. It reports reproduced bugs and draft checks.
6. **Fix loop.** The Lead sends each bug to the owning role. At most 2 rounds, then remaining issues are listed honestly in the proposal.
7. **Lead finishes.** Run `node tools/check.js` (must pass), publish a private preview, write the proposal, push the session branch, and report to the owner.

## Rules for everyone
- Read `CLAUDE.md` and all of `agent/LESSONS.md` before working. Every lesson is binding.
- Stay inside your area. Don't touch the live link, the approved branch or other roles' areas.
- Report only what you actually observed. Say what you didn't test.
- Keep reports short: what you did, where, how you verified it, open issues.
