# Dragon QC report

Source: `dragon.blend`. **192 checks passed, 6 failed.**

Made by `src/validate.py`. The GLB and FBX were re-imported into Blender and their posed vertices compared with the .blend. Not covered: Unity, Unreal or Maya import, and how the poses look.

## Failures

- **Walk: scales do not sink into the skin**: height lost worst 175% (limit 100%) = 8.0 mm at vertex 45852, frame 25; worst-frame p99 34% (limit 50%)
- **Run: scales do not sink into the skin**: height lost worst 199% (limit 100%) = 9.7 mm at vertex 49122, frame 14; worst-frame p99 88% (limit 50%)
- **Jump: scales do not sink into the skin**: height lost worst 204% (limit 100%) = 6.5 mm at vertex 49521, frame 19; worst-frame p99 84% (limit 50%)
- **Fly: scales do not sink into the skin**: height lost worst 248% (limit 100%) = 7.8 mm at vertex 49521, frame 15; worst-frame p99 49% (limit 50%)
- **Sit: scales do not sink into the skin**: height lost worst 195% (limit 100%) = 11.6 mm at vertex 51888, frame 47; worst-frame p99 58% (limit 50%)
- **Curious: scales do not sink into the skin**: height lost worst 184% (limit 100%) = 8.4 mm at vertex 4572, frame 39; worst-frame p99 21% (limit 50%)

## Geometry

