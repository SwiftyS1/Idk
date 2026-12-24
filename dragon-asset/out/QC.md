# Dragon QC report

Source: `d4.blend`. **197 checks passed, 1 failed.**

Made by `src/validate.py`. The GLB and FBX were re-imported into Blender and their posed vertices compared with the .blend. Not covered: Unity, Unreal or Maya import, and how the poses look.

## Failures

- **Run: scales do not sink into the skin**: height lost worst 182% (limit 100%) = 9.4 mm at vertex 48078, frame 15; worst-frame p99 30% (limit 50%)

## Geometry

| Result | Check | Detail |
|---|---|---|
| PASS | DRG_body | 26880 faces, 1 part(s), quads 99.7%, open edges 0, >2-face edges 0, loose verts 0, flipped edges 0, zero-area faces 0, inward-facing parts 0 |
| PASS | body is one watertight surface | components 1, open edges 0, Euler 2 (2 = no holes or tunnels) |
| PASS | body quad share at least 95% | 99.68% {4: 26794, 3: 86} |
| PASS | DRG_body is left/right symmetric | p99 0.000 mm, max 0.00 mm (limit p99 1 mm) |
| PASS | DRG_brows | 1876 faces, 12 part(s), quads 86.8%, open edges 0, >2-face edges 0, loose verts 0, flipped edges 0, zero-area faces 0, inward-facing parts 0 |
| PASS | DRG_brows is left/right symmetric | p99 0.000 mm, max 0.00 mm (limit p99 1 mm) |
| PASS | DRG_claws | 7616 faces, 16 part(s), quads 88.2%, open edges 0, >2-face edges 0, loose verts 0, flipped edges 0, zero-area faces 0, inward-facing parts 0 |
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
| PASS | DRG_scales | 50054 faces, 2072 part(s), quads 100.0%, open edges 40592, >2-face edges 0, loose verts 0, flipped edges 0, zero-area faces 0, inward-facing parts 0 |
| INFO | DRG_scales symmetry | p50 0.00 mm, p99 0.0 mm |
| PASS | DRG_spikes | 7216 faces, 48 part(s), quads 83.0%, open edges 0, >2-face edges 0, loose verts 0, flipped edges 0, zero-area faces 0, inward-facing parts 0 |
| PASS | DRG_spikes is left/right symmetric | p99 0.000 mm, max 0.00 mm (limit p99 1 mm) |
| PASS | DRG_tailtip | 1300 faces, 1 part(s), quads 100.0%, open edges 0, >2-face edges 0, loose verts 0, flipped edges 0, zero-area faces 0, inward-facing parts 0 |
| PASS | DRG_tailtip is left/right symmetric | p99 0.000 mm, max 0.00 mm (limit p99 1 mm) |
| PASS | DRG_tongue | 238 faces, 1 part(s), quads 88.2%, open edges 0, >2-face edges 0, loose verts 0, flipped edges 0, zero-area faces 0, inward-facing parts 0 |
| PASS | DRG_tongue is left/right symmetric | p99 0.000 mm, max 0.00 mm (limit p99 1 mm) |
| PASS | DRG_wings_bones | 2640 faces, 14 part(s), quads 89.7%, open edges 0, >2-face edges 0, loose verts 0, flipped edges 0, zero-area faces 0, inward-facing parts 0 |
| PASS | DRG_wings_bones is left/right symmetric | p99 0.000 mm, max 0.00 mm (limit p99 1 mm) |
| PASS | DRG_wings_membrane | 2588 faces, 2 part(s), quads 95.4%, open edges 0, >2-face edges 0, loose verts 0, flipped edges 0, zero-area faces 0, inward-facing parts 0 |
| PASS | DRG_wings_membrane is left/right symmetric | p99 0.000 mm, max 0.00 mm (limit p99 1 mm) |
| INFO | total faces | 109868 |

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
| PASS | DRG_body has usable UVs | range 0.00..0.97, zero-area faces 1/26880 |
| PASS | body UVs do not overlap and stay inside 0-1 | overlap 0.00% of covered texels (limit 1%, shared border texels count), coverage 55% |
| PASS | DRG_body has Principled materials | ['Skin', 'MouthInterior'] |
| PASS | DRG_brows has usable UVs | range 0.00..1.00, zero-area faces 0/1876 |
| PASS | DRG_brows has Principled materials | ['Lash'] |
| PASS | DRG_claws has usable UVs | range 0.00..1.00, zero-area faces 0/7616 |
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
| PASS | DRG_scales has usable UVs | range 0.01..0.99, zero-area faces 0/50054 |
| PASS | DRG_scales has Principled materials | ['Scale'] |
| PASS | DRG_spikes has usable UVs | range 0.00..1.00, zero-area faces 0/7216 |
| PASS | DRG_spikes has Principled materials | ['Spike'] |
| PASS | DRG_tailtip has usable UVs | range 0.06..0.93, zero-area faces 0/1300 |
| PASS | DRG_tailtip has Principled materials | ['Spike'] |
| PASS | DRG_tongue has usable UVs | range 0.00..1.00, zero-area faces 0/238 |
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
| PASS | control CTRL-face["jaw_open"] = 1 moves geometry | 221 mm, mostly DRG_body |
| PASS | control wing_upper.L["fold"] = 1 moves geometry | 1528 mm, mostly DRG_wings_membrane |
| PASS | control wing_upper.R["fold"] = 1 moves geometry | 1528 mm, mostly DRG_wings_membrane |

