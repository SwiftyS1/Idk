# Technical contract
Everything runs with Python 3.11 and `bpy==4.5.18`. `DRAGON_WORK` names the folder for intermediate files (default `.work`). `build.py` = base + stage modules, each exposing `apply(ctx)`. Set `STAGES=materials` etc. to run a subset.
ctx: objs{key:Object}, weights{key:list of {bone:w}|None per vertex; None = copy from nearest body vertex, one uniform weight per island (`isl`) for scales/spikes, per-vertex for plates}, isl, grid(SDF: f, grad, project, ray).
Object names `DRG_<key>`; armature object `RIG_dragon` (ctx['rig']). Faces -Y, Z up, +X = character LEFT. Units ~ metres; standing height ~2.5.
Material names: Skin Skin_Lid Lash Eye Horn Spike Plate Scale WingBone Membrane Tongue (+ MouthInterior on the body, added by materials.py). Named slots already exist.

## Deform bones (exact names; vertex groups use the same names)
pelvis spine chest neck1 neck2 neck3 head jaw tongue brow.L/R eye.L/R lid_up.L/R lid_lo.L/R ear1.L/R ear2.L/R tail1..tail7
foreleg_clav.L foreleg_up.L foreleg_lo.L forefoot.L foretoe1..4.L ; thigh.L shin.L metatarsus.L hindfoot.L hindtoe1..4.L (same .R)
wing_upper.L wing_fore.L wing_finger1..4_1..3.L wing_tert_1..2.L (same .R)
Order: *toe1 = lowest x. Landmarks in sculpt.py (H, EYE, TAIL, NECK, FL, HL, FT, HT) and parts.py (S, E_, W, FING, TERT).
## Controls (non-deform)
root ; COG (parent of pelvis and spine) ; CTRL-forefoot.L/R CTRL-hindfoot.L/R (IK, pivot at ball of foot, child of root) ; CTRL-forepole.L/R CTRL-hindpole.L/R ; CTRL-gaze (child of head) ; CTRL-face (child of head, holds custom props)
Custom props on CTRL-face: blink_L blink_R (0..1) smile (-1..1) cheek (0..1) jaw_open (0..1). On wing_upper.L / .R: fold (0..1).
FK everywhere else. Pose bones use rotation_mode QUATERNION, except lid_up, lid_lo and MCH-jaw, which are driven and use XYZ.
Pose helper (in rig.py): `rot(pb, axis_xyz, degrees)` rotates about an axis given in armature rest space, composable; anim/studio import it.
Body shape keys: Smile, Frown, CheekUp, driven by the props.
Actions (anim.py): Idle Walk Run Jump Fly Sit Curious WingFold. 24 fps, in place, first frame = last frame for loops.
## CLI / file names (added by lead, sheet.py + run_all.sh rely on these)
`render.py <blend> [--out renders_dir] [--shots a,b] ...` ; `export.py <blend> <out_dir>` ; `validate.py <blend> <out_dir>`.
Render file names: hero rig_pose front side rear close_face close_eyes close_horns close_scales close_claws close_wing (.png). front/side/rear share one ortho_scale and resolution.
