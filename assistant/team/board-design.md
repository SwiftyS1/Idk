# Advisory board: Design & Delight director

Lens: Apple Design Awards, Things, Arc, Duolingo celebration craft, but calm and adult. The app already has
Daylight (sky hero, section colours, icons), synthesized sounds and confetti. What it lacks is memory, personality
and "it noticed me". Every idea below respects: reduced motion = instant end state, sound off = still delightful
(visual + optional haptic), no emoji icons, no streak guilt, build DOM with PA.h only.

## 12 ideas
1. **Living sky, real weather and sun path (M).** Hero sun/moon moves along an arc by actual time; clouds drift slowly.
   Moment: Today open and every 10 min while visible. Calm: drift is 60s+ CSS transform, static under reduced motion; decorative (aria-hidden).
2. **First-run "name your day" onboarding (M).** 3 cards: your name, pick an accent, pick a greeting voice; the hero repaints live behind the sheet.
   Moment: first launch only; re-openable from Settings. Calm: skippable, keyboard friendly, no sound required.
3. **Accent and theme studio (S).** 6 accent swatches (Sun, Blue, Teal, Rose, Green, Indigo) plus Auto/Light/Dark and "Dawn-to-dusk" auto-tint of chrome.
   Moment: Settings sheet; applies instantly with a 200ms crossfade. Calm: all swatches verified AA; contrast fallback auto-darkens.
4. **Greeting voices (S).** Plain, Warm, Brief, Playful lines ("Morning, Sam. Light day, nice."); Claude varies it by load, weekday, finished tasks.
   Moment: hero line on open. Calm: one line, never a modal; "Plain" is default; text only so mute irrelevant.
5. **Done-for-the-day sign-off moment (M).** When the last task is checked after 4pm the sky eases to dusk, hero swaps to a sign-off line, a soft
   ring-fill and one confetti drift. Moment: completing the final Today task. Calm: once per day, dismissible, reduced motion = colour change only.
6. **Checkbox craft pass (S).** Tick draws as stroke, circle fills, row collapses with spring, tiny ring burst; pitch rises over consecutive completes (pentatonic).
   Moment: every task completion. Calm: under 500ms, sound off = visual only, haptic light, no counters.
7. **Illustrated empty states, one per tab (M).** Seven small SVGs in section tints (inbox zero: closed envelope under a sunbeam; Money: seedling), each with a gentle one-time idle breath.
   Moment: any empty list. Calm: static under reduced motion; copy is reassurance, never nagging.
8. **Seasonal touches (S).** Date-driven hero overlays: first snow dust in Dec, cherry petals in spring, fireflies in summer dusk, leaves in autumn; birthday/holiday ribbon from calendar.
   Moment: hero only, seasonal dates. Calm: under 12 particles, off with reduced motion, toggle in Settings ("Seasonal touches").
9. **Glance widgets (M).** Today tiles become real glanceables: ring that fills, "Next: Standup in 25m" live countdown, money-left bar; also an iPhone/Android widget export via the widget builders.
   Moment: Today top, home screen. Calm: updates per minute, not per second; aria-live off, label static.
10. **Progress rings week view (M).** Sunday-start row of 7 small rings (tasks done / planned) that fill softly; tapping shows the day. No streak counter, no broken-chain shame.
   Moment: Tasks header and weekly review. Calm: colour not alarm; empty days are neutral grey, not red.
11. **Brief as a "magazine cover" (L).** Morning brief reveals in 3 stagger beats: weather and sky, headline of the day, three things; Canva/Figma-style typographic scale with big numerals.
   Moment: first open each morning ("Show brief automatically"). Calm: skeleton first, skippable with Esc, "Skip brief" setting; no sound except optional soft "ready".
12. **Sound packs and haptic profile (S).** Three palettes (Soft glass, Wood, Off/Haptics-only) with a preview tap; tab ticks pitch-map to section colour.
   Moment: Settings and every interaction. Calm: default volume stays under -18 dBFS, respects system silent, one-tap mute in the bar.

## Top 3 (build order)
1. **Accent and theme studio + first-run "name your day" (ideas 2+3).** Personalization is the biggest gap between "tool" and "my app";
   it is small, safe, testable, and everything else (greeting voice, seasonal) hangs off the same settings sheet. Effort S+M.
2. **Checkbox craft + done-for-the-day sign-off (ideas 6+5).** The task check is the most repeated action; making it feel perfect, then
   rewarding the finish line once a day, is Duolingo craft without the guilt. Reuses existing PA.fx and PA.sound. Effort S+M.
3. **Illustrated empty states + living sky (ideas 7+1).** Gives each tab a face and the hero a heartbeat on first glance; static fallback is
   already a pretty picture, so reduced-motion users lose nothing. Effort M.

## Guardrails for all of it
- One celebration per session surface at a time; nothing plays on load or background refresh (matches Release 4 wiring rule).
- Every new moving thing gets a `prefers-reduced-motion` end state and a check in test/flows.js; every sound routes through PA.sound.enabled().
- No new narration/TTS, no emoji icons, no purple gradients (indigo stays flat for Ask).
- Contrast: re-verify every accent on --card and --ct in light and dark before shipping.
- Priority tie-break: personalization > repeated-action polish > ambient decoration.
