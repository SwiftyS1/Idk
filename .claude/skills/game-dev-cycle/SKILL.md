---
name: game-dev-cycle
description: Run one full development cycle on the Your Own Arc game. Read the lessons, pick the next roadmap item (or the owner's request), research, build on a branch, run the quality gate, publish a private preview and write a proposal awaiting the owner's approval. Also handles "approve P-###", "reject P-###" and "change P-###". Use when asked to work on, improve or continue the game.
---

# Game dev cycle

Follow `.claude/agents/game-dev.md` exactly. It is the full procedure. In short:

1. **Load memory:** read `CLAUDE.md`; copy newer `agent/*.md` and `tools/check.js` from pending proposal branches into your branch; read all of `agent/LESSONS.md`, `agent/ROADMAP.md` and `agent/PROPOSALS.md`. Run `node tools/check.js` and confirm it's green.
2. **Decide what to do from the arguments:**
   - `approve P-###`: merge that proposal into the approved branch, re-check, republish the live link, and update the proposal and roadmap.
   - `reject P-###` or `change P-### …`: update the proposal. Apply changes on its branch and re-propose. Log a lesson if a mistake was involved.
   - Any other text: treat it as the owner's request for this cycle.
   - No arguments: take the top item in ROADMAP "Next up".
3. **Research, then build on this session's branch.** Apply every relevant lesson.
4. **Test:** `node tools/check.js` must pass. Add checks for new behaviour and look at a phone screenshot. Every failure becomes a lesson.
5. **Preview** as a separate private artifact. **Propose** in `agent/PROPOSALS.md`. **Push** your own branch only.
6. **Report** briefly to the owner with the preview link and "say approve P-### to make it live".

Nothing reaches the live game without the owner's explicit approval.