| Result | Check | Detail |
|---|---|---|
| PASS | DRG_body | 23346 faces, 1 part(s), quads 99.6%, open edges 0, >2-face edges 0, loose verts 0, flipped edges 0, zero-area faces 0, inward-facing parts 0 |
| PASS | body is one watertight surface | components 1, open edges 0, Euler 2 (2 = no holes or tunnels) |
| PASS | body quad share at least 95% | 99.63% {4: 23260, 3: 86} |
| PASS | DRG_body is left/right symmetric | p99 0.000 mm, max 0.00 mm (limit p99 1 mm) |
| PASS | DRG_brows | 644 faces, 8 part(s), quads 82.6%, open edges 0, >2-face edges 0, loose verts 0, flipped edges 0, zero-area faces 0, inward-facing parts 0 |
| PASS | DRG_brows is left/right symmetric | p99 0.000 mm, max 0.00 mm (limit p99 1 mm) |
| PASS | DRG_claws | 1280 faces, 16 part(s), quads 80.0%, open edges 0, >2-face edges 0, loose verts 0, flipped edges 0, zero-area faces 0, inward-facing parts 0 |
| PASS | DRG_claws is left/right symmetric | p99 0.000 mm, max 0.00 mm (limit p99 1 mm) |
| PASS | DRG_ears_bones | 960 faces, 8 part(s), quads 93.3%, open edges 64, >2-face edges 0, loose verts 0, flipped edges 0, zero-area faces 0, inward-facing parts 0 |
| PASS | DRG_ears_bones is left/right symmetric | p99 0.000 mm, max 0.00 mm (limit p99 1 mm) |
| PASS | DRG_ears_membrane | 876 faces, 2 part(s), quads 100.0%, open edges 0, >2-face edges 0, loose verts 0, flipped edges 0, zero-area faces 0, inward-facing parts 0 |
| PASS | DRG_ears_membrane is left/right symmetric | p99 0.000 mm, max 0.00 mm (limit p99 1 mm) |
| PASS | DRG_eyes | 1760 faces, 2 part(s), quads 90.9%, open edges 0, >2-face edges 0, loose verts 0, flipped edges 0, zero-area faces 0, inward-facing parts 0 |
| PASS | DRG_eyes is left/right symmetric | p99 0.000 mm, max 0.00 mm (limit p99 1 mm) |
| PASS | DRG_horns | 2600 faces, 2 part(s), quads 96.9%, open edges 0, >2-face edges 0, loose verts 0, flipped edges 0, zero-area faces 0, inward-facing parts 0 |
| PASS | DRG_horns is left/right symmetric | p99 0.000 mm, max 0.00 mm (limit p99 1 mm) |
| PASS | DRG_lids | 1696 faces, 6 part(s), quads 98.1%, open edges 288, >2-face edges 0, loose verts 0, flipped edges 0, zero-area faces 0, inward-facing parts 0 |
| PASS | DRG_lids is left/right symmetric | p99 0.000 mm, max 0.00 mm (limit p99 1 mm) |
| PASS | DRG_plates | 1568 faces, 14 part(s), quads 100.0%, open edges 644, >2-face edges 0, loose verts 0, flipped edges 0, zero-area faces 0, inward-facing parts 0 |
| PASS | DRG_plates is left/right symmetric | p99 0.000 mm, max 0.00 mm (limit p99 1 mm) |
| PASS | DRG_scales | 36720 faces, 1836 part(s), quads 100.0%, open edges 33048, >2-face edges 0, loose verts 0, flipped edges 0, zero-area faces 0, inward-facing parts 0 |
| INFO | DRG_scales symmetry | p50 0.00 mm, p99 0.0 mm |
| PASS | DRG_spikes | 3840 faces, 48 part(s), quads 80.0%, open edges 0, >2-face edges 0, loose verts 0, flipped edges 0, zero-area faces 0, inward-facing parts 0 |
| PASS | DRG_spikes is left/right symmetric | p99 0.000 mm, max 0.00 mm (limit p99 1 mm) |
| PASS | DRG_tailtip | 672 faces, 6 part(s), quads 85.7%, open edges 0, >2-face edges 0, loose verts 0, flipped edges 0, zero-area faces 0, inward-facing parts 0 |
| PASS | DRG_tailtip is left/right symmetric | p99 0.000 mm, max 0.00 mm (limit p99 1 mm) |
| PASS | DRG_tongue | 182 faces, 1 part(s), quads 84.6%, open edges 0, >2-face edges 0, loose verts 0, flipped edges 0, zero-area faces 0, inward-facing parts 0 |
| PASS | DRG_tongue is left/right symmetric | p99 0.000 mm, max 0.00 mm (limit p99 1 mm) |
| PASS | DRG_wings_bones | 2640 faces, 14 part(s), quads 89.7%, open edges 0, >2-face edges 0, loose verts 0, flipped edges 0, zero-area faces 0, inward-facing parts 0 |
| PASS | DRG_wings_bones is left/right symmetric | p99 0.000 mm, max 0.00 mm (limit p99 1 mm) |
| PASS | DRG_wings_membrane | 2588 faces, 2 part(s), quads 95.4%, open edges 0, >2-face edges 0, loose verts 0, flipped edges 0, zero-area faces 0, inward-facing parts 0 |
| PASS | DRG_wings_membrane is left/right symmetric | p99 0.000 mm, max 0.00 mm (limit p99 1 mm) |
| INFO | total faces | 81372 |

## Anatomy

| Result | Check | Detail |
|---|---|---|
| PASS | four separate feet on the ground (mesh) | 4 |
| PASS | four legs (bones) | ['foreleg_up.L', 'foreleg_up.R', 'thigh.L', 'thigh.R'] |
| PASS | one tail (mesh) | 1 |
| PASS | one tail (bones) | 7 bones in 1 chain |
| PASS | one head | 1 |
| PASS | two wings (bones and membranes) | 2, 2 |
| PASS | DRG_eyes: 2 pieces | 2 |
| PASS | DRG_horns: 2 pieces | 2 |
| PASS | DRG_claws: 16 pieces | 16 |

## UV maps and materials

