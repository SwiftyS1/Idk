# Pearl dragon: rigged 3D character

A Blender character built from the reference sketch. It faces −Y, Z is up, and `.L` is the dragon's own left. Its ankles and feet have no scales, and the tongue was raised to close the view through the mouth from the side. A sliver about 20 by 3 pixels remains at the front of the lips in the 1600-pixel side view.

## Open it
1. Open `out/dragon.blend` in Blender 4.5, the version it was built with.
2. Click `RIG_dragon` (the skeleton) and switch to Pose Mode.
3. Pick an animation (an "action") in the Action Editor and press Space to play it.

If the face or wing sliders do nothing, allow Python/driver execution when Blender asks. An active action also moves the sliders, so unlink it to set them yourself.

## Controls
| Bone | What it does |
|---|---|
| `root` | Moves the whole character |
| `COG` | Moves the body while the feet stay planted |
| `CTRL-forefoot.L/R`, `CTRL-hindfoot.L/R` | Move a foot and the leg follows; it pivots at the ball of the foot |
| `CTRL-forepole.L/R`, `CTRL-hindpole.L/R` | Elbow and knee direction |
| `CTRL-gaze` | Where the eyes look |
| `CTRL-face` | Holds the face sliders (its "custom properties") |
| `spine` `chest` `neck1–3` `head` `jaw` `tongue` `brow.*` `ear1–2.*` `tail1–7` `*toe1–4.*` `wing_*` | Rotate these directly |

| Slider | On bone | Range |
|---|---|---|
| `blink_L`, `blink_R` | `CTRL-face` | 0 to 1 |
| `smile` | `CTRL-face` | −1 (frown) to 1 |
| `cheek`, `jaw_open` | `CTRL-face` | 0 to 1 |
| `fold` | `wing_upper.L`, `wing_upper.R` | 0 (open) to 1 (folded) |

## Actions
24 frames per second, animated in place: `Idle` `Walk` `Run` `Jump` `Fly` `Sit` `Curious` `WingFold`

## Files
- `out/`: the Blender file, FBX and GLB (for other programs), check report `QC.md`, character sheet `character_sheet.png` and demo video `demo.mp4`
- `renders/`: still pictures
- `textures/`: the surface images
- `data/body_quads.npz`: the body mesh
- `viewer/`: a web viewer; it needs `dragon.glb` beside it and a web server
- `src/`: the scripts that build everything; `src/CONTRACT.md` lists bone names and naming rules
- `docs/contracts.md`, `docs/failures.md`: work rules and a mistake log

Rebuild with `bash src/run_all.sh` (this overwrites the built files), or one stage with e.g. `bash src/run_all.sh render`; a new machine needs the `setup` stage first. `DRAGON_WORK` sets where working files go.

## Status
Automatic check of the final files (`out/QC.md`): **192 passed, 6 failed.**

### Known failures
In six animations, some scales dip into the skin where a joint bends or a limb presses on the body, by up to 11.6 mm. The check measures how much of its raised height a scale point loses; over 100% means it is under the skin.

| Animation | Worst point (limit 100%) | 99% of points are below (limit 50%) |
|---|---|---|
| Run | 196% | 76% |
| Sit | 195% | 58% |
| Walk | 189% | 35% |
| Jump | 188% | 66% |
| Curious | 184% | 17% |
| Fly | 134% | 26% |

Idle and WingFold pass.

### Checked on the final files
- **Body mesh:** 23,346 faces, 99.6% four-sided (86 triangles), one closed surface with no faulty edges, mirrored left to right.
- **Whole character:** 78,868 faces in the `.blend`, 155,662 triangles in the GLB. 1,708 separate scales, 14 belly plates, 16 claws, 2 horns, 2 wings and 2 ear fins with thickness.
- **Texture layout (UVs):** no zero-area faces. The body uses 58% of its image with no measurable overlap; other parts reuse image space on purpose.
- **Textures:** 34 PNG images (colour, roughness, surface detail, and glow for the eyes). Body images are 4096 px. The GLB and FBX carry JPEG copies of 2048 px or smaller.
- **Skeleton:** 113 bones, 92 of which bend the model. Every point follows 1 to 4 bones. All face sliders and the wing fold work.
- **Belly plates and scales:** none lifts more than 9.5 mm further off the skin than at rest (limit 10 mm; the dragon is about 2.4 m tall). Belly plates pass the sinking check.
- **Animations:** all 8 exist. The five loops checked (Idle, Walk, Run, Fly, Sit) close with no gap, and nothing goes below the floor.
- **Exports:** GLB 15.1 MB and FBX 17.9 MB. Both were loaded back into Blender and all 8 animations match the `.blend` within 0.01 mm. A three.js (web 3D) check of the GLB also passed.
- **Viewer:** in a simulated phone browser it showed all 8 animations and responded to touch, pinch and keyboard. Desktop size was tried only before the tongue change.

### Not checked
- Unity, Unreal, Maya, a real phone, or frame rate on a graphics card.
- A from-nothing rebuild since the ankle and tongue changes. Before them, rebuilding the body and the separate parts from nothing gave identical geometry.
- Parts of the body passing through each other. In Run, the bent hind legs press into the flank.
- Foot sliding is not part of the automatic check. It measured zero during animation work; the animation script has since changed only in its wing motion.

### Limits
- The mesh layout was generated automatically, not drawn by hand. Review it before close-up film work.
- The surface is made by code, not hand-sculpted.
- Blender controls and sliders do not carry over to FBX or GLB. Those files carry the skeleton and recorded animations.
- The rest pose is standing on four legs, not the upright A-pose some tools expect.
- There is no separate shading (ambient occlusion) texture.
- There are no modelled teeth; the reference shows a closed mouth.
