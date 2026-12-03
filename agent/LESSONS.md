# Lessons

Every mistake made while building this game, why it happened, and the rule that stops it happening again.
**Read this whole file before changing anything.** When you make a new mistake (a failed check, a bug the owner reports, a broken preview), add an entry here in the same cycle, and if it can be tested automatically, add a check to `tools/check.js` with the same ID.

Format: **ID. Title** · what happened · root cause · rule · how it's checked.

---

**L01. Script syntax errors shipped**
- What: a template string had an unbalanced `)` and the whole game failed to load.
- Root cause: large edits without a parse check.
- Rule: run `node tools/check.js` after every edit. Never publish with a failing check.
- Check: L01 (script parses).

**L02. Escape codes turned into invisible characters**
- What: ` ` written in a regex became a real line-separator character, breaking the script. It happened twice, including while writing `tools/check.js`.
- Root cause: the file-writing tool converts `\uXXXX` escapes inside written text into the actual characters.
- Sharpened after P-015: it happened a third time, in a NEW check written to the scratchpad (a copied clean() regex). Never retype the game's helpers in a check: extract them from the game source (as R30a does with grab()), and build test strings with String.fromCharCode(0x2028).
- Rule: after writing any file that should contain ` `, ` ` or `\u0085` escapes, run a Python fix-up that converts the real characters back into escapes. Prefer avoiding those escapes entirely.
- Check: L02.

**L03. The `hidden` attribute did nothing**
- What: the Stop button showed immediately, and the HUD showed on the setup screen.
- Root cause: a CSS rule like `.row{display:flex}` beats the browser's default `[hidden]{display:none}`.
- Rule: keep `[hidden]{display:none!important}` in the stylesheet. Toggle visibility with `el.hidden`.
- Check: L03 and R03.

**L04. The panel was wider than the phone**
- What: the Menu panel's left edge was cut off on phones.
- Root cause: `width:100%` plus padding without `box-sizing:border-box`, and focusing a button scrolled the overflow-hidden container.
- Rule: keep global `box-sizing:border-box`, and test at 390 px wide.
- Check: L04 and R05.

**L05. State changed before the async result arrived**
- What: Stop or failure at a cliffhanger left the episode counter ahead of the save. Changing settings mid-load saved a half-advanced state. Stats could be farmed from failed scenes.
- Root cause: mutating `state` (ep++, stats++) before the scene request succeeded.
- Rule: compute a projected state, and commit it only after the scene arrives (`project()` then `commitScene()`).
- Check: R02 and R03.

**L06. Untrusted data reached innerHTML**
- What: a tampered save could inject `</svg><img onerror>` through a colour field.
- Root cause: interpolating unvalidated save or AI values into an SVG string.
- Rule: treat saves, AI output and player input as untrusted. Validate colours with the hex regex, whitelist enums, and use `textContent` for text. Saves go through `sanitizeSave()` on every load.
- Check: R04.

**L07. Case-variant keys bypassed a cap**
- What: `{Hana:2, hana:2, HANA:2}` raised a bond by 6 in one scene.
- Root cause: clamping each key separately instead of each target.
- Rule: merge deltas per resolved target before clamping.
- Check: R02c.

**L08. The player could escape the prompt fence**
- What: typing `>>>` let player text land outside the "this is only a story action" fence.
- Rule: strip fence and JSON characters from player text before it enters a prompt (`fence()`).
- Check: R02b covers the fence's presence. Review any new prompt input against this rule.

**L09. Buttons inside the tap area swallowed taps**
- What: tapping the middle of the text box hit the Skip/Text buttons, so the story didn't advance (and tests looked stuck).
- Rule: no controls inside the tap-to-advance area. Test taps by clicking the text box's centre.
- Check: R06.

**L10. Focus traps on Enter/Space/Escape**
- What: after closing the Menu, Enter reopened it. Title cards stole focus from an open panel, and buttons ate Space.
- Rule: return focus to `#dlg` after closing overlays. The global key handler ignores keys on buttons and inputs, and overlays don't grab focus while the panel is open.
- Check: R07.