| Result | Check | Detail |
|---|---|---|
| PASS | DRG_body has usable UVs | range 0.00..0.99, zero-area faces 0/23346 |
| PASS | body UVs do not overlap and stay inside 0-1 | overlap 0.00% of covered texels (limit 1%, shared border texels count), coverage 58% |
| PASS | DRG_body has Principled materials | ['Skin', 'MouthInterior'] |
| PASS | DRG_brows has usable UVs | range 0.00..1.00, zero-area faces 0/644 |
| PASS | DRG_brows has Principled materials | ['Lash'] |
| PASS | DRG_claws has usable UVs | range 0.00..1.00, zero-area faces 0/1280 |
| PASS | DRG_claws has Principled materials | ['Horn'] |
| PASS | DRG_ears_bones has usable UVs | range 0.00..1.00, zero-area faces 0/960 |
| PASS | DRG_ears_bones has Principled materials | ['WingBone'] |
| PASS | DRG_ears_membrane has usable UVs | range 0.00..1.00, zero-area faces 0/876 |
| PASS | DRG_ears_membrane has Principled materials | ['Membrane'] |
| PASS | DRG_eyes has usable UVs | range 0.00..1.00, zero-area faces 0/1760 |
| PASS | DRG_eyes has Principled materials | ['Eye'] |
| PASS | DRG_horns has usable UVs | range 0.00..1.00, zero-area faces 0/2600 |
| PASS | DRG_horns has Principled materials | ['Horn'] |
| PASS | DRG_lids has usable UVs | range 0.00..1.00, zero-area faces 0/1696 |
| PASS | DRG_lids has Principled materials | ['Skin_Lid', 'Lash'] |
| PASS | DRG_plates has usable UVs | range 0.00..1.00, zero-area faces 0/1568 |
| PASS | DRG_plates has Principled materials | ['Plate'] |
| PASS | DRG_scales has usable UVs | range 0.01..0.99, zero-area faces 0/36720 |
| PASS | DRG_scales has Principled materials | ['Scale'] |
| PASS | DRG_spikes has usable UVs | range 0.00..1.00, zero-area faces 0/3840 |
| PASS | DRG_spikes has Principled materials | ['Spike'] |
| PASS | DRG_tailtip has usable UVs | range 0.00..1.00, zero-area faces 0/672 |
| PASS | DRG_tailtip has Principled materials | ['Spike'] |
| PASS | DRG_tongue has usable UVs | range 0.00..1.00, zero-area faces 0/182 |
| PASS | DRG_tongue has Principled materials | ['Tongue'] |
| PASS | DRG_wings_bones has usable UVs | range 0.00..1.00, zero-area faces 0/2640 |
| PASS | DRG_wings_bones has Principled materials | ['WingBone', 'Horn'] |
| PASS | DRG_wings_membrane has usable UVs | range 0.00..1.00, zero-area faces 0/2588 |
| PASS | DRG_wings_membrane has Principled materials | ['Membrane'] |
| INFO | shared UV space | accessory parts reuse tiled texture space by design; only the body is tested for overlap |

## Rig and skin weights