## Animation deformation

| Result | Check | Detail |
|---|---|---|
| PASS | all contracted actions exist | 8/8, missing [] |
| INFO | proud height of armour at rest (90th percentile) | {'DRG_plates': '15.4 mm, 842 vertices judged', 'DRG_scales': '4.9 mm, 7864 vertices judged'} |
| PASS | Idle: edge lengths stay sane | body ratio p0.1 0.85, p1 0.93, p99 1.07, p99.9 1.15, max 1.29 |
| PASS | Idle: plates do not lift off the skin | extra lift worst 0.5 mm (limit 10) at vertex 1549, frame 78; worst-frame p99 0.5 mm (limit 6); 46 of 97 frames |
| PASS | Idle: plates do not sink into the skin | height lost worst 6% (limit 100%) = 0.6 mm at vertex 1880, frame 77; worst-frame p99 2% (limit 50%) |
| PASS | Idle: scales do not lift off the skin | extra lift worst 1.0 mm (limit 10) at vertex 192, frame 46; worst-frame p99 0.1 mm (limit 6); 46 of 97 frames |
| PASS | Idle: scales do not sink into the skin | height lost worst 19% (limit 100%) = 0.5 mm at vertex 32943, frame 21; worst-frame p99 3% (limit 50%) |
| PASS | Idle: loop closes | 0.00 mm gap over 96 frames |
| PASS | Idle: nothing sinks through the floor | lowest -0 mm on DRG_body, frame 72 (limit -60; the rest mesh reaches 0) |
| PASS | Walk: edge lengths stay sane | body ratio p0.1 0.52, p1 0.78, p99 1.22, p99.9 1.52, max 2.18 |
| PASS | Walk: plates do not lift off the skin | extra lift worst 2.5 mm (limit 10) at vertex 1598, frame 12; worst-frame p99 0.9 mm (limit 6); 23 of 33 frames |
| PASS | Walk: plates do not sink into the skin | height lost worst 9% (limit 100%) = 0.9 mm at vertex 1876, frame 9; worst-frame p99 2% (limit 50%) |
| PASS | Walk: scales do not lift off the skin | extra lift worst 7.1 mm (limit 10) at vertex 61470, frame 10; worst-frame p99 0.7 mm (limit 6); 23 of 33 frames |
| PASS | Walk: scales do not sink into the skin | height lost worst 69% (limit 100%) = 2.5 mm at vertex 43326, frame 12; worst-frame p99 15% (limit 50%) |
| PASS | Walk: loop closes | 0.00 mm gap over 32 frames |
| PASS | Walk: nothing sinks through the floor | lowest -0 mm on DRG_body, frame 24 (limit -60; the rest mesh reaches 0) |
| PASS | Run: edge lengths stay sane | body ratio p0.1 0.37, p1 0.68, p99 1.42, p99.9 2.04, max 3.50 |
| PASS | Run: plates do not lift off the skin | extra lift worst 9.5 mm (limit 10) at vertex 1410, frame 14; worst-frame p99 2.5 mm (limit 6); 17 of 17 frames |
| PASS | Run: plates do not sink into the skin | height lost worst 16% (limit 100%) = 2.3 mm at vertex 59, frame 6; worst-frame p99 7% (limit 50%) |
| PASS | Run: scales do not lift off the skin | extra lift worst 8.5 mm (limit 10) at vertex 47073, frame 12; worst-frame p99 2.0 mm (limit 6); 17 of 17 frames |
| FAIL | Run: scales do not sink into the skin | height lost worst 182% (limit 100%) = 9.4 mm at vertex 48078, frame 15; worst-frame p99 30% (limit 50%) |
| PASS | Run: loop closes | 0.00 mm gap over 16 frames |
| PASS | Run: nothing sinks through the floor | lowest -0 mm on DRG_body, frame 2 (limit -60; the rest mesh reaches 0) |
| PASS | Jump: edge lengths stay sane | body ratio p0.1 0.52, p1 0.81, p99 1.23, p99.9 1.62, max 2.45 |
| PASS | Jump: plates do not lift off the skin | extra lift worst 2.2 mm (limit 10) at vertex 1614, frame 13; worst-frame p99 1.3 mm (limit 6); 29 of 57 frames |
| PASS | Jump: plates do not sink into the skin | height lost worst 28% (limit 100%) = 3.9 mm at vertex 59, frame 18; worst-frame p99 12% (limit 50%) |
| PASS | Jump: scales do not lift off the skin | extra lift worst 7.4 mm (limit 10) at vertex 72147, frame 11; worst-frame p99 1.1 mm (limit 6); 29 of 57 frames |
| PASS | Jump: scales do not sink into the skin | height lost worst 96% (limit 100%) = 2.5 mm at vertex 39792, frame 16; worst-frame p99 17% (limit 50%) |
| INFO | Jump: start to end gap | 0.0 mm over 56 frames (not a loop) |
| PASS | Jump: nothing sinks through the floor | lowest -0 mm on DRG_body, frame 10 (limit -60; the rest mesh reaches 0) |
| PASS | Fly: edge lengths stay sane | body ratio p0.1 0.39, p1 0.71, p99 1.43, p99.9 2.18, max 3.18 |
| PASS | Fly: plates do not lift off the skin | extra lift worst 0.9 mm (limit 10) at vertex 1848, frame 7; worst-frame p99 0.4 mm (limit 6); 19 of 25 frames |
| PASS | Fly: plates do not sink into the skin | height lost worst 10% (limit 100%) = 1.4 mm at vertex 59, frame 5; worst-frame p99 3% (limit 50%) |
| PASS | Fly: scales do not lift off the skin | extra lift worst 4.1 mm (limit 10) at vertex 41028, frame 24; worst-frame p99 0.9 mm (limit 6); 19 of 25 frames |
| PASS | Fly: scales do not sink into the skin | height lost worst 86% (limit 100%) = 2.7 mm at vertex 180, frame 10; worst-frame p99 12% (limit 50%) |
| PASS | Fly: loop closes | 0.00 mm gap over 24 frames |
| PASS | Fly: nothing sinks through the floor | lowest 310 mm on DRG_claws, frame 4 (limit -60; the rest mesh reaches 0) |
| PASS | Sit: edge lengths stay sane | body ratio p0.1 0.32, p1 0.58, p99 1.52, p99.9 2.29, max 2.96 |
| PASS | Sit: plates do not lift off the skin | extra lift worst 2.6 mm (limit 10) at vertex 1835, frame 27; worst-frame p99 1.5 mm (limit 6); 43 of 97 frames |
| PASS | Sit: plates do not sink into the skin | height lost worst 14% (limit 100%) = 2.2 mm at vertex 1830, frame 26; worst-frame p99 12% (limit 50%) |
| PASS | Sit: scales do not lift off the skin | extra lift worst 9.0 mm (limit 10) at vertex 69120, frame 20; worst-frame p99 1.5 mm (limit 6); 43 of 97 frames |
| PASS | Sit: scales do not sink into the skin | height lost worst 74% (limit 100%) = 4.2 mm at vertex 192, frame 26; worst-frame p99 38% (limit 50%) |
| PASS | Sit: loop closes | 0.00 mm gap over 96 frames |
| PASS | Sit: nothing sinks through the floor | lowest -0 mm on DRG_body, frame 0 (limit -60; the rest mesh reaches 0) |
| PASS | Curious: edge lengths stay sane | body ratio p0.1 0.66, p1 0.87, p99 1.17, p99.9 1.50, max 2.71 |
| PASS | Curious: plates do not lift off the skin | extra lift worst 1.3 mm (limit 10) at vertex 55, frame 23; worst-frame p99 0.4 mm (limit 6); 32 of 73 frames |
| PASS | Curious: plates do not sink into the skin | height lost worst 7% (limit 100%) = 0.7 mm at vertex 1880, frame 23; worst-frame p99 3% (limit 50%) |
| PASS | Curious: scales do not lift off the skin | extra lift worst 7.7 mm (limit 10) at vertex 2403, frame 26; worst-frame p99 0.6 mm (limit 6); 32 of 73 frames |
| PASS | Curious: scales do not sink into the skin | height lost worst 54% (limit 100%) = 2.2 mm at vertex 2310, frame 34; worst-frame p99 8% (limit 50%) |
| INFO | Curious: start to end gap | 0.0 mm over 72 frames (not a loop) |
| PASS | Curious: nothing sinks through the floor | lowest -0 mm on DRG_body, frame 28 (limit -60; the rest mesh reaches 0) |
| PASS | WingFold: edge lengths stay sane | body ratio p0.1 0.82, p1 0.93, p99 1.09, p99.9 1.26, max 1.69 |
| PASS | WingFold: plates do not lift off the skin | extra lift worst 0.5 mm (limit 10) at vertex 63, frame 32; worst-frame p99 0.3 mm (limit 6); 43 of 73 frames |
| PASS | WingFold: plates do not sink into the skin | height lost worst 4% (limit 100%) = 0.4 mm at vertex 1876, frame 19; worst-frame p99 2% (limit 50%) |
| PASS | WingFold: scales do not lift off the skin | extra lift worst 1.8 mm (limit 10) at vertex 39591, frame 26; worst-frame p99 0.1 mm (limit 6); 43 of 73 frames |
| PASS | WingFold: scales do not sink into the skin | height lost worst 56% (limit 100%) = 1.5 mm at vertex 32985, frame 40; worst-frame p99 4% (limit 50%) |
| INFO | WingFold: start to end gap | 0.0 mm over 72 frames (not a loop) |
| PASS | WingFold: nothing sinks through the floor | lowest -0 mm on DRG_body, frame 70 (limit -60; the rest mesh reaches 0) |