**L11. Silent audio on iPhones**
- What: the owner heard no sound.
- Root cause: iOS mutes Web Audio in silent mode, the levels were too low, and audio was unlocked only on pointerdown.
- Rule: unlock audio on pointerdown, touchend, click and keydown, and play a looping silent media clip with the audio session set to playback. Keep a "Play test sound" button. Ask the owner which device they use when audio is reported missing.
- Check: manual (headless browsers can't hear). Note it in proposals touching audio.

**L12. Narration was cut off and sounded robotic, so the owner removed it**
- What: tapping cut voices mid-line, pitch-shifting made voices robotic, and the owner eventually asked to remove narration completely.
- Rule: don't reintroduce narration or text-to-speech unless the owner asks.
- Check: L08 (no tts/speechSynthesis code).

**L13. Default text read awkwardly inside generated lines**
- What: a long default power ("an ability nobody has seen before, which you don't fully understand yet") made engine lines clunky.
- Rule: anything spliced into template slots must be short and read well mid-sentence. Read a few generated scenes after adding content.

**L14. Content added without validation**
- What: risk of an event missing a choice tag, or a world in the picker without engine data.
- Rule: every event has exactly one power/bond/resolve choice, every chain has 5 parts, and every world in the picker exists in the engine with all fields.
- Check: L09.

**L15. Tests that only pass by accident**
- What: a test looked stuck because it clicked during a title card, and another counted protagonist types as worlds.
- Rule: wait for a real game state (`ready()`) instead of fixed sleeps, and make regexes specific. When a check fails, first confirm whether the game or the test is wrong. Fix whichever is wrong, and log a lesson either way.
- Sharpened after P-003: run browser checks over http, not `file://`. Headless Chromium can empty a `file://` page's localStorage across a reload, which made R13 fail at random. A test that passes when you add logging or a delay is racing something: find out what before calling it fixed.
- Sharpened after P-005: a "tap behind the modal" at a fixed point (the centre of `#dlg`) sometimes hit the letter card's own Close button while the card animated in, which closed it and aborted the run (R18e then R99). Taps meant to land on a backdrop must wait for animations to settle and pick a point whose `elementFromPoint` is not a control. Give clicks after a step that can fail a short timeout with a `bad.push`, so one failure doesn't skip every later check.

**L16. Claims beyond the evidence**
- Rule: never say something "works" unless a check or an observed run shows it. Say plainly what wasn't tested (real Claude calls, real audio, real devices).

**L17. Overpromising content counts**
- Rule: when the owner asks for big numbers ("10,000 scenes"), explain honestly how they're achieved (combinations of handwritten pieces), not as handwritten totals.

**L18. Writing permissions the owner never gave**
- What: while setting up this agent, the instructions claimed the owner had allowed pushing memory files straight to the approved branch. They hadn't, and a safety check blocked the push.
- Rule: never write "the owner allowed X" into instructions unless the owner actually said it, in their own words. When a workflow needs a new permission, ask the owner and let them decide.

**L19. Many hands on one file**
- What (preventive, set up with the dev team): the whole game is one file, so teammates editing it at the same time would overwrite each other.
- Rule: each role edits only its area in `agent/TEAM.md`. Builders run in separate worktrees, and the Lead merges them. A merge conflict means someone left their area; find out who and why.

**L20. New pop-ups landing on top of existing ones**
- What (found by QA in P-001): the new bond-moment banner used the same spot as the badge toast (top:64px, centred), and a z-index above the Menu panel. On desktop the two covered each other, and the banner floated over the open Menu.
- Root cause: a new temporary overlay was added without checking where the existing ones already appear.
- Rule: every temporary overlay gets its own screen spot, with a z-index below the Menu panel (11), unless it's meant to block input. A check measures the rectangles and proves two overlays never overlap.
- Check: R10.

**L21. Skipping QA's re-test after fixes**
- What (P-001): after the fix round, the Lead relied on the automated checks plus one screenshot instead of sending QA back in. A one-line layout glitch (no space next to the tier label) was only caught by luck in the Lead's screenshot.
- Rule: after every fix round, QA re-tests every fix before the proposal ships. No exceptions, even when all checks pass. The owner asked for no mistakes.

**L22. Double clicks on destructive buttons**
- What (P-002 rescue): the save-code Replace, "Bring back the story I replaced" and "Yes, erase it" buttons each rewrite storage and then reload the page. Without a guard, a second click before the reload can run the swap again from the stale in-memory story and overwrite the backup with the story just loaded, losing a story for good. The guards were added in the rescue; this lesson and R13 were lost with it and are restored in P-003.
- Root cause: the reload is asynchronous, and nothing marked "a swap is already under way" between the first click and the reload.
- Rule: every button that rewrites storage and reloads sets a module-level `swapping` flag first and disables itself. Its handler returns early while `swapping` is set, and `save()` refuses to write while it is set. Test destructive buttons with a triple click.
- Check: R13 (triple-clicks Replace, Bring back and "Yes, erase it"; both stories must survive).

**L23. The phone HUD wrapped into an extra row at in-between widths**
- What (P-002 rescue): with a long series title, the top bar wrapped into an extra row at some phone widths between the tested ones, so the HUD grew taller than the spot where the location label (`#loc`) sits.
- Root cause: a wrapping flex row whose height depends on the text, tested at one width only, while `#loc` sits at a fixed `top`.
- Rule: lay the HUD out as a grid with a fixed set of rows per breakpoint, and put `#loc` below the last row of that breakpoint. Sweep many widths (320, 340, 360, 375, 390, 430 and desktop) with a long title, never just one.
- Check: R14 (measures `#loc` against every HUD item, and sideways scroll, at 7 widths).

**L24. Built scenes longer than normalizeScene keeps**
- What (P-003 fix round 1): a season opener leading a chain episode's first scene stacked the reaction line, the opener, the whole chain part, intro lines for new faces and a twist, reaching 11 to 12 beats. `normalizeScene` keeps 10, so the end of the scene (often the line that sets up the choices) was cut silently.
- Root cause: new content was prepended to an existing scene without counting the total, and intro lines ("Name: role.") are added at build time, so the template length alone hides the real count.
- Rule: the engine builds every scene through `fitBeats()`, which counts intro lines and trims to 10 in a fixed order (twist, middle of the event/chain part, ep-1 lead-in, reaction line). Openers and the last line of the event/chain part are never trimmed. Any new beat source must be tagged so `fitBeats()` can trim it.
- Check: R15c (season openers at eps 7, 13, 19 and a sweep of every regular scene type across worlds and seeds stay within 10 beats).

**L25. The season card's header hid under the HUD on phones**
- What (P-003 QA, fix round 2): the tall season card put its header (the series line and "Season N complete") under the fixed HUD at 320–375 px wide.
- Root cause: the card is centred with `safe center` and has no top offset for the fixed HUD, so when it is taller than the phone its top starts under the HUD.
- Rule: any full-screen card taller than a phone needs a top offset that clears the HUD, and width sweeps must include every new card.
- Check: R17 (reaches the season card at 320, 360 and 375 px with a long series title, scrolls it to the top, and measures `.sub` and `.big` against `#hud`'s bottom).

**L26. A button that silently does nothing**
- What (P-004 QA): the Menu's letter button showed while a Claude scene was loading, or on an episode end card, but clicking it did nothing and gave no feedback.
- Root cause: the open function returned early on a guard (`letterBlocked`), but the button's visibility didn't use the same guard.
- Rule: any button gated by a guard must show a disabled state with a short reason, or do its job, whenever the guard applies. Prefer allowing harmless actions (reading never changes the story) over blocking them.
- Check: R18g (opens the letter while a mocked Claude scene loads, and at an end card).

**L27. Slots that start a sentence or take a verb**
- What (P-005 QA): new chains put slots where they read badly once filled. A mentor slot holding "the Lighthouse Keeper" started a sentence ("...at dusk. the Lighthouse Keeper presses..."). A plural faction took a singular verb ("the Cloudwalkers is behind it"). A typed power read oddly mid-sentence ("with I can fly").
- Root cause: writers checked lines against one or two worlds' slot values. Some names start with "the", some factions are plural, and powers are player-typed.
- Rule: slots go in noun positions mid-sentence. They never start a sentence or a quote, and never act as a verb's subject. {P} never goes inside a sentence. Build new content in ALL 12 worlds before reading it. The engine also capitalises sentence starts after filling, as a safety net.
- Check: R19 sweep (no lowercase letter at a sentence start, and no lowercase speaker label, across every chain × world × seeds).

**L28. Two features claiming the same episode**
- What (P-005 QA): a story chain could land on a season finale episode. The finale replaced the chain's part 5, so the storyline never resolved.
- Root cause: season finales (P-003) and chain selection were built separately, and nothing checked that both could fall on the same episode.
- Rule: when a feature takes over an episode or scene slot, list every other feature that can claim that slot and decide which one wins in code. Then add a check that they never collide.
- Check: R19a (no chain is picked on a finale episode).

**L29. Long slot values blew a length cap**
- What (P-006 QA): echo labels were cut mid-sentence with "…" in the Menu and the story log. For example: "You left a pocket watch that runs backwards behind to save Shion, and chose a friend…". 46 of 5,400 fills were affected.
- Root cause: the writers checked lengths with short slot values, and the code truncated blindly at the cap. Some worlds have long objects and faction names ({O}, {F}).
- Rule: any capped text shown to the player must be fill-tested in all 12 worlds with every slot value and stay under the cap. Put long slots last, or leave them out. A check measures the worst case.
- Check: R20e (no echo label truncated in any world or seed).

**L30. A later pop-up replacing an earlier one**
- What (P-006 QA): the badge toast replaced the "Your choice mattered" toast about 0.5 s after it appeared, so the feature's only feedback was lost.
- Rule: toasts queue. A new toast never removes one that is still inside its minimum reading time.
- Check: R20f.

**L31. A hook added for another role, never consumed**
- What (P-007 QA): the engineer added a `.first` class for the first clash ever, so a new player would get a stronger hint, but no CSS used it. The first clash looked exactly like every later one.
- Root cause: the work was split across roles, and nobody checked that the receiving role actually used the hook.
- Rule: when a role adds a class, data attribute or event for another role, the Lead lists it at merge time and confirms it is consumed. A check compares computed styles or behaviour with and without the hook.
- Check: R21e.

**L32. A new full-screen overlay below the toast layer**
- What (P-008 QA): the "Badge unlocked" toast and stat pops drew on top of the ending credits' title. Every player's first finale awards a badge, so everyone would see it.
- Root cause: the toast (z-index 12) and stat pops sit above the new credits overlay (10), and nobody tested the overlay with a save that awards a badge.
- Rule: every new full-screen overlay either holds toasts and stat pops back until it closes, or gives them a spot that doesn't overlap. Test it with a save that awards a badge.
- Check: R22f.

**L33. A queue limit that silently drops important messages**
- What (P-008 fix round): when the credits held toasts back, putting the on-screen toast back into a full queue pushed out the "Season Finale" badge toast, so the player never saw it.
- Root cause: the queue limit dropped the oldest entries without checking their kind. Only echo toasts were protected.
- Rule: a queue with a limit must say which kinds may never be dropped (badges, echoes). Test it by filling the queue, then adding a protected item.
- Check: R22f.

**L34. A per-line decoration shown on a screen state it doesn't belong to**
- What (P-009 QA): after a battle clash, the outcome line was shown while the choices were up, and it got an emotion sticker that covered the scene on desktop.
- Root cause: `emoteBlocked()` listed overlays only. `showClashLine` calls `showLine` after the choosing state starts, and only `showBeat` had been considered.
- Rule: gate a new per-line decoration on the same state flags as the screen it sits on (overlays AND `#app.choosing`), and check every caller of `showLine`, not just the main one.
- Check: R23e (a real clash played to its outcome, with an observer on `#emote`).

**L35. Publishing a preview from the repo file republished the LIVE game**
- What (P-009): the Lead published `/home/user/Idk/anime-arc.html` to make the P-009 preview. That path is the one the live link was published from, so the publish updated the live link (version 15) with an unapproved build. The Lead noticed at once and republished the approved build from `claude/brave-gates-mhh4pi` (version 16, no sticker code, confirmed by reading it back).
- Root cause: the Artifact tool maps a file path to the artifact it was first published from. The repo file is the live link's path.
- Rule: NEVER publish `anime-arc.html` from the repo path. Always copy it to the scratchpad as `p###/anime-arc.html` and publish that copy, without `url`. Read the result line: it must show a NEW URL, not 8shxFXadsUBJpEvPb2zzdu. If it shows the live URL, restore the approved build at once from `git show claude/brave-gates-mhh4pi:anime-arc.html` and tell the owner.
- Check: not automatable in tools/check.js. It is in the /dev-team publish step.

**L36. A line spliced into a scene without knowing what came before it**
- What (P-010 QA): the tone pair was inserted after the react beat, which had already narrated the outcome. Hero lines announced moves that had already happened ("Time for my big move"), joking lines followed injuries, and "Well done" followed a failure.
- Root cause: the lines were written for the choice tag only, not for the beat before them, the scene mood, or a win versus a loss.
- Rule: a line inserted into an existing scene must fit EVERY beat that can come before it. Write it outcome-neutral (or tag the outcome and filter), and gate it on the scene mood. QA reads real pairs in 6 or more worlds, including sad, battle and failure scenes.
- Check: R24b (placement), R25c (mood gating), R25e (no outcome-claiming words).

**L37. A control that grows when tapped, inside a scroller, opened off-screen**
- What (P-012 QA): the Rewind button's inline "Take it back?" confirm is taller than the button. At 320x568, 360x640 and in landscape, with the choice area scrolled to the bottom, its Yes/Keep buttons appeared below the fold. A kid saw only the question.
- Root cause: the row grew but the scroll position didn't change, and focus used preventScroll.
- Rule: any inline expand or confirm inside a scrolling area calls `scrollIntoView({block:"nearest"})`, and is measured at 320x568, 360x640 and landscape. Feedback for the player's own action (like the rewind toast) jumps the toast queue rather than waiting behind badges, which still must never be dropped (L33).
- Check: R27g.

## L38: A trailing comment can swallow code on the same line (P-013)
- **What:** a fix appended `// P-013: display only` in the middle of a one-line statement chain, before `info.append(b);`. The comment silently disabled the append, so every cast name vanished from the Menu. All 122 checks and two QA rounds missed it, because no check looked for the names.
- **Rule:** never add a `//` comment to a line that has more statements after the insertion point. Put the comment at the very end or on its own line. After editing a dense one-line chain, diff the line against the old one and confirm that every statement is still live.
- **Check:** R28h now asserts that every cast member's name is in the Menu cast list.

**L39. Hiding the focused control dropped focus to the page**
- What (P-014 QA): pressing Enter on a focused Duo button used the duo, but `useDuo` set `duoBtn.hidden = true` before testing `document.activeElement === duoBtn`. A hidden element loses focus at once, so the test was always false and focus fell to `<body>`: Tab and the clash keys no longer started from the clash.
- Root cause: the focus check ran after the change that removes focus.
- Rule: move focus to a safe element FIRST (the overlay, the next control, or `#dlg`), then hide or disable the focused control. Test it with the keyboard: Tab to the control, press Enter, and check `document.activeElement`.
- Check: R29h.

**L40. Two text spans shown together ran into one line**
- What (P-014 QA): a Soulbound partner's two after-lines were two inline spans in `#duoLines`, so at 390 px the second line started mid-row right after the first ("...together. Always.") and read as one garbled sentence.
- Root cause: the spans were tested with one line only (a non-Soulbound partner), and nothing put them on their own rows or between separators.
- Rule: any two text pieces that can show at the same time each get their own line (block layout) or a visible separator. Test the case that shows the most pieces, at 390 px.
- Check: R29j (bond 9: the two spans' rows must not overlap).

**L41. A seeded save's age changed what the game booted into**
- What (P-015, engineer): the new slot checks seeded stories played "3 days ago" (to test the card's when-line). Resuming such a story opens the "Previously on" end card first, so the shared ready() helper (which only clicks title cards) timed out, and the next steps ran with #dlg hidden. Two checks failed with misleading reasons ("Story 1 did not resume", "focus BODY").
- Root cause: a test fixture value (lastPlayed) that the game reads for an unrelated feature, and a helper that knew only one kind of interstitial card.
- Rule: when a check seeds a save, list which features read each seeded field (lastPlayed drives "Previously on"; ep and sceneInEp drive credits and finales). Helpers that resume a story click through end cards and title cards alike. A focus fix must also handle #dlg being hidden behind a card.
- Check: R30d and R30i (resume 3-day-old stories through the recap card; Continue on the loaded story focuses what is on screen).

**L42. Two roles styled one element, and the size query measured the wrong box**
- What (P-015, QA): the save picker clipped "Continue" to "Co" at 1280px and in landscape.
- Root cause: the artist's container query measured the full-screen #slotPicker layer, while the engineer's .slot-in box inside it was capped at 560px, so the 3-across layout fired in a box too small for it. R30j only checked for sideways page scroll, never clipped text.
- Rule: put container or size queries on the element that actually has the final width. Layout checks must also assert that no button or label is clipped (scrollWidth <= clientWidth) at every tested width, desktop included.
- Check: R30k.

**L43. A new card was sized at one screen, and a new Menu entry went to the bottom**
- What (P-016, QA): the catch-up card was built and checked only at 390x700. Below that it scrolled with its summary hidden behind the sticky buttons and slid under the HUD title. Its Menu button sat ~1800px down the Menu, and when disabled it looked exactly like the enabled one.
- Root cause: layout checks measured one viewport, and a new entry point was appended to an already long panel.
- Rule: size every new card at 320x568, 360x640, 390x844, 844x390, 568x320 and 1280x800, including any scroll cue against real content at the smallest landscape size. Put a new Menu entry point in the first screen. A disabled control must look disabled and show its reason beside it.
- Check: R31k (6 sizes, no clipping, buttons on screen), R31m (button in the Menu's first screen).

**L44. A check awaited a promise that only settles when a card closes**
- What (P-016, engineer): `page.evaluate(() => hookReturningPromise())` on hooks like `emote.endCard()` or `catchUp.open()` waited forever, hung the harness and later surfaced as a misleading "Target closed".
- Rule: when a test hook returns a promise that settles only on close, call it inside a block body so evaluate returns at once (`() => { hook(); }`), then wait on visible state. Never use fixed sleeps to wait for the game; poll real state (L15).
- Check: R31 helpers `until`, `noCard`, `waitCard`.