| Result | Check | Detail |
|---|---|---|
| PASS | all contracted deform bones exist | 92 deform, 113 total, missing [] |
| INFO | extra deform bones | [] |
| PASS | skeleton is left/right symmetric | yes |
| PASS | every dragon mesh is skinned | yes |
| PASS | DRG_body weights | unweighted 0, max influences 4, verts over 4: 0, sums 0.9999..1.0001 |
| PASS | DRG_body left/right weights stay on their side | 0 verts over 6 cm from centre carry over 5% of an opposite-side bone |
| PASS | DRG_brows weights | unweighted 0, max influences 1, verts over 4: 0, sums 1.0000..1.0000 |
| PASS | DRG_brows left/right weights stay on their side | 0 verts over 6 cm from centre carry over 5% of an opposite-side bone |
| PASS | DRG_claws weights | unweighted 0, max influences 1, verts over 4: 0, sums 1.0000..1.0000 |
| PASS | DRG_claws left/right weights stay on their side | 0 verts over 6 cm from centre carry over 5% of an opposite-side bone |
| PASS | DRG_ears_bones weights | unweighted 0, max influences 2, verts over 4: 0, sums 1.0000..1.0000 |
| PASS | DRG_ears_bones left/right weights stay on their side | 0 verts over 6 cm from centre carry over 5% of an opposite-side bone |
| PASS | DRG_ears_membrane weights | unweighted 0, max influences 2, verts over 4: 0, sums 1.0000..1.0000 |
| PASS | DRG_ears_membrane left/right weights stay on their side | 0 verts over 6 cm from centre carry over 5% of an opposite-side bone |
| PASS | DRG_eyes weights | unweighted 0, max influences 1, verts over 4: 0, sums 1.0000..1.0000 |
| PASS | DRG_eyes left/right weights stay on their side | 0 verts over 6 cm from centre carry over 5% of an opposite-side bone |
| PASS | DRG_horns weights | unweighted 0, max influences 1, verts over 4: 0, sums 1.0000..1.0000 |
| PASS | DRG_horns left/right weights stay on their side | 0 verts over 6 cm from centre carry over 5% of an opposite-side bone |
| PASS | DRG_lids weights | unweighted 0, max influences 1, verts over 4: 0, sums 1.0000..1.0000 |
| PASS | DRG_lids left/right weights stay on their side | 0 verts over 6 cm from centre carry over 5% of an opposite-side bone |
| PASS | DRG_plates weights | unweighted 0, max influences 4, verts over 4: 0, sums 0.9999..1.0001 |
| PASS | DRG_plates left/right weights stay on their side | 0 verts over 6 cm from centre carry over 5% of an opposite-side bone |
| PASS | DRG_scales weights | unweighted 0, max influences 4, verts over 4: 0, sums 0.9999..1.0001 |
| PASS | DRG_scales left/right weights stay on their side | 0 verts over 6 cm from centre carry over 5% of an opposite-side bone |
| PASS | DRG_spikes weights | unweighted 0, max influences 4, verts over 4: 0, sums 0.9999..1.0001 |
| PASS | DRG_spikes left/right weights stay on their side | 0 verts over 6 cm from centre carry over 5% of an opposite-side bone |
| PASS | DRG_tailtip weights | unweighted 0, max influences 1, verts over 4: 0, sums 1.0000..1.0000 |
| PASS | DRG_tailtip left/right weights stay on their side | 0 verts over 6 cm from centre carry over 5% of an opposite-side bone |
| PASS | DRG_tongue weights | unweighted 0, max influences 1, verts over 4: 0, sums 1.0000..1.0000 |
| PASS | DRG_tongue left/right weights stay on their side | 0 verts over 6 cm from centre carry over 5% of an opposite-side bone |
| PASS | DRG_wings_bones weights | unweighted 0, max influences 2, verts over 4: 0, sums 1.0000..1.0000 |
| PASS | DRG_wings_bones left/right weights stay on their side | 0 verts over 6 cm from centre carry over 5% of an opposite-side bone |
| PASS | DRG_wings_membrane weights | unweighted 0, max influences 4, verts over 4: 0, sums 0.9999..1.0001 |
| PASS | DRG_wings_membrane left/right weights stay on their side | 0 verts over 6 cm from centre carry over 5% of an opposite-side bone |

## Face and wing controls

| Result | Check | Detail |
|---|---|---|
| PASS | body shape keys | ['Smile', 'Frown', 'CheekUp'] |
| PASS | neutral pose equals the modelled mesh | max shift 0.000 mm on DRG_wings_membrane (limit 2 mm; more means a constraint or driver adds an offset) |
| PASS | control CTRL-face["blink_L"] = 1 moves geometry | 179 mm, mostly DRG_lids |
| PASS | control CTRL-face["blink_R"] = 1 moves geometry | 179 mm, mostly DRG_lids |
| PASS | control CTRL-face["smile"] = 1 moves geometry | 83 mm, mostly DRG_body |
| PASS | control CTRL-face["smile"] = -1 moves geometry | 67 mm, mostly DRG_body |
| PASS | control CTRL-face["cheek"] = 1 moves geometry | 35 mm, mostly DRG_lids |
| PASS | control CTRL-face["jaw_open"] = 1 moves geometry | 223 mm, mostly DRG_body |
| PASS | control wing_upper.L["fold"] = 1 moves geometry | 1528 mm, mostly DRG_wings_membrane |
| PASS | control wing_upper.R["fold"] = 1 moves geometry | 1528 mm, mostly DRG_wings_membrane |

## Animation deformation

