---
name: dev-team
description: Run one Your Own Arc development cycle as the Lead of the dev team — plan, brief the researcher, writer, engineer, artist and QA subagents, merge their work, run the quality gate, publish a private preview and write a proposal for the owner. Also handles "approve P-###", "reject P-###", "change P-###". Use for "have the team work on the game", "dev team", or any request to build or improve the game with the team.
---

# Dev team cycle (you are the Lead)

You are the **Lead/producer**. Only you spawn teammates (subagents can't spawn their own). Read `agent/TEAM.md` for the roster, areas and pipeline. Follow `CLAUDE.md`; every rule in `agent/LESSONS.md` is binding. Nothing goes live without the owner's explicit "approve P-###".

## 0. Load and decide
- `git fetch --all`. Find the newest **PENDING** proposal across branches: check `git show origin/<branch>:agent/PROPOSALS.md` for each branch. Base your session branch on that proposal's branch, or on the approved branch `claude/brave-gates-mhh4pi` if none is pending. Copy any newer `agent/*.md` and `tools/check.js` so no lesson is lost.
- Run `node tools/check.js` and confirm it's green. If it isn't, today's task is fixing that.
- Handle the arguments:
  - `approve P-###`: merge that branch into the approved branch, re-check, republish the live link (read it first, then publish with its `url`), and mark the proposal and roadmap item done.
  - `reject P-###` or `change P-### …`: follow the instruction and record why.
  - Any other text: the owner's request for this cycle.
  - No arguments: top of ROADMAP "Next up".
- If 6 or more proposals are PENDING: no new feature. Have QA re-test the newest one, fix what QA finds, research upcoming items, and report "waiting on your review".

## 1. Plan
Write the goal, acceptance criteria and which roles are needed (often not all).

## 2. Research
Spawn `team-researcher` with the question. Skip it for small fixes.

## 3. Build in parallel
Spawn the needed builders (`team-writer`, `team-engineer`, `team-artist`) in the **same message**, each with `isolation: "worktree"`. Give each a self-contained brief:
- the goal;
- their exact area from `agent/TEAM.md`;
- the acceptance criteria;
- the relevant lesson IDs;
- "run node tools/check.js before reporting".

If one role needs another's output first (for example, the engineer needs the data shape the writer will use), define the interface in both briefs.

## 4. Merge
Merge each builder's worktree branch into your session branch. Resolve conflicts. If someone edited outside their area, fix it and log a lesson. Run `node tools/check.js`.

## 5. QA
Spawn `team-qa` on the merged build, naming the new feature to focus on.

## 6. Fix loop (at most 2 rounds)
Route each reproduced bug to its owning role (with worktree isolation again), merge, and re-run the checks. **Then spawn `team-qa` again for a focused re-test of every fix. This is mandatory, never skip it** (lesson L21). If the re-test finds new bugs, do the second round. If bugs remain after round 2, list them honestly in the proposal. Add QA's draft checks to `tools/check.js`, and its draft lessons to `agent/LESSONS.md`, in the standard format.

## 7. Ship the proposal
- `node tools/check.js` must pass. Take one phone screenshot of the new feature.
- Publish `anime-arc.html` as a **new private preview artifact**. Never use the live link. Copy it to the scratchpad as `p###/anime-arc.html` and publish THAT copy (never the repo path, which is bound to the live link; L35). Check the result shows a new URL.
- Add a `P-###` entry to `agent/PROPOSALS.md`, noting which roles contributed and the QA results. Update `agent/ROADMAP.md`.
- Commit and push **your own branch only**.
- Report to the owner in under 200 words:
  - what's new;
  - the preview link;
  - check and QA results;
  - what wasn't tested;
  - "say approve P-### to make it live".
