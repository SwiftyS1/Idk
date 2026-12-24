# Dragon finishing run: contract

Written by the master (T1). Only the master changes it.

## Frozen
The model is final: `out/dragon.blend`, `out/dragon.fbx`, `out/dragon.glb`, everything in `src/`, `data/`, `textures/`. No worker edits these. A defect in the model is reported to the master as `BLOCKED` or `FAIL`, not fixed.
Nothing outside `dragon-asset/` is touched. Only the master commits, pushes, publishes, renders and edits this file.

## File ownership
| Ref | Role | May write |
|---|---|---|
| D1 | Character sheet | `out/character_sheet.png` |
| D2 | Video steadiness test | its scratch folder only |
| D3 | README | `README.md` |
| Q1 | QA, reviews only | its scratch folder only |

## Done means
- 11 renders, 1600 x 1600, nothing cropped in full-body views, no text, no watermark, no holes, no blown highlights.
- Character sheet uses all 11 renders of the current model, no text.
- Video shows all 8 actions, no visible flicker, under 50 MB.
- README numbers match `out/QC.md`. The six failed checks stay listed as failures. No check or limit is changed.
