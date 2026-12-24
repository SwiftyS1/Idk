# Dragon enhancement run: contract

Written by the master (T1). Only the master changes it. The owner asked to enhance everything.

## Keep
- It must stay recognisably the same dragon as the owner's drawing: pose, big round head, large glossy black eyes, smile, ribbed curved horns, crest, ear fins, bat wings, scales, four legs, one tail.
- Palette: body #F2F0F5, belly #FFF0D6, scales #C7D2E5, membranes #C8BDD9 with #8F87A7 shadows, horns and claws #E8DDC8, eyes #10121D, accents #BDE8FF.
- No object, bone, slider, action or material may be renamed or removed. Names are in `src/CONTRACT.md`.
- `src/validate.py` and its limits are never edited. The 192 passing checks must still pass. The six scale-sinking failures must not get worse.
- GLB at most 25 MB. No downloads, no installs.

## Working copies
Each worker has a private copy: `<swarm>/<REF>/asset` (sources) and `<swarm>/<REF>/w` (intermediates, use as `DRAGON_WORK`). Work only there. The master merges the owned files into the real asset, so a change in a file you do not own is lost.

| Ref | Area | Owns |
|---|---|---|
| E1 | Face mesh: eye rims, nostrils, lip front | `src/touchup.py`, `src/retopo.py`, `data/body_quads.npz` |
| E2 | Colour and surface | `src/materials.py`, `src/tex_parts.py`, `src/tex_eye.py`, `textures/` |
| E3 | Horns, crest, claws, scales, fins, brows | `src/parts.py`, `src/parts_run.py` |
| E4 | Light, cameras, render quality | `src/studio.py`, `src/render.py` |
| E5 | Animation acting | `src/anim.py` |
| E6 | Phone and desktop viewer | `viewer/index.html` |
| Q2 | Final inspection, never fixes | nothing |

`sculpt.py`, `base.py`, `rig.py`, `build.py`, `export.py`, `sheet.py` belong to the master. If you need a change there, report the exact change.

## Machine
4 cores, 15 GB, shared by everyone. Run Blender or any heavy script only through `job <command>` in the scratch folder (it queues). Rendering also takes the render lock first: `flock <scratch>/render.lock <scratch>/job <command>`. Test renders at 700 px and 16 samples or less, cropped to your area. Each command under two minutes.
