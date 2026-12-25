# MouthLife Quest street props: provenance and licences

The files in `src/quest/assets/props/` are **generated geometry and colours** (positions, normals, vertex colours,
optional UVs, an optional banner mask and triangle indices) in MouthLife's own compact format (`MLP1`,
see `scripts/quest/convertProps.mjs`), plus a generated base-colour picture (`.webp`) for each textured
prop. They contain no model weights and no third-party artwork. The sugar cubes and the wrapped sweet were converted from game-ready GLBs made on the project's own PC with ComfyUI: a
concept picture from Z-Image-Turbo, background removal with BiRefNet, then image-to-3D with TRELLIS.2
(DINOv3 image conditioning), remeshed, decimated and vertex-coloured in Blender. The five landmarks were
made with Meshy (see "The textured landmarks" below), and so were the kerb lamp, its bulb and the
district gate (see "The Meshy street kit" below).

**Cleared by the owner, 2026-12-06** (shipping the TRELLIS.2/DINOv3-made models).
**Cleared by the owner, 2026-12-11** (rebuilding the props at higher quality with ComfyUI or other local
3D generators).
**Cleared by the owner, 2026-12-11** (paid 3D services for high-quality Quest models: the owner's own
Meshy Pro account, below).

## Files

Converter: `scripts/quest/convertProps.mjs`. `CONVERTER_VERSION` 1 for `sugar_cubes.mlp` and
`wrapped_sweet.mlp`, 2 for every other file.

| Compact file | Source GLB | Source GLB SHA-256 | Concept and seed |
|---|---|---|---|
| `kerb_lamp.mlp` | `kerb_lamp.glb` | `0c4c1cdf0c511aadb6e47236b754603e2a4c0c5bf0a446e69d20673402936305` | Meshy tasks `01a26806-3661-706a-aa3f-e7605f87b343` + remesh `01a2682c-fe0a-71bd-b814-4b24ee397eb6` from `concept_lamp_s31` (batch 2; the lamp body below y = 1.222 m; see below) |
| `kerb_lamp_bulb.mlp` | `kerb_lamp_bulb.glb` | `bd3f6f7c0afda5737585b7d51a196f49b54dc428d69b908479e67b0973a8a065` | Meshy tasks `01a26806-3661-706a-aa3f-e7605f87b343` + remesh `01a2682c-fe0a-71bd-b814-4b24ee397eb6` from `concept_lamp_s31` (batch 2; the bulb above y = 1.222 m; see below) |
| `district_gate.mlp` | `district_gate.glb` | `a3f6bbf915b7f01aa004a99e0af57742b0ca547147617c3e96fc8f9711e0da9e` | Meshy task `01a26806-3c06-7212-b611-a52479a608b7` from `concept_gate_s31` (batch 2; see below). Replaced on 2026-12-25: today's gate is in [`../vr-assets.md`](../vr-assets.md) |
| `sugar_cubes.mlp` | `sugar_cubes.glb` | `8b2bfa1d68996f43576560942742e2ec1ef2431c356c6ff9dd2461f1aaf4a634` | `concept_sugar_s33 (batch 2)` |
| `wrapped_sweet.mlp` | `wrapped_sweet.glb` | `9a4a99ef73bcbd21457cbbe1329282b501f6ab3c8e69854e4571598a603224bf` | `concept_sweet_s33 (batch 2)` |
| `toronto_watertower.mlp`, `toronto_watertower.webp` | `toronto_watertower.glb` (textured) | `0ea45de4f0c238085a1ac551a70235ab935a46f58941e0b9f494dca44f15ef4a` | Meshy task `01a268cd-9f33-7523-8750-564e03b86c3d` (see below) |
| `tokyo_vending.mlp`, `tokyo_vending.webp` | `tokyo_vending.glb` (textured) | `9c6cf2d52e227d16c67420aa2625a961d663502afec81ba60215ef3961bd5c86` | Meshy task `01a267f4-c8d6-7330-86af-5c5f12bad43e` (see below) |
| `neworleans_riverboat.mlp`, `neworleans_riverboat.webp` | `neworleans_riverboat.glb` (textured) | `3beba7938972f720c574f4bf6d836e514f9ab2427b7a02cf8694077a22cd9cb5` | Meshy task `01a267f8-04cb-7669-a4de-0761d1d9cbc2` (see below) |
| `accra_canoe.mlp`, `accra_canoe.webp` | `accra_canoe.glb` (textured) | `c5fb74876f9fb1271ff75c7ffe2315ed8f6d648071d0c231559661e2d6940785` | Meshy task `01a267f8-0af6-7537-909f-78b87bba9acc` (see below) |
| `aurora_satellite.mlp`, `aurora_satellite.webp` | `aurora_satellite.glb` (textured) | `a8063073a48fb4647d4bb2e31a8b74bffb7992617aa53690632995fac82bf6de` | Meshy task `01a267f8-1b42-7699-8b19-3b7904bc1117` (see below) |

