# Dragon enhancement run: contract

Written by the master (T1). Only the master changes it. The owner asked to enhance everything.

## Keep
- It must stay recognisably the same dragon as the owner's drawing: pose, big round head, large glossy black eyes, smile, ribbed curved horns, crest, ear fins, bat wings, scales, four legs, one tail.
- Palette: body #F2F0F5, belly #FFF0D6, scales #C7D2E5, membranes #C8BDD9 with #8F87A7 shadows, horns and claws #E8DDC8, eyes #10121D, accents #BDE8FF.
- No object, bone, slider, action or material may be renamed or removed. Names are in `src/CONTRACT.md`.
- `src/validate.py` and its limits are never edited. The candidate passes all 198 checks, and `src/check_legs.py`. Both must still pass.
- GLB at most 25 MB. No downloads, no installs.

## Round 1 (closed)
E1 face mesh, E2 colour and surface, E3 horns, claws and scales, E4 light and cameras, E5 animation, E6 viewer. Each worked on a private copy. The master merged them into `src/`, `data/`, `textures/` and `viewer/`.

## Round 2 (running), under the owner's 85-agent spec, version 2
Flat team: the master plus only the workers needed. No helpers (`T3` off, `T4` off). The model files in `out/`, `src/`, `data/` and `textures/` are frozen; the master alone changes them, one fix at a time, and re-runs every check.

| Ref | Area | Tier | Owns |
|---|---|---|---|
| T1 | Plan, build, renders, README, merge | master | everything not listed below |
| F1 | Phone and desktop viewer | FAST | `viewer/index.html` |
| Q2 | Independent inspection of one exact commit | BALANCED | nothing, never fixes |
| Q3 | First look at the finished pictures and character sheet: FAIL, sent back | BALANCED | nothing, never fixes |
| Q4 | Second look with new eyes after the fixes: FAIL, a fold beside the nose (F-025) | BALANCED | nothing, never fixes |
| Q5 | Third look with new eyes at the repaired pictures: FAIL, boxy paws and an odd brow from the side (F-027) | BALANCED | nothing, never fixes |
| Q6 | Whole figure of the repaired dragon against the drawing: FAIL, the brow from the side (F-031). Second look after the fix: DONE | BALANCED | nothing, never fixes |
| Q7 | Close-ups of the repaired dragon: DONE | BALANCED | nothing, never fixes |
| Q8 | Files and skeleton: does everything the client ordered exist and work? DONE | FAST | nothing, never fixes |
| Q9 | Movement, from small frames of all 8 moves: FAIL, hind legs in Fly and Run (F-032). Second look after the fix: DONE | BALANCED | nothing, never fixes |
| W1 | Viewer page on phone and desktop with the new model: DONE, no change needed | FAST | `viewer/index.html` |
| R1 | Review of the code changes: DONE, four small remarks, all applied | BALANCED | nothing, never fixes |
| D1 | Release check of a fresh clone: FAIL, machine paths and a missing licence (F-033). Second look: FAIL, ends of old paths in the Blender file. Third look, with the final pictures and video: DONE | FAST | nothing, never fixes |

- Order lines: `REF GOAL PATHS LIMITS DONE-CHECK ROSTER CONTRACT`, plus `BRANCH` for QA.
- Report: first line `DONE|FAIL|BLOCKED <REF>`, then files changed, checks with results, open risks. At most 15 lines.
- `FAIL` gets one retry one tier higher. `BLOCKED` gets no retry: stop and report. Nothing is final while QA says `FAIL`, unless the owner decides otherwise.
- The owner gives the final yes after seeing the pictures.

## Machine
4 cores, 15 GB, shared by everyone. Only the master renders. Workers never wait for a render and keep each command under two minutes. No downloads, no installs.
