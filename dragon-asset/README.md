# Pearl dragon: rigged 3D character

A Blender character built from the reference sketch. It faces −Y, Z is up, and `.L` is the dragon's own left. Its ankles and feet have no scales.

## Open it
1. Open `out/dragon.blend` in Blender 4.5, the version it was built with.
2. Click `RIG_dragon` (the skeleton) and switch to Pose Mode.
3. Open a Dope Sheet editor and switch its mode from "Dope Sheet" to "Action Editor". Pick an animation (an "action") there and press Space to play it.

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

The GLB and FBX files hold the bones and all eight finished animations, but not these controls and sliders. They only work in the `.blend`.

## Actions
24 frames per second, animated in place: `Idle` `Walk` `Run` `Jump` `Fly` `Sit` `Curious` `WingFold`

## Files
- `out/`: the Blender file, FBX and GLB (for other programs), check report `QC.md`, character sheet `character_sheet.png` and demo video `demo.mp4`
- `renders/`: still pictures
- `textures/`: the surface images
- `data/`: the body mesh and the position of every scale
- `viewer/`: a web viewer. To try it, open a terminal in this folder, run `cp out/dragon.glb viewer/ && python3 -m http.server -d viewer 8000` and open http://localhost:8000. It uses the three.js library (MIT licence, `viewer/THREE-LICENSE.txt`)
- `src/`: the scripts that build everything; `src/CONTRACT.md` lists bone names and naming rules
- `docs/contracts.md`, `docs/failures.md`: work rules and a mistake log

To rebuild, open a terminal in this folder (bash and Python 3.11 needed) and run `bash src/run_all.sh` (this overwrites the built files), or one stage with e.g. `bash src/run_all.sh render`; a new machine needs the `setup` stage first. `DRAGON_WORK` sets where working files go. The `retopo` stage is not part of a normal rebuild: it makes a slightly different body mesh every time, and the scales at the joints then have to be measured again.

## Status
Automatic check of the final files (`out/QC.md`): **198 passed, 0 failed.** No limit was loosened to get there.

`src/check_legs.py`, a separate check, tests in every frame whether the skin of front and hind legs passes through each other. All 8 animations pass with no overlap (limit 30 mm). `src/check_paths.py`, run where the files were built, searches every delivered file for folder names of that machine and finds none.

### Checked on the final files
- **Body mesh:** 38,502 faces, 97.1% four-sided (1,114 are not, mostly where the paws are finer), one closed surface with no faulty edges, mirrored left to right.
- **Whole character:** 130,574 faces in the `.blend`, 256,646 triangles in the GLB. 2,044 separate scales, 14 belly plates, 16 claws, 2 horns, 2 wings and 2 ear fins with thickness.
- **Texture layout (UVs):** 20 of the 38,502 body faces have next to no texture area. The body uses 56% of its image with no measurable overlap; other parts reuse image space on purpose.
- **Textures:** 34 PNG images (colour, roughness, surface detail, and glow for the eyes). Body images are 4096 px. The GLB and FBX carry JPEG copies of 2048 px or smaller.
- **Skeleton:** 113 bones, 92 of which bend the model. Every point follows 1 to 4 bones. All face sliders and the wing fold work.
- **Belly plates and scales:** no plate or scale lifts more than 10 mm further off the skin than at rest, and none sinks under it (the dragon is about 2.4 m tall). `QC.md` tests a sample of the frames; the scales were also tested in every frame of all 8 animations.
- **Animations:** all 8 exist. The five loops checked (Idle, Walk, Run, Fly, Sit) close with no gap. The lowest point in any of them is 2 mm under the floor, in Sit.
- **Exports:** GLB 19.0 MB and FBX 20.7 MB. Both were loaded back into Blender and all 8 animations match the `.blend` within 0.03 mm. A three.js (web 3D) check of the GLB also passed.
- **Rebuild:** the delivered files come from a rebuild with only `src/` and `data/` present. A second build of the parts gave exactly the same shapes.
- **Viewer:** tested in a simulated phone and desktop browser, light and dark: all 8 animations stay in view, and touch, pinch, keyboard, sliders and tapping the dragon work.

### Choices to know about
- In the front, side and rear pictures the tail is held up. Hanging down, it shows between the legs from the front. `rig_pose.png` shows the true rest pose.
- In `Sit`, the thigh bones grow to 1.31 times their size. The folded leg then forms the big round haunch of the drawing. A larger value looks even closer to the drawing, but stretches the scales past their limit.
- 74 scales were left out where joints fold, because they sank into the skin there or were left standing alone. The skin shows in those spots.
- The feet and ankles have no scales, for the same reason.

### Not checked
- Unity, Unreal, Maya, a real phone, or frame rate on a graphics card.
- The `setup` and `retopo` stages, and a rebuild on another machine.
- Parts of the body passing through each other, other than front and hind legs.
