# Apple app 3D models

Models drawn by the iPhone, iPad and Mac app only (the VR edition keeps its own in `src/quest/assets/`).
Each was made from a reference picture by Gemini through agy (allowed for shipped art, owner 2026-12-06),
turned into 3D by Meshy (owner's Meshy Pro plan: commercial, private licence), then cut down and
re-baked in Blender with StageForge's `finish_prop.py` and written as USDZ.

| File | What | Meshy task | Triangles | SHA-256 |
|---|---|---|---|---|
| `hydra1.usdz` | HYDRA-1, version 3: floss pick, purple rinse tank; owner's paint job 46 (navy top, teal body, azure flash, orange stripe) painted in Blender over Meshy's panel lines; the waist stripe widened and a stripe added from it over the nose and tail (2026-12-18, after Fable's look at the camera; `scripts/apple-models/hydra-stripe`); 2048 colour and normal maps baked from the raw model | `01a28774-cfdf-77ed-8e37-a7d265c74497` (image-to-3d, meshy-7.5, texture meshy-7 2k) | 16,000 | `c879aed91ae1c86fc4b7956b7426f851b9d31ac47d0992ec5e1286e72462f580` |
| `germ.usdz` | The plaque germ as a wheel with a face (it rolls as it moves); 1024 colour and normal maps | `01a28794-ef25-7589-b214-0bcd50cec502` (image-to-3d, meshy-7.5, texture meshy-7 2k) | 4,000 | `d918063929243ba725ae935b3c40e45dbe45dd36066804ceefd1870f70130587` |
| `sugar.usdz` | Sugar crystal cluster, tinted a little toward each city's sugar colour; 1024 maps | `01a28794-ef2a-7590-9950-596e6883dd05` (same settings) | 3,000 | `8f6eb22ac32c94a30b9625f896fe7474618d21286d5acab861c11049619d77c0` |
| `colony.usdz` | Restored good-bacteria colony: a mint and pearl crystal flower; 1024 maps | `01a28794-ef29-7244-b619-77f553c87179` (same settings) | 3,000 | `4e8d9cf6b0b8f49d068ae1dd5dcccfcfd5129acce77623e323a28b8774996d75` |

`earth_map.webp` (the globe's map) is made from Natural Earth's 1:110m land, public domain (naturalearthdata.com), by
`scripts/web-models/buildEarthMap.mjs`; the web edition has the same bytes.

`earth.jpg` (the Earth under Station Aurora's ending, an invented coast) is a picture by Gemini through agy,
2026-12-18 (allowed for shipped art, owner 2026-12-06); the web edition has the same one as `src/assets/models/earth.webp`.

Full-size Meshy originals and the reference pictures of HYDRA-1 versions 1 to 3 (90 credits in all) and of
the three stage sprites (30 credits each, 90 in all), all 2026-12-17, are on iDream in
`C:\tmp\mouthlife-3d\meshy-raw-2026-12-17\` (`hydra1`, `germ`, `sugar`, `colony`) with their checksums.

`sky/*.webp` (the painted evening behind each city's stage) are the web edition's `src/assets/models/sky/` strips,
byte for byte, made 2026-12-25 by this repository's own code (`scripts/web-models/sky/`), which computes every
pixel: no outside picture or model.

`teeth/`, `stage/` and `tools/` hold the web edition's own files, byte for byte (`docs/graphics-refresh.md`; a test
compares them). Their Meshy tasks are listed in `docs/vr-assets.md` (`tooth_*`, `toothbrush`, `floss_pick`; the same Pro plan).

`samples/` (the opening's hardness line-up) holds byte copies of the VR edition's `vr_sample_{gold,iron,quartz}.{mlp,webp}`;
their Meshy tasks and checksums are in `docs/vr-assets.md`. `globe/home_earth*.webp` (Home's painted Earth) and `intro/dying_star.webp` are the web edition's, the star cut from the
prologue's own painted sky (code-painted, no paid generation). The crystal, the diamond and the gem's pictures are code.