| Result | Check | Detail |
|---|---|---|
| PASS | all contracted actions exist | 8/8, missing [] |
| INFO | proud height of armour at rest (90th percentile) | {'DRG_plates': '15.4 mm, 842 vertices judged', 'DRG_scales': '5.8 mm, 6042 vertices judged'} |
| PASS | Idle: edge lengths stay sane | body ratio p0.1 0.89, p1 0.94, p99 1.05, p99.9 1.10, max 1.17 |
| PASS | Idle: plates do not lift off the skin | extra lift worst 0.4 mm (limit 10) at vertex 1598, frame 83; worst-frame p99 0.1 mm (limit 6); 40 of 97 frames |
| PASS | Idle: plates do not sink into the skin | height lost worst 5% (limit 100%) = 0.5 mm at vertex 1876, frame 32; worst-frame p99 2% (limit 50%) |
| PASS | Idle: scales do not lift off the skin | extra lift worst 0.7 mm (limit 10) at vertex 40875, frame 36; worst-frame p99 0.1 mm (limit 6); 40 of 97 frames |
| PASS | Idle: scales do not sink into the skin | height lost worst 15% (limit 100%) = 0.5 mm at vertex 49521, frame 35; worst-frame p99 2% (limit 50%) |
| PASS | Idle: loop closes | 0.00 mm gap over 96 frames |
| PASS | Idle: nothing sinks through the floor | lowest -0 mm on DRG_body, frame 19 (limit -60; the rest mesh reaches 0) |
| PASS | Walk: edge lengths stay sane | body ratio p0.1 0.51, p1 0.77, p99 1.25, p99.9 1.58, max 2.22 |
| PASS | Walk: plates do not lift off the skin | extra lift worst 2.5 mm (limit 10) at vertex 1598, frame 12; worst-frame p99 0.8 mm (limit 6); 23 of 33 frames |
| PASS | Walk: plates do not sink into the skin | height lost worst 9% (limit 100%) = 0.9 mm at vertex 1880, frame 25; worst-frame p99 2% (limit 50%) |
| PASS | Walk: scales do not lift off the skin | extra lift worst 9.6 mm (limit 10) at vertex 52107, frame 27; worst-frame p99 0.4 mm (limit 6); 23 of 33 frames |
| FAIL | Walk: scales do not sink into the skin | height lost worst 175% (limit 100%) = 8.0 mm at vertex 45852, frame 25; worst-frame p99 34% (limit 50%) |
| PASS | Walk: loop closes | 0.00 mm gap over 32 frames |
| PASS | Walk: nothing sinks through the floor | lowest -0 mm on DRG_body, frame 16 (limit -60; the rest mesh reaches 0) |
| PASS | Run: edge lengths stay sane | body ratio p0.1 0.36, p1 0.66, p99 1.46, p99.9 2.07, max 3.50 |
| PASS | Run: plates do not lift off the skin | extra lift worst 9.5 mm (limit 10) at vertex 1410, frame 14; worst-frame p99 2.5 mm (limit 6); 17 of 17 frames |
| PASS | Run: plates do not sink into the skin | height lost worst 14% (limit 100%) = 2.0 mm at vertex 59, frame 5; worst-frame p99 5% (limit 50%) |
| PASS | Run: scales do not lift off the skin | extra lift worst 9.3 mm (limit 10) at vertex 52107, frame 11; worst-frame p99 0.7 mm (limit 6); 17 of 17 frames |
| FAIL | Run: scales do not sink into the skin | height lost worst 199% (limit 100%) = 9.7 mm at vertex 49122, frame 14; worst-frame p99 88% (limit 50%) |
| PASS | Run: loop closes | 0.00 mm gap over 16 frames |
| PASS | Run: nothing sinks through the floor | lowest -0 mm on DRG_body, frame 2 (limit -60; the rest mesh reaches 0) |
| PASS | Jump: edge lengths stay sane | body ratio p0.1 0.47, p1 0.78, p99 1.26, p99.9 1.61, max 2.45 |
| PASS | Jump: plates do not lift off the skin | extra lift worst 1.6 mm (limit 10) at vertex 1766, frame 12; worst-frame p99 1.0 mm (limit 6); 25 of 57 frames |
| PASS | Jump: plates do not sink into the skin | height lost worst 21% (limit 100%) = 2.9 mm at vertex 59, frame 19; worst-frame p99 7% (limit 50%) |
| PASS | Jump: scales do not lift off the skin | extra lift worst 9.7 mm (limit 10) at vertex 52107, frame 15; worst-frame p99 0.6 mm (limit 6); 25 of 57 frames |
| FAIL | Jump: scales do not sink into the skin | height lost worst 204% (limit 100%) = 6.5 mm at vertex 49521, frame 19; worst-frame p99 84% (limit 50%) |
| INFO | Jump: start to end gap | 0.0 mm over 56 frames (not a loop) |
| PASS | Jump: nothing sinks through the floor | lowest -0 mm on DRG_body, frame 42 (limit -60; the rest mesh reaches 0) |
| PASS | Fly: edge lengths stay sane | body ratio p0.1 0.35, p1 0.70, p99 1.45, p99.9 2.21, max 3.06 |
| PASS | Fly: plates do not lift off the skin | extra lift worst 0.8 mm (limit 10) at vertex 1752, frame 15; worst-frame p99 0.4 mm (limit 6); 20 of 25 frames |
| PASS | Fly: plates do not sink into the skin | height lost worst 8% (limit 100%) = 1.1 mm at vertex 59, frame 18; worst-frame p99 3% (limit 50%) |
| PASS | Fly: scales do not lift off the skin | extra lift worst 2.8 mm (limit 10) at vertex 45801, frame 23; worst-frame p99 0.6 mm (limit 6); 20 of 25 frames |
| FAIL | Fly: scales do not sink into the skin | height lost worst 248% (limit 100%) = 7.8 mm at vertex 49521, frame 15; worst-frame p99 49% (limit 50%) |
| PASS | Fly: loop closes | 0.00 mm gap over 24 frames |
| PASS | Fly: nothing sinks through the floor | lowest 321 mm on DRG_claws, frame 2 (limit -60; the rest mesh reaches 0) |
| PASS | Sit: edge lengths stay sane | body ratio p0.1 0.31, p1 0.56, p99 1.56, p99.9 2.37, max 2.96 |
| PASS | Sit: plates do not lift off the skin | extra lift worst 2.6 mm (limit 10) at vertex 1835, frame 60; worst-frame p99 1.5 mm (limit 6); 54 of 97 frames |
| PASS | Sit: plates do not sink into the skin | height lost worst 14% (limit 100%) = 2.2 mm at vertex 1830, frame 60; worst-frame p99 12% (limit 50%) |
| PASS | Sit: scales do not lift off the skin | extra lift worst 4.4 mm (limit 10) at vertex 52134, frame 12; worst-frame p99 0.8 mm (limit 6); 54 of 97 frames |
| FAIL | Sit: scales do not sink into the skin | height lost worst 195% (limit 100%) = 11.6 mm at vertex 51888, frame 47; worst-frame p99 58% (limit 50%) |
| PASS | Sit: loop closes | 0.00 mm gap over 96 frames |
| PASS | Sit: nothing sinks through the floor | lowest -0 mm on DRG_body, frame 0 (limit -60; the rest mesh reaches 0) |
| PASS | Curious: edge lengths stay sane | body ratio p0.1 0.60, p1 0.84, p99 1.21, p99.9 1.61, max 2.86 |
| PASS | Curious: plates do not lift off the skin | extra lift worst 1.6 mm (limit 10) at vertex 34, frame 21; worst-frame p99 0.4 mm (limit 6); 37 of 73 frames |
| PASS | Curious: plates do not sink into the skin | height lost worst 6% (limit 100%) = 0.6 mm at vertex 1880, frame 25; worst-frame p99 3% (limit 50%) |
| PASS | Curious: scales do not lift off the skin | extra lift worst 4.5 mm (limit 10) at vertex 45006, frame 40; worst-frame p99 0.3 mm (limit 6); 37 of 73 frames |
| FAIL | Curious: scales do not sink into the skin | height lost worst 184% (limit 100%) = 8.4 mm at vertex 4572, frame 39; worst-frame p99 21% (limit 50%) |
| INFO | Curious: start to end gap | 0.0 mm over 72 frames (not a loop) |
| PASS | Curious: nothing sinks through the floor | lowest -0 mm on DRG_body, frame 49 (limit -60; the rest mesh reaches 0) |
| PASS | WingFold: edge lengths stay sane | body ratio p0.1 0.84, p1 0.95, p99 1.05, p99.9 1.33, max 1.92 |
| PASS | WingFold: plates do not lift off the skin | extra lift worst 0.3 mm (limit 10) at vertex 1614, frame 26; worst-frame p99 0.1 mm (limit 6); 44 of 73 frames |
| PASS | WingFold: plates do not sink into the skin | height lost worst 4% (limit 100%) = 0.4 mm at vertex 1880, frame 25; worst-frame p99 2% (limit 50%) |
| PASS | WingFold: scales do not lift off the skin | extra lift worst 2.1 mm (limit 10) at vertex 34602, frame 31; worst-frame p99 0.1 mm (limit 6); 44 of 73 frames |
| PASS | WingFold: scales do not sink into the skin | height lost worst 96% (limit 100%) = 4.0 mm at vertex 48552, frame 29; worst-frame p99 2% (limit 50%) |
| INFO | WingFold: start to end gap | 0.0 mm over 72 frames (not a loop) |
| PASS | WingFold: nothing sinks through the floor | lowest -0 mm on DRG_body, frame 0 (limit -60; the rest mesh reaches 0) |