### The textured landmarks (Meshy, 2026-12-11)

Each landmark was generated on the owner's own **Meshy Pro** account through Meshy's API (`meshy-cli`
1.1.1), image to 3D with `--ai-model meshy-7.5 --should-remesh --topology triangle --target-polycount
20000 --texture-model meshy-7 --texture-resolution 4k`, one task each (30 credits each; Toronto was
rebuilt taller the same day, a sixth task, 180 in all),
from a concept picture made with Gemini image generation through the Antigravity CLI (`agy`):

- Tokyo: "a cute pink Japanese drink vending machine, 3D game prop, white background."
- The other four used one shared style line ("High-detail stylized 3D render, glossy toy-like but rich
  in surface detail ... pure plain white background ... no text, no letters, no logos, no brands,
  friendly for all ages. Any stars must be five-pointed. Make every thin part chunky and thick so it
  can be built as a 3D model.") after a subject line: a tall classic water tower whose tank is a giant
  toothpaste tube with red and blue bands, a green ribbed cap and a crimped tail, resting on a round
  railed platform on long steel truss legs with several levels of cross-bracing and a ladder, about
  1.7 times as tall as the tube is long (Toronto; its first build, a squat tower, was replaced); a paddle-wheel riverboat with
  a white two-deck cabin and two red smokestacks topped with mint bristle tufts (New Orleans); a
  Ghanaian Ga/Fante style fishing canoe painted in bands of red, yellow, green and blue with a
  toothbrush-shaped paddle (Accra); a round white satellite mascot with a happy face, blue solar wings
  and a toothbrush antenna (Aurora).

Blender 5.2 (`blender_hq2.py`) then kept only the base-colour picture, scaled each model uniformly to
fit its footprint (`fit`: Toronto 2.92 x 3.80 half-widths, 12 m tall (it fills the 3.80 and stands 11.38 m); Tokyo 2.126 x 1.521, 6.5 m; New
Orleans 5 x 3.25, 9.22 m; Accra 5 x 1.35, 3.11 m; Aurora 4 x 2.36, 6.96 m), turned Toronto 90 degrees
about +y, put the origin at the foot, pushed the picture's edges into its empty texels and downscaled
it (2048 px for Tokyo, which carries lettering; 1024 px for the other four). The converter writes the
picture as WebP (`cwebp -q 88 -m 6 -sharp_yuv -metadata none`). WebP SHA-256:

| Picture | SHA-256 |
|---|---|
| `toronto_watertower.webp` | `0f03c42b7a8d2d7d3f5d26bbee34b9b523c73c89d1f97f959f566b967c1affb7` |
| `tokyo_vending.webp` | `9d56e24be566393033e24aae0982da053679783c16537e7342e4521437e76e8c` |
| `neworleans_riverboat.webp` | `cfead5c9a7af3907c0bae01ceae9130a4451f12f0b139158b1e282a9f56bcc44` |
| `accra_canoe.webp` | `e167e55362e2a3346113a08dbfe684bf8b9a84fca8bdda1c32ed5b5fd625d9e2` |
| `aurora_satellite.webp` | `8c027f146ca40220470340ad27c2dffdcd1ca3d289e0966838ecb5a831f640a0` |

The source GLBs, Meshy's raw downloads, the Blender script and its settings are kept on the generating
PC (`C:\tmp\mouthlife-3d\direct\<name>\`; the rebuilt Toronto in `direct\toronto2\`).

**Terms (Meshy Terms of Use, read 2026-12-11).** On a paid plan the customer owns the output (section
3.2); Pro is listed as "private and customer owned", with no attribution required. Notes for the owner:
Meshy asks users not to remove identifiers it adds to output (section 2.4), and the converter keeps only
geometry, colours, UVs and the picture's pixels, so any metadata in the GLB does not reach these files;
Meshy may use non-Enterprise user content to train its models unless the user opts out by writing to
its support address (section 2.9); posts to Meshy's community become CC0 (section 3.3), so these models
should not be posted there. Meshy deletes API output after 3 days, so the downloads above are the only
copies.

### The Meshy street kit (2026-12-11)

The kerb lamp (with its bulb) and the district gate were regenerated on the same Meshy Pro account
from the batch-2 Z-Image concept pictures (`mouthlife_concept_lamp_s31.png`,
`mouthlife_concept_gate_s31.png`): image to 3D with `meshy-7.5`, remeshed to triangles (lamp 3,000,
gate 6,000) with a 2k `meshy-7` texture; the lamp was then remeshed by Meshy to 700 triangles. Blender
5.2 (`kit_bake.py`) baked the texture into vertex colours (no picture ships), scaled each to its old
footprint (lamp 0.22 m half-width, 1.7 m tall before its bulb was shrunk; gate 1.852 x 0.574 m half-widths, 3.745 m tall),
decimated the gate to 2,500 triangles, cut the lamp at y = 1.222 m into body and bulb, shrank the
bulb to 85 % about its base (the first bulb's size, so its halo shows as before) and painted the
bulb one near-white colour so its instance colour (unlit slate, lit gold) shows. Lamp, gate and kit
settings are kept on the generating PC (`C:\tmp\mouthlife-3d\kit\`). The sugar cubes and the sweet
were also regenerated but not shipped (the TRELLIS ones read as well at their size, within budget).
4 image-to-3D tasks (120 credits) and 1 remesh. The same terms notes as the landmarks apply.

## Models used at generation time (none of them ship)

| Role | Model | Licence | Source |
|---|---|---|---|
| Landmarks: image to 3D and texture | Meshy 7.5 (`meshy-7.5`, texture `meshy-7`) | Meshy Terms of Use, Pro plan: output owned by the customer | https://www.meshy.ai (API, owner's own account) |
| Landmarks: concept pictures | Gemini image generation via the Antigravity CLI (`agy`) | Google terms; cleared for shipped art by the owner | run on the project's Mac |
| Image to 3D (flow transformer, shape and texture VAEs) | TRELLIS.2 | MIT | Comfy-Org repack https://huggingface.co/Comfy-Org/TRELLIS.2 of https://huggingface.co/microsoft/TRELLIS.2-4B |
| TRELLIS.2's image encoder | DINOv3 ViT-L/16 (`dino_v3_vit_l.safetensors`) | Meta DINOv3 License | from https://huggingface.co/facebook/dinov3-vitl16-pretrain-lvd1689m via the Comfy-Org repack; licence https://ai.meta.com/resources/models-and-libraries/dinov3-license |
| Background removal | BiRefNet | MIT | https://huggingface.co/Comfy-Org/BiRefNet (from https://github.com/ZhengPeng7/BiRefNet) |
| Concept pictures | Z-Image-Turbo | Apache-2.0 | https://huggingface.co/Comfy-Org/z_image_turbo (from https://huggingface.co/Tongyi-MAI/Z-Image-Turbo) |
| Z-Image's text encoder | Qwen3-4B (`qwen_3_4b.safetensors`) | Apache-2.0 | same repo, `split_files/text_encoders/` (from https://huggingface.co/Qwen/Qwen3-4B) |
| Z-Image's VAE | FLUX.1 autoencoder (`ae.safetensors`) | Apache-2.0 | same repo, `split_files/vae/` |

### DINOv3 licence revision

DINOv3 ran only as a tool on the generating PC; no DINOv3 weights or code ship in these files. The
licence that applies to the weights is the one on their model card (`license: other`,
`license_name: dinov3-license`): the weights' repository at revision
`ea8dc2863c51be0a264bab82070e3e8836b02d51` (2025-08-19). Meta publishes the licence text as
`LICENSE.md` in https://github.com/facebookresearch/dinov3; the revision cited here is commit
`ffb4bb89c6558ca3244655c25a3955d01788b732` (2025-08-19, its latest change when checked on 2026-12-08).

`sugar_cubes.mlp` and `wrapped_sweet.mlp` (the two TRELLIS files still shipped) were made with that revision of DINOv3. Cleared by the owner, 2026-12-06.