## Re-imported GLB

| Result | Check | Detail |
|---|---|---|
| PASS | GLB size | 17.5 MB |
| PASS | no required glTF extensions | none |
| PASS | textures are PNG or JPEG | 34 images |
| INFO | optional extensions | ['KHR_materials_clearcoat', 'KHR_materials_transmission', 'KHR_materials_specular', 'KHR_materials_ior', 'KHR_materials_sheen'] |
| PASS | textures present, 2K or smaller | [('body_basecolor', (2048, 2048)), ('body_normal', (2048, 2048)), ('body_roughness', (2048, 2048)), ('eye_basecolor', (2048, 2048)), ('eye_emission', (2048, 2048)), ('eye_normal', (2048, 2048)), ('eye_roughness', (2048, 2048)), ('horn_basecolor', (1024, 1024)), ('horn_normal', (1024, 1024)), ('horn_roughness', (1024, 1024)), ('lash_basecolor', (1024, 1024)), ('lash_normal', (1024, 1024)), ('lash_roughness', (1024, 1024)), ('lid_basecolor', (1024, 1024)), ('lid_normal', (1024, 1024)), ('lid_roughness', (1024, 1024)), ('membrane_basecolor', (2048, 1024)), ('membrane_normal', (2048, 1024)), ('membrane_roughness', (2048, 1024)), ('plate_basecolor', (1024, 1024)), ('plate_normal', (1024, 1024)), ('plate_roughness', (1024, 1024)), ('scale_basecolor', (2048, 1024)), ('scale_normal', (2048, 1024)), ('scale_roughness', (2048, 1024)), ('spike_basecolor', (1024, 1024)), ('spike_normal', (1024, 1024)), ('spike_roughness', (1024, 1024)), ('tongue_basecolor', (1024, 1024)), ('tongue_normal', (1024, 1024)), ('tongue_roughness', (1024, 1024)), ('wingbone_basecolor', (1024, 1024)), ('wingbone_normal', (1024, 1024)), ('wingbone_roughness', (1024, 1024))] (blend uses 34) |
| PASS | has a skeleton | 95 bones |
| PASS | deform bones only | yes |
| PASS | all skinned meshes present | 15 |
| PASS | rest geometry identical | max offset 0.011 mm |
| PASS | clip Idle matches the blend | p99 0.00 mm, max 0.01 mm (DRG_horns, frame 38); length 96/96 frames |
| PASS | clip Walk matches the blend | p99 0.00 mm, max 0.01 mm (DRG_horns, frame 32); length 32/32 frames |
| PASS | clip Run matches the blend | p99 0.00 mm, max 0.01 mm (DRG_horns, frame 12); length 16/16 frames |
| PASS | clip Jump matches the blend | p99 0.01 mm, max 0.01 mm (DRG_horns, frame 11); length 56/56 frames |
| PASS | clip Fly matches the blend | p99 0.01 mm, max 0.01 mm (DRG_horns, frame 9); length 24/24 frames |
| PASS | clip Sit matches the blend | p99 0.01 mm, max 0.01 mm (DRG_horns, frame 19); length 96/96 frames |
| PASS | clip Curious matches the blend | p99 0.00 mm, max 0.01 mm (DRG_horns, frame 54); length 72/72 frames |
| PASS | clip WingFold matches the blend | p99 0.00 mm, max 0.01 mm (DRG_horns, frame 28); length 72/72 frames |

