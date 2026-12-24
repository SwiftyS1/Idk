# Swarm contract
Everything runs with `/tmp/claude-0/s/039046603321/scratchpad/v/bin/python` (bpy 4.5). `build.py` = base + stage modules, each exposing `apply(ctx)`. Set `STAGES=materials` etc. to run a subset.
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
FK everywhere else. All pose bones except those using quaternion constraints: rotation_mode QUATERNION.
Pose helper (in rig.py): `rot(pb, axis_xyz, degrees)` rotates about an axis given in armature rest space, composable; anim/studio import it.
Body shape keys: Smile, Frown, CheekUp, driven by the props.
Actions (anim.py): Idle Walk Run Jump Fly Sit(static 1-frame loop + breathing) Curious WingFold. 24 fps, in place, first frame = last frame for loops.
## Rules
Own only your file(s). Private scratch: `work/<yourname>/` in the scratchpad. Never write body.npz, parts.pkl, quad.npz.
4 cores / 15 GB shared by everyone: run ONE heavy job at a time, wrapped `flock /tmp/claude-0/s/039046603321/scratchpad/render.lock` for Cycles renders/bakes, previews <=560px <=16 samples. Don't kill processes you didn't start. No git commits, no publishing: the lead does both.
## CLI / file names (added by lead, sheet.py + run_all.sh rely on these)
`render.py <blend> [--out renders_dir] [--shots a,b] ...` ; `export.py <blend> <out_dir>` ; `validate.py <blend> <out_dir>`.
Render file names: hero rig_pose front side rear close_face close_eyes close_horns close_scales close_claws close_wing (.png). front/side/rear share one ortho_scale and resolution.
## Helper agents
Each owner may run up to 3 helper agents (user's request). Wrap EVERY python/bpy/node/browser command: `/tmp/claude-0/s/039046603321/scratchpad/job <cmd>` (4 machine-wide slots); Cycles renders/bakes also still take render.lock, taken INSIDE the job. Helpers work in `work/<owner>/<helper>/`; only the owner edits the owned source file and merges helper results. Helpers spawn no further agents.
## Master agent (user's request)
Agent a446bcbd6a4508710 is the MASTER. Check in with it through SendMessage: when a first working version exists, when blocked, when you need something from another owner, and when finished (results, file paths, known limits). Take fix requests from it. Short messages, no polling. Helpers report to their owner, not to the master.
## Master agent
The user appointed a master agent: SendMessage to `a446bcbd6a4508710`. Check in when your file first works, when blocked, before changing a shared name or landmark, and when finished (what was measured, what was not, file paths). Status board: `work/STATUS.md` (master writes it).
Ground is z=0: base.py remaps the soles (previously -0.023) to rest at 0. Floors and planted feet use z=0.
## Queue (updated; replaces the earlier "INSIDE the job" rule)
Renders: `job flock <scratchpad>/render.lock <cmd>` (holds no slot while waiting). Everything else, builds included: plain `job <cmd>`.
NEVER run build.py under render.lock: the materials stage takes that lock itself while baking and would deadlock on a cache miss.
While holding render.lock: <=560px, <=16 samples, under a minute. Only the master runs full-size renders.
