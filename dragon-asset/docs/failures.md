# Failure log

One line each: ID | date | role | area | what failed | root cause | rule that prevents it.

F-001 | 2026-12-24 | rig | belly plates | Plates lifted 139 mm off the skin although every check passed | No check measured lift | `validate.py` must run the lift and sink checks on all 8 actions
F-002 | 2026-12-24 | master agent | file paths | Improved parts were copied to a folder the build does not read | Two locations for `parts.pkl` | Read the `base: parts` line in the build log and confirm path and counts
F-003 | 2026-12-24 | master agent | ankles | Reported no visible scale popping, but ankle scales vanished between frames | Only 12 moments were inspected | View every frame of Walk, Run and Jump, both sides, at the changed area
F-004 | 2026-12-24 | shape | mouth | Background visible through the closed mouth in the side view | No check looks through the head; first seen in the final render | Look at the mouth at full size in the side, front and three-quarter views
F-005 | 2026-12-24 | main session | rendering | The final wing close-up was lost when the machine restarted | Finished pictures were kept only in the scratch folder | Copy and commit each batch of renders as soon as it is reviewed
