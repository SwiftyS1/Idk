# Roadmap

The agent's to-do list. Pick from the top of **Next up** unless the owner asked for something specific. When an item ships as a proposal, move it to **Proposed** with its proposal ID. Add new ideas from research or playtests to **Ideas**, with where they came from.

## Next up
(Empty: work down the master priority list next.)

## After that: the master priority list
The owner asked for everything in the idea bank to be built, carefully and with no mistakes. When "Next up" is empty, work down **Master priority (top 40)** in `agent/IDEAS.md` in order, then Tier A, then Tier B, then Tier C, then Tier D. One idea (or a tight group of small related ones) per proposal. Mark each one done in IDEAS.md when it's approved.

## Ideas
- Pet companion that reacts to stat gains (kid playtester).
- Chapter select from episode snapshots (speedrunner).
- Secret codes that unlock cosmetic or flavour content only (hacker).
- Unlockable outfits and accessories earned through badges (monetization research, earned rather than bought).
- Per-world background art details on the canvas (UI research).
- Accessibility: larger text option, high-contrast mode.

## Proposed
- P-011 Promises (master priority #7), pending.
- P-012 Rewind last choice (master priority #9), pending; builds on P-011.
- P-013 Story intensity, Gentle / Standard (master priority #10), pending; builds on P-012.
- P-014 Duo attacks (master priority #11), pending; builds on P-013.
- P-015 Save slots (master priority #12), pending; builds on P-014.
- P-016 Catch me up (master priority #13), pending; builds on P-015.

## Small fixes found along the way
- Check the bond banner position on landscape phones (artist).
- Letter wording nits: a repeated tea image in a few mentor tier-0 letters, and word echoes ("taught", "Whatever") (writer).

- Older slot lines with long threat names ({T}'s plan, {T}'s song) read oddly; rewrite (writer).
- Menu cast card shows a lowercase 'the ...' name on old saves; capitalise for display (engineer).
- Full Bloom part 5 says 'far across the field' even when the scene is indoors (writer).

- Emotion sticker words: sarcastic "thanks" and praise lines with "scared"/"panicked" still get a sticker (writer).
- Tone lines: tag react beats win/lose/neutral so joking lines can soften after injuries; feed mood into the Claude DELIVERY line (writer/engineer).
- Promises: quote the vow (or a reaction) in the next built-in scene; let the 'You promised' note jump the toast queue (writer/engineer).
- Rewind: in built-in mode a re-pick changes only the first beats; consider a visible cue or varying the next scene by pick (engineer/writer).
- Pre-existing: at 320x568 and landscape the Narrator nameplate overlaps the location label (artist).
- Intensity: Gentle-only variants for the romantic/sad/calm moods (each has under 20 cards); reword the 'bleed on the other shoe' choice so 'Truce, sort of' can return in Gentle; check a Gentle battle still feels exciting (writer/QA).
- Hero names cut at the 24-char cap keep a trailing space, so clash outcome and other engine lines can read 'Skies !'. Trim at display everywhere, or fix clean() with a seed-compat plan (engineer; found in P-014 QA).
- Duo (P-014 QA polish): on a last-round duo the call-out fades out ~200ms after the result stamp appears; hide #duoCall at finish() (engineer). A few mentor after-lines read as praise after a B/C grade (writer).
- Save slots (P-015 QA polish): a mouse click on blank picker space focuses BODY (Tab recovers); closePanel can focus a hidden #dlg behind an end card (old code, rare); add SLOT_LINES.delBackup or fold the backup into delBody (engineer/writer).
- Catch me up (P-016 QA polish): on 320x568 and landscape the long recap still scrolls (with a cue) and clamps the summary/threads; with long Claude text the long tier can show fewer lines than medium; true independent columns would need wrapper divs (engineer+artist).
- Clash outcome lines feel generic in the kitchen and idol worlds; add world-flavoured variants (writer).

## Done (approved by the owner)
- P-010 Dialogue tones and P-009 Emotion stickers (approved together, 2026-12-02).
- P-008 Opening and ending credits and P-007 Battle clash (approved together, 2026-12-01).
- P-006 Lasting choices, P-005 More story chains, P-004 Daily letter, P-003 Season finales + endings shelf, P-002 Save codes + phone top-bar fix (approved together via "approve P-006", 2026-11-30).
- P-001 Bond moments: backstory interludes at bond 3/6/9 for the ally, rival and mentor (approved 2026-11-30).
- Story engine, 12 worlds, story chains, anime line-art characters and character customization, music and sound effects (all built in the original session).