## Re-imported GLB

| Result | Check | Detail |
|---|---|---|
| PASS | GLB size | 15.4 MB |
| PASS | no required glTF extensions | none |
| PASS | textures are PNG or JPEG | 34 images |
| INFO | optional extensions | ['KHR_materials_clearcoat', 'KHR_materials_transmission', 'KHR_materials_specular', 'KHR_materials_ior', 'KHR_materials_sheen'] |
| PASS | textures present, 2K or smaller | [('body_basecolor', (2048, 2048)), ('body_normal', (2048, 2048)), ('body_roughness', (2048, 2048)), ('eye_basecolor', (2048, 2048)), ('eye_emission', (2048, 2048)), ('eye_normal', (2048, 2048)), ('eye_roughness', (2048, 2048)), ('horn_basecolor', (1024, 1024)), ('horn_normal', (1024, 1024)), ('horn_roughness', (1024, 1024)), ('lash_basecolor', (1024, 1024)), ('lash_normal', (1024, 1024)), ('lash_roughness', (1024, 1024)), ('lid_basecolor', (1024, 1024)), ('lid_normal', (1024, 1024)), ('lid_roughness', (1024, 1024)), ('membrane_basecolor', (2048, 1024)), ('membrane_normal', (2048, 1024)), ('membrane_roughness', (2048, 1024)), ('plate_basecolor', (1024, 1024)), ('plate_normal', (1024, 1024)), ('plate_roughness', (1024, 1024)), ('scale_basecolor', (2048, 1024)), ('scale_normal', (2048, 1024)), ('scale_roughness', (2048, 1024)), ('spike_basecolor', (1024, 1024)), ('spike_normal', (1024, 1024)), ('spike_roughness', (1024, 1024)), ('tongue_basecolor', (1024, 1024)), ('tongue_normal', (1024, 1024)), ('tongue_roughness', (1024, 1024)), ('wingbone_basecolor', (1024, 1024)), ('wingbone_normal', (1024, 1024)), ('wingbone_roughness', (1024, 1024))] (blend uses 34) |
| PASS | has a skeleton | 93 bones |
| PASS | deform bones only | yes |
| PASS | all skinned meshes present | 15 |
| PASS | rest geometry identical | max offset 0.011 mm |
| PASS | clip Idle matches the blend | p99 0.01 mm, max 0.01 mm (DRG_horns, frame 96); length 96/96 frames |
| PASS | clip Walk matches the blend | p99 0.00 mm, max 0.01 mm (DRG_horns, frame 32); length 32/32 frames |
| PASS | clip Run matches the blend | p99 0.00 mm, max 0.01 mm (DRG_horns, frame 12); length 16/16 frames |
| PASS | clip Jump matches the blend | p99 0.01 mm, max 0.01 mm (DRG_horns, frame 11); length 56/56 frames |
| PASS | clip Fly matches the blend | p99 0.01 mm, max 0.01 mm (DRG_horns, frame 12); length 24/24 frames |
| PASS | clip Sit matches the blend | p99 0.01 mm, max 0.01 mm (DRG_horns, frame 19); length 96/96 frames |
| PASS | clip Curious matches the blend | p99 0.01 mm, max 0.01 mm (DRG_horns, frame 36); length 72/72 frames |
| PASS | clip WingFold matches the blend | p99 0.01 mm, max 0.01 mm (DRG_horns, frame 72); length 72/72 frames |

