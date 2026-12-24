# Failure log

One line each: ID | date | role | area | what failed | root cause | rule that prevents it.

F-001 | 2026-12-24 | rig | belly plates | Plates lifted 139 mm off the skin although every check passed | No check measured lift | `validate.py` must run the lift and sink checks on all 8 actions
F-002 | 2026-12-24 | master agent | file paths | Improved parts were copied to a folder the build does not read | Two locations for `parts.pkl` | Read the `base: parts` line in the build log and confirm path and counts
F-003 | 2026-12-24 | master agent | ankles | Reported no visible scale popping, but ankle scales vanished between frames | Only 12 moments were inspected | View every frame of Walk, Run and Jump, both sides, at the changed area
F-004 | 2026-12-24 | shape | mouth | Background visible through the closed mouth in the side view | No check looks through the head; first seen in the final render | Look at the mouth at full size in the side, front and three-quarter views
F-005 | 2026-12-24 | main session | rendering | The final wing close-up was lost when the machine restarted | Finished pictures were kept only in the scratch folder | Copy and commit each batch of renders as soon as it is reviewed
F-006 | 2026-12-24 | main session | README | Two face counts were wrong (78,812 and 155,550) | Numbers were copied from the build before the tongue change | Refresh every README number from `out/QC.md` and the GLB after the last build
F-007 | 2026-12-24 | main session | mouth | Reported the see-through mouth as fixed while a sliver remained at the front of the lips (repeat of F-004) | The gap test skipped the open front edge, and the crop was small | Compare lip pixels with the background colour in the 1600-pixel side view
F-008 | 2026-12-24 | main session | close-ups | Called the renders good from a small contact sheet; QA then found ten defects | Pictures were not opened at full size | Open every final picture at full size, with enlarged crops, before calling it good
F-009 | 2026-12-24 | main session | routing | Started two workers (lighting, viewer page) one tier above the table in the swarm spec, and gave all six workers no spending limit | The tier table was not checked for each order | Before each start, match the job to the tier table, set the effort, and give a limit on tool rounds and opened pictures
F-010 | 2026-12-24 | main session | hind legs | The ankle fix (F-003) left the whole hind shin bare, so it looks like smooth plastic beside the scaled thigh when running | The fix removed all 40 hind-leg scales below 0.23 m, and the 214 frames were judged only at the ankle | After a fix, look at the whole limb in motion, not only at the repaired spot
