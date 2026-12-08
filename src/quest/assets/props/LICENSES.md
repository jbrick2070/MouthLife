# MouthLife Quest street props: provenance and licences

The files in this folder are **generated geometry and colours** (positions, normals, vertex colours,
an optional banner mask and triangle indices) in MouthLife's own compact format (`MLP1`, see
`scripts/quest/convertProps.mjs`). They contain no model weights, no textures and no third-party
artwork. Each was converted from a game-ready GLB made on the project's own PC with ComfyUI: a
concept picture from Z-Image-Turbo, background removal with BiRefNet, then image-to-3D with TRELLIS.2
(DINOv3 image conditioning), remeshed, decimated and vertex-coloured in Blender.

**Cleared by the owner, 2026-12-06** (shipping the TRELLIS.2/DINOv3-made models).

## Files

Converter: `scripts/quest/convertProps.mjs`, `CONVERTER_VERSION` 1 for every file below.

| Compact file | Source GLB | Source GLB SHA-256 | Concept and seed |
|---|---|---|---|
| `kerb_lamp.mlp` | `kerb_lamp.glb` | `11d6e48268256ea3cf0a870b7cbcad9b1d9d18d2909c4e0a794066951f72cf89` | `concept_lamp_s31 (batch 2; the lamp body below y = 1.215 m)` |
| `kerb_lamp_bulb.mlp` | `kerb_lamp_bulb.glb` | `dfd3344106c2f9b9ba463a20cd47876714db50847a1294c2ba44827a71bcb219` | `concept_lamp_s31 (batch 2; the bulb above y = 1.215 m)` |
| `district_gate.mlp` | `district_gate.glb` | `c22f47b5ad5146342c168fdd4272ab53a1e7cefae14c5095660117956b0ed091` | `concept_gate_s31 (batch 2)` |
| `sugar_cubes.mlp` | `sugar_cubes.glb` | `8b2bfa1d68996f43576560942742e2ec1ef2431c356c6ff9dd2461f1aaf4a634` | `concept_sugar_s33 (batch 2)` |
| `wrapped_sweet.mlp` | `wrapped_sweet.glb` | `9a4a99ef73bcbd21457cbbe1329282b501f6ab3c8e69854e4571598a603224bf` | `concept_sweet_s33 (batch 2)` |
| `toronto_watertower.mlp` | `toronto_watertower.glb` | `c8265c2d3bf69c7b1caddbba349ad58c72ae9200e181c65209eea74016447877` | `concept_watertower2_s22 (batch 1)` |
| `tokyo_vending.mlp` | `tokyo_vending.glb` | `3459f43a930a56b30bbd53c5adfd1a0565a577670c4964a56c10c7737bd54af6` | `concept_tokyo_s31 (batch 2)` |
| `neworleans_riverboat.mlp` | `neworleans_riverboat.glb` | `b2f6b39a6cf501b62cc8f660f7e6d794564a85a8898ae3cc6c2d95279800a104` | `concept_neworleans_s31 (batch 2)` |
| `accra_canoe.mlp` | `accra_canoe.glb` | `035f6fa9a2c53859817c80adb2a0c77e20167a4bd5b6c98035b5f3cb7d228117` | `concept_accra2_s42 (batch 2, the replacement canoe)` |
| `aurora_satellite.mlp` | `aurora_satellite.glb` | `76bed7af2dd425beac339e15ced2132c02aa40d7b501cb1070681d0c976588a7` | `concept_aurora_s32 (batch 2)` |

## Models used at generation time (none of them ship)

| Role | Model | Licence | Source |
|---|---|---|---|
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

Each file above was made with that revision of DINOv3. Cleared by the owner, 2026-12-06.