## Re-imported FBX

| Result | Check | Detail |
|---|---|---|
| PASS | FBX size | 18.1 MB |
| PASS | textures present, 2K or smaller | [('body_basecolor', (2048, 2048)), ('body_normal', (2048, 2048)), ('body_roughness', (2048, 2048)), ('eye_basecolor', (2048, 2048)), ('eye_emission', (2048, 2048)), ('eye_normal', (2048, 2048)), ('eye_roughness', (2048, 2048)), ('horn_basecolor', (1024, 1024)), ('horn_normal', (1024, 1024)), ('horn_roughness', (1024, 1024)), ('lash_basecolor', (1024, 1024)), ('lash_normal', (1024, 1024)), ('lash_roughness', (1024, 1024)), ('lid_basecolor', (1024, 1024)), ('lid_normal', (1024, 1024)), ('lid_roughness', (1024, 1024)), ('membrane_basecolor', (2048, 1024)), ('membrane_normal', (2048, 1024)), ('membrane_roughness', (2048, 1024)), ('plate_basecolor', (1024, 1024)), ('plate_normal', (1024, 1024)), ('plate_roughness', (1024, 1024)), ('scale_basecolor', (2048, 1024)), ('scale_normal', (2048, 1024)), ('scale_roughness', (2048, 1024)), ('spike_basecolor', (1024, 1024)), ('spike_normal', (1024, 1024)), ('spike_roughness', (1024, 1024)), ('tongue_basecolor', (1024, 1024)), ('tongue_normal', (1024, 1024)), ('tongue_roughness', (1024, 1024)), ('wingbone_basecolor', (1024, 1024)), ('wingbone_normal', (1024, 1024)), ('wingbone_roughness', (1024, 1024))] (blend uses 34) |
| PASS | has a skeleton | 93 bones |
| PASS | deform bones only | yes |
| PASS | all skinned meshes present | 15 |
| PASS | rest geometry identical | max offset 0.000 mm |
| PASS | clip Idle matches the blend | p99 0.01 mm, max 0.01 mm (DRG_horns, frame 96); length 96/96 frames |
| PASS | clip Walk matches the blend | p99 0.01 mm, max 0.01 mm (DRG_wings_bones, frame 24); length 32/32 frames |
| PASS | clip Run matches the blend | p99 0.01 mm, max 0.01 mm (DRG_wings_bones, frame 3); length 16/16 frames |
| PASS | clip Jump matches the blend | p99 0.01 mm, max 0.01 mm (DRG_wings_bones, frame 28); length 56/56 frames |
| PASS | clip Fly matches the blend | p99 0.01 mm, max 0.01 mm (DRG_wings_membrane, frame 18); length 24/24 frames |
| PASS | clip Sit matches the blend | p99 0.01 mm, max 0.01 mm (DRG_horns, frame 38); length 96/96 frames |
| PASS | clip Curious matches the blend | p99 0.01 mm, max 0.01 mm (DRG_horns, frame 54); length 72/72 frames |
| PASS | clip WingFold matches the blend | p99 0.01 mm, max 0.01 mm (DRG_wings_bones, frame 28); length 72/72 frames |