## Re-imported FBX

| Result | Check | Detail |
|---|---|---|
| PASS | FBX size | 19.4 MB |
| PASS | textures present, 2K or smaller | [('body_basecolor', (2048, 2048)), ('body_normal', (2048, 2048)), ('body_roughness', (2048, 2048)), ('eye_basecolor', (2048, 2048)), ('eye_emission', (2048, 2048)), ('eye_normal', (2048, 2048)), ('eye_roughness', (2048, 2048)), ('horn_basecolor', (1024, 1024)), ('horn_normal', (1024, 1024)), ('horn_roughness', (1024, 1024)), ('lash_basecolor', (1024, 1024)), ('lash_normal', (1024, 1024)), ('lash_roughness', (1024, 1024)), ('lid_basecolor', (1024, 1024)), ('lid_normal', (1024, 1024)), ('lid_roughness', (1024, 1024)), ('membrane_basecolor', (2048, 1024)), ('membrane_normal', (2048, 1024)), ('membrane_roughness', (2048, 1024)), ('plate_basecolor', (1024, 1024)), ('plate_normal', (1024, 1024)), ('plate_roughness', (1024, 1024)), ('scale_basecolor', (2048, 1024)), ('scale_normal', (2048, 1024)), ('scale_roughness', (2048, 1024)), ('spike_basecolor', (1024, 1024)), ('spike_normal', (1024, 1024)), ('spike_roughness', (1024, 1024)), ('tongue_basecolor', (1024, 1024)), ('tongue_normal', (1024, 1024)), ('tongue_roughness', (1024, 1024)), ('wingbone_basecolor', (1024, 1024)), ('wingbone_normal', (1024, 1024)), ('wingbone_roughness', (1024, 1024))] (blend uses 34) |
| PASS | has a skeleton | 95 bones |
| PASS | deform bones only | yes |
| PASS | all skinned meshes present | 15 |
| PASS | rest geometry identical | max offset 0.000 mm |
| PASS | clip Idle matches the blend | p99 0.00 mm, max 0.01 mm (DRG_horns, frame 38); length 96/96 frames |
| PASS | clip Walk matches the blend | p99 0.01 mm, max 0.01 mm (DRG_wings_bones, frame 12); length 32/32 frames |
| PASS | clip Run matches the blend | p99 0.01 mm, max 0.01 mm (DRG_wings_bones, frame 16); length 16/16 frames |
| PASS | clip Jump matches the blend | p99 0.01 mm, max 0.02 mm (DRG_wings_bones, frame 28); length 56/56 frames |
| PASS | clip Fly matches the blend | p99 0.02 mm, max 0.03 mm (DRG_wings_bones, frame 24); length 24/24 frames |
| PASS | clip Sit matches the blend | p99 0.01 mm, max 0.01 mm (DRG_horns, frame 19); length 96/96 frames |
| PASS | clip Curious matches the blend | p99 0.00 mm, max 0.01 mm (DRG_ears_bones, frame 54); length 72/72 frames |
| PASS | clip WingFold matches the blend | p99 0.01 mm, max 0.01 mm (DRG_wings_bones, frame 28); length 72/72 frames |
