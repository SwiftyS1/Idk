# Storm dragon: contract

Written by the master (T1). Only the master changes it. The owner sent a picture (`ref/full.jpg`) and asked for it as a 3D model, made by the swarm.

## Goal
The dragon of the picture as a real, rigged 3D model: deep blue crystal body, white-blue glowing crystal edges, lightning, storm eyes, the same sitting pose and friendly half smile. It must look right from every side, not only from the front.

## Reuse
Body mesh, skeleton, controls and all 8 moves come from the finished pearl dragon in `../dragon-asset`. That folder is READ ONLY: import from it, never write into it, never copy its files here. Object names (`DRG_...`), bone names and part names stay.

## Files and owners (one writer per file)
| Ref | Tier | Owns | Makes |
|---|---|---|---|
| T1 | master | `CONTRACT.md`, `src/storm_build.py`, `src/crystal.py`, `src/storm_pose.py`, `out/`, `renders/` | build, merge, final pictures |
| S1 | BALANCED | `src/storm_head.py` | mane, ears, horns, brows, cheek and jaw spikes, lids, muzzle shape |
| S2 | BALANCED | `src/storm_body.py` | chevron plates, pointed scales, body shards, claws, tail tip, wing bones, lightning on the body |
| S3 | BALANCED | `src/storm_surface.py`, `src/storm_tex.py`, `textures/` | all materials and textures, eyes, glow |
| S4 | FAST | `src/storm_scene.py` | night studio, lights, bloom, storm set for the main picture |
| S5 | FAST | `viewer/` | web viewer (later) |
| Q1 | BALANCED | nothing, never fixes | inspection with a veto |

## Interfaces
- `parts(g, sk, pearl)` in S1 and S2 returns a dict: part name -> tuple as `Part.get()` in `dragon-asset/src/parts.py` returns it (vertices, faces, uv per vertex, material slot per face, weights per vertex, island per vertex). A part you leave out stays as in `pearl` (the pearl dragon's parts, same format). `g` is the sculpt grid (`g.ray`, `g.project`, `g.grad`), `sk` the real skin (`sk.gap`).
- S1 returns `spikes` = crystals on the head only, plus `horns`, `ears_bones`, `ears_membrane`, `brows`, `lids`, `eyes` as needed. Optional `warp(p)`: smooth, mirrored function (n,3)->(n,3), applied to every finished mesh; identity at the eyeballs and behind them.
- S2 returns `spikes_body` = all shards from the neck down, including the line along back and tail, plus `plates`, `scales`, `claws`, `tailtip`, `wings_bones`, `wings_membrane`, `bolts`.
- `crystal.shard()` is the one way to make a crystal. Its UVs: u 0..1 across a side with the glowing edges at 0 and 1, v root to tip, four columns in the texture. Weights: `{'head':1.}` or similar; `None` binds the shard rigidly to the skin under its root.
- UV rules for other parts stay as in the pearl dragon: plates u=.5 is the middle, v=1 the lower edge; scales u across, v root to tip; membranes have the bones at u=k/5; `bolts` u across, v along.
- Materials: `Skin Skin_Lid Scale Plate Crystal WingBone Membrane Tongue Lash Eye MouthInterior Bolt`. Only image textures and Principled inputs, so they survive the GLB export. Glow = emission.
- `storm_scene.apply(ctx)` calls the pearl `studio.apply(ctx)` first and keeps all its camera, light and object names, so `render.py` works unchanged. `storm_scene.fx(ctx)` adds the storm set for the main picture only.

## Look
Body #071233 to #0D2A6B, crystal inside #0B2F86 to #1E6BFF, edges #BFEAFF to white, muzzle and plates #4F86C9 to #A9CDF5, membranes #050B22 at the bones to #1450C8 at the free edge, lightning #EAF8FF with a #3FA0FF halo, iris #0A3FB0 to #35D0FF, pupil near black. Dark, high contrast, never flat grey, never plastic.

## Limits
- At most 45 tool calls and 16 looks at pictures. Put several pictures into one sheet of at most 1000 pixels. Every command under two minutes. Never wait for another agent.
- No helpers, no downloads, no installs, no git, no writes outside your private folder.
- New parts together at most 90,000 triangles (S1 35,000, S2 55,000). No loose points, no faces without area.
- Keep it short: small functions, one-line comments for the why.

## Done
The full build runs without errors, you looked at your part in the main view and from two other sides, and it is clearly closer to the picture than the draft. Report at most 15 lines: first line `DONE|FAIL|BLOCKED <REF>`, then what you made, checks with results, and what is still not good. Do not praise, do not hide faults.
