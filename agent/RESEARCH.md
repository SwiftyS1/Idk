# Research notes

Findings the agent gathers before building. Each entry: date, question, what was found, sources, and what it means for the game.
The large earlier research on core loops, fair monetization, UI tricks and mistakes that kill games is summarised in `.claude/skills/game-design-playbook/SKILL.md`. Don't repeat it here; add new findings only.

---

## 2026-11-29: Bond moments (P-001): relationship-gated character scenes

**Question.** How do Persona, Fire Emblem, Hades, Stardew Valley, otome games and Choices-style apps gate, escalate, signal and reward character scenes at relationship tiers? How should this game do it for ally (A), rival (R) and mentor (M)?

**Method caveat.** I could only read web-search summaries (fan guides, wikis, one critical essay, forum posts), not full pages, and found no developer talks or postmortems. Findings are marked fan-guide or interpretation accordingly. Nothing about Choices-style apps was found; treat that part as an open gap.

**Findings**
1. Persona: ranks are capped at 10 (P4G allowed 11 for party members). Ranking up needs repeated hangouts, and a single meeting may not do it. Some Persona 5 confidants are gated by other stats. Higher ranks give gameplay perks (more XP for matching Personas, a special Persona at max). Romance is reserved for the last ranks. Persona 5 removed the older penalty where a link could break from neglect. Source: [MegaTen wiki](https://megatenwiki.com/wiki/Confidant), [Digital Trends](https://www.digitaltrends.com/gaming/persona-5-romance-confidants-guide-tips/), [SegmentNext](https://segmentnext.com/persona-5/mechanics/confidants). Rank-by-rank scene content was NOT in the summaries.
2. Persona 5 Royal rival-ish link (Akechi): the original auto-ranked it with the story; Royal made it a chosen hangout, with a deadline, a rank-8 choice ("I accept" or lose his ultimate Persona), and more backstory plus "discussions about the nature of justice". Fan-voted favourite confidant. Source: [Inverse](https://www.inverse.com/gaming/persona-5-royal-akechi-confidant-guide), [RPG Site](https://www.rpgsite.net/feature/9601-persona-5-royal-goro-akechi-justice-confidant-choices-unlock-guide), [GameSkinny](https://www.gameskinny.com/tips/persona-5-royal-confidant-guide-akechi/). Note the rival gets a values debate and a decision, not just gifts.
3. Fire Emblem: supports come in three levels C, B, A, with an optional S (romance) or A+ in some games. Fates caps non-romantic pairs at A. Engage reserves S for one pairing with the protagonist, so the final tier is scarce by design. Rank gating is by time spent paired up. Source: [Fire Emblem Wiki](https://fireemblemwiki.org/wiki/support), [Siliconera](https://www.siliconera.com/getting-invested-fire-emblem-fates-supports-relationships/), [GamerGuides](https://www.gamerguides.com/fire-emblem-awakening/intro-and-gameplay/gameplay/support-relationships). Rival-specific support design was not found.
4. Hades: a scarce gift (Nectar) found mid-run is the only way to advance a relationship. The first gift unlocks a Keepsake, a passive item that mechanically reflects the giver (for example Achilles' death-defying save). Hades 2 limits gifts to one per character per hub visit so it cannot be sped through. One critical essay argues the keepsake makes "the relationship and the reward the same thing" (interpretation, not an official Supergiant statement). Source: [Mechanics of Magic essay](https://mechanicsofmagic.com/2026/05/11/critical-play-hades-2/), [Prima Games](https://primagames.com/tips/hades-keepsake-list), [Destructoid](https://destructoid.com/?p=518452).
5. Stardew Valley: 10 hearts per villager, raised mainly by talking daily and giving gifts. Heart events are cutscenes that fire at heart thresholds, and each one has a world condition (a place and a time of day, for example entering a location while the character is there). Romance candidates stop at 8 hearts until a bouquet is given, a deliberate "commitment" gate. Friendship decays if neglected. Some events need two characters at once. Source: [Stardew Valley Wiki](https://stardewvalleywiki.com/Friendship), [GameRant](https://gamerant.com/stardew-valley-friendship-point-system-guide/), [CBR](https://www.cbr.com/stardew-valley-shane-heart-event/). Exact per-tier content was not in the summaries.
6. Otome / visual novels: affection gates routes and endings. Forum and review posts (anecdotal) complain about rushed romance pacing and underwhelming "big reveals" that rehash earlier plot. A Choice of Games forum post argues relationship level should change with what the player does, not with accumulated points. Source: [itch.io dev post](https://itch.io/post/387005), [Blerdy Otome review](https://blerdyotome.com/2025/09/15/illusion-of-itehari-otome-review), [Choice of Games forum](https://forum.choiceofgames.com/t/romantic-options-plotlines-and-dialogue-choices/108439).

**Patterns that hold across the sources (my synthesis, not a quote)**
- Tiers: 3 meaningful tiers is the common core (FE C/B/A; Persona and Stardew have 10 steps but scenes cluster at a few). Our 3/6/9 fits.
- Each tier unlocks something different in kind (a scene, then a perk or choice), not just a bigger number.
- Pacing is gated by player action plus time (Persona needs repeat visits, Hades caps gifts per visit), so it cannot be rushed; but Persona 5 removed punishment for neglect.
- Final tier is scarce or a real decision (Engage S rank, Royal rank-8 choice, Stardew bouquet).
- The reward is tied to the character (Hades keepsake), not a generic currency.
- Earned versus grindy: scenes fire on context (Stardew place and time), reveals add new information instead of repeating (otome complaint), and there is a visible link between what the player chose and the scene.

**What it means for this game (details in the Lead's brief)**
- Fits the data: bond is per cast member, clamped -5..10; engine currently gives A +1 on a bond choice, and R or M +1 only 50% of the time on power or resolve choices, so R and M reach tier 3, 6 and 9 far slower than A (roughly 2x and slower). Rival and mentor bond gain must be raised or tied to scenes featuring them, or their tiers will almost never fire.
- Build as an interlude that does not advance sceneInEp, so five-part chains (about two of three episodes) are not broken. This is an engineer decision to verify against `project()` and `commitScene()` (lesson L05: commit only after the scene arrives).
- Store a per-character `tierSeen` in the save and sanitise it (L06, L07).
- Claude mode: the engine decides the trigger and passes a directive plus the tier theme into the prompt; do not let Claude decide when a tier is crossed.

