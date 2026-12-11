# MouthLife Quest props from ComfyUI + TRELLIS.2: trial report (2026-12-06)

> **Batch 2 (game-path props, vertex colours + matcap) is at the end of this file:** see "Batch 2" below and `batch2/game/`.

**Result:** the pipeline works. All four props, (a) to (d), were made as Quest-budget GLBs. They are clean,
single-mesh, single-material, 1024² textured and at real scale, and they load in three.js r174, the Quest
app's version. The props look good enough for a stylised VR game at knee-to-building scale. For character
and landmark pieces they look clearly better than primitive-built procedural shapes. Notes and caveats are
below.

Where it ran: the owner's RTX 5080 laptop (iDream), as the coordinator asked. The Mac/MPS attempt was stopped
before any generation ran (see "Mac leftovers").

Contact sheet: `previews/threejs_r174_all_props.png`. It shows the four props, a knee-scale group and a
true-scale lineup with a 1.7 m pole, all rendered by three.js r174 GLTFLoader.

## Files (all under this folder)

| Folder | What |
|---|---|
| `concepts/concept_<prop>_s<seed>.png` | Z-Image-Turbo concept images, 1024². The ones used: germ_s12, biofilm_s11, floss_s11, watertower2_s22. Others are alternates. |
| `concepts/<prop>_cond_00001_.png` | The background-removed, cropped image that TRELLIS.2 actually saw |
| `glb_raw/<prop>_raw200k_00001_.glb` | "Raw" TRELLIS.2 surface: remeshed to a single shell, cut to 200k tris, vertex colours, model space (unit cube). About 4.8 MB each. |
| `glb_comfy_quest/<prop>_quest_00001_.glb` | Comfy's own Quest-budget output: decimated, UV-unwrapped, voxel-baked 1024² PNG texture, model space |
| `glb_quest/<prop>_quest.glb` | **Final game-ready GLBs.** Blender-cleaned, metres, Y-up, centred on X/Z, base on y=0, 1024² JPEG base colour, metallic 0, roughness 0.85 |
| `textures/<prop>_basecolor_00001_.png` | Baked 1024² base-colour atlas, lossless |
| `previews/<prop>_quest_preview.png` | Blender Workbench, 3 views of the final GLB |
| `previews/germ_raw_preview.png` | Same views of the 200k raw germ, to compare with the 3k version (they look almost identical) |
| `previews/<prop>_comfyrender_00001_.png` | Comfy RenderMesh auto front view (less useful) |
| `previews/threejs_r174_all_props.png` | three.js r174 render of all final GLBs (the contact sheet) |
| `workflows/*.api.json` | Exact API-format workflows submitted to ComfyUI |
| `scripts/comfy_run.py` | Stdlib-only driver: builds the workflows, uses /upload/image, /prompt, /history and /view |
| `scripts/blender_quest.py`, `scripts/blender_run.sh` | Blender 5.2 headless clean-up, scale, export and preview |
| `scripts/prompts.json` | The concept prompts |
| `threejs/index.html` | The three.js preview page. three r174 files were copied read-only from the quest checkout's node_modules. |
| `win/` | The Windows launch script, extra-model-paths YAML, hash and audit scripts used on the 5080 |
| `experiments/` | A failed colour-match variant of the biofilm (see quality notes) |
| `logs/` | ComfyUI logs, per-run outputs/timings, Blender stats, SHA-256 checks |

## Results per prop

Timings are ComfyUI wall-clock on the RTX 5080 Laptop (16 GB) for the whole graph. That covers background
removal, TRELLIS.2 structure, 512 shape, 1024 upsample and texture stages, remesh, decimate, unwrap, bake and
save. Blender clean-up, export and preview added about 15 to 20 s per prop. Each concept image took about 10 s
(29 s on the first, cold run).

| Prop | Concept | TRELLIS.2 + post time | Final tris | Verts (Blender, welded) | Texture | Final GLB | Real size (W × H × D) |
|---|---|---|---|---|---|---|---|
| (a) Strep germ | concept_germ_s12 | 77 s | **3,000** (budget 3,000) | 1,502 | 1024² JPEG (q90) | 144 KB | 1.27 × 0.50 × 0.54 m (knee-high, 0.5 m) |
| (b) Biofilm tower | concept_biofilm_s11 | 303 s | **5,000** | 2,502 | 1024² JPEG | 242 KB | 1.92 × 1.69 × 2.00 m (2 m across) |
| (c) Floss spool console | concept_floss_s11 | 244 s | **4,992** | 2,473 | 1024² JPEG | 269 KB | 0.25 × 0.19 × 0.22 m (dashboard detail) |
| (d) Toothpaste water tower | concept_watertower2_s22 | 46 s | **4,992** | 2,452 | 1024² JPEG | 244 KB | 5.85 × 12.00 × 7.61 m (12 m tall) |

- Each final GLB has one mesh and one material, with POSITION, NORMAL and TEXCOORD_0. Raw GLBs are about 200k
  tris with COLOR_0. All four loaded without errors in three.js r174 GLTFLoader.
- Time varies with surface complexity: the 1024 upsample stage scales with surface voxel count. The bubbly
  dome and the wound spool took about 4 to 5 minutes. The germ and the tower took about 1 minute. When I first
  checked, another app (`boo_sah_sah.exe`) was using the GPU at 97 %, so I waited until it was idle before
  starting. I didn't watch for contention during every run.
- The real sizes are my choice, set by one scale factor in `blender_run.sh`. Change TARGET_M/AXIS to re-size.

## Quality verdict (honest)

**Good enough? Yes, for stylised props at knee-to-building scale.**

What works:
- The silhouettes are smooth and readable, and 3k to 5k tris show no visible faceting. The 3k germ is almost
  identical to the 200k raw (compare `previews/germ_raw_preview.png` with `germ_quest_preview.png`).
- Details survive decimation and baking: the germ's eyes and smile, the biofilm's round windows, door and
  doorknob, the floss slot and thread, and the water tower's cross-bracing and ladder.
- Under three.js lighting like the game's, the colours come out bright and saturated, in keeping with the
  cockpit screenshots.
- Each prop is a single draw call with one 1024² texture and about 150 to 270 KB, which is Quest-friendly.
- The remesh step ("solid" mode) gave one watertight shell for every prop, with zero floating islands.
- This is far richer than hand-built procedural shapes. Doing the biofilm hut or the water tower by hand would
  take hours of modelling.

Weaknesses to know about:
1. **Colour drift.** TRELLIS.2 "de-lights" the concept and pushes pastels towards saturated mid-tones. The
   pastel yellow biofilm became orange-yellow, and the germ's lime/teal alternation became mostly green. It
   still looks good, but it isn't a faithful match. A Reinhard colour-transfer back to the concept made it
   duller, not better (`experiments/`). To fix this, tint in-engine or hand-touch the 1024² PNG in
   `textures/`.
2. **The shading is smooth, not flat.** The props are smooth-shaded with a 50° crease, which matches the
   game's rounded spheres. If you want hard flat facets, set flatShading in three.js.
3. **Thin parts.** The floss thread and the ladder rungs are a few cm thick at true scale. At a distance on
   Quest they will alias or shimmer. Thicken them, or drop them for the LOD.
4. **No rig and no parts.** The germ is one fused mesh. Animating it (wriggling the beads) would need either a
   simple bone rig in Blender or generating each bead separately. Procedural spheres are easier to animate.
5. **Small oddities.** The water tower's tube sits slightly tilted on its platform. The biofilm door is a little
   soft-edged. Output also varies between seeds, so expect to pick from 2 or 3 concepts per prop. Concept
   iteration is cheap (about 10 s).
6. **Art rules check.** Everything is friendly and cute, nothing is gross or scary, and no four-point sparkle
   or star appears anywhere.

**Recommendation:** use this pipeline for hero props, landmarks and germ "species" (one-off, readable,
textured objects). Each prop needs a quick art review in-headset first, plus the thin-part check. Keep
procedural geometry for terrain, repeated or instanced filler, anything that must animate per-part, and
anything that must exactly match the palette. Per prop, the costs are about 1 to 5 min of GPU time on the
5080, a few minutes of review, and about 250 KB of app size.

## Models, licences and sources

All were checked for commercial worldwide use (EU and UK included). Every file's SHA-256 matched the official
Hugging Face LFS oid (`logs/win_zimage_hash.log` and the hash run in this session).

| Role | File | Size (bytes) | Licence | Source |
|---|---|---|---|---|
| Image to 3D, flow transformer | trellis_2_int8_convrot.safetensors | 5,253,048,192 | **MIT** (Microsoft) | https://huggingface.co/Comfy-Org/TRELLIS.2 (repack of https://huggingface.co/microsoft/TRELLIS.2-4B) |
| TRELLIS.2 shape VAE | trellis_2_shape_vae_bf16.safetensors | 1,095,844,024 | MIT | same repo, `vae/` |
| TRELLIS.2 texture VAE | trellis_2_texture_vae_bf16.safetensors | 948,461,364 | MIT | same repo, `vae/` |
| TRELLIS.2 image encoder | dino_v3_vit_l.safetensors (DINOv3 ViT-L/16) | 1,212,559,776 | **DINOv3 License** (Meta, custom, see note) | same repo, `clip_vision/` (from facebook/dinov3-vitl16-pretrain-lvd1689m) |
| Background removal | birefnet.safetensors | 444,473,596 | MIT | https://huggingface.co/Comfy-Org/BiRefNet (from ZhengPeng7/BiRefNet) |
| Concept images | z_image_turbo_bf16.safetensors | 12,309,866,400 | **Apache-2.0** | https://huggingface.co/Comfy-Org/z_image_turbo (from https://huggingface.co/Tongyi-MAI/Z-Image-Turbo) |
| Z-Image text encoder | qwen_3_4b.safetensors (Qwen3-4B) | 8,044,982,048 | Apache-2.0 | same repo, `split_files/text_encoders/` |
| Z-Image VAE | ae.safetensors (FLUX.1 autoencoder) | 335,304,388 | Apache-2.0 | same repo, `split_files/vae/` |

Concept image source for every prop: **Z-Image-Turbo (Apache-2.0), run locally**. The coordinator also
offered OpenAI image generation through the Codex CLI and Google's image generator through agy. I didn't use
either, because Z-Image already gave clean single-object references.

Not used: Hunyuan3D (its licence excludes the EU, UK and South Korea), Pixal3D, MoGe, the NAF-merged DINOv3
file, and anything non-commercial or under the Stability Community licence. No custom nodes were used, and
nothing was pip-installed.

**Licence flag for the owner: DINOv3.** TRELLIS.2 needs DINOv3 as its image encoder. That licence is not
MIT/Apache. It is Meta's own DINOv3 License, which grants a "worldwide … royalty-free limited license" with no
EU/UK carve-out and no non-commercial clause. Its conditions are: comply with trade controls, no military,
weapons or ITAR use, include the licence and show "Built with DINOv3" *when redistributing the DINO
materials*, and Meta may change or terminate the licence. We only run DINOv3 as a tool on the dev machine. The
shipped GLBs contain no DINOv3 weights, so the redistribution clause shouldn't apply. I believe it passes rule
1, but because it is a custom licence, please have the owner or counsel confirm it before shipping.

## Downloads and disk

- **5080:** about 180 MB of a direct HF download was started and then aborted, because Wi-Fi gave only about
  1.7 MB/s. Instead, I copied the 5 TRELLIS.2/BiRefNet files (8.95 GB), which I had already downloaded on the
  Mac from Comfy-Org, over the LAN. Their SHA-256s match the official oids. Z-Image, Qwen3-4B and ae were
  already in `C:\ComfyUI-Models`, and their hashes also matched. My files total 8.39 GB on that machine, all in
  `C:\tmp\mouthlife-3d\models\{diffusion_models,vae,clip_vision,background_removal}` plus `out/`, `blender/`,
  `user/`, `temp/` and `in/`. Delete `C:\tmp\mouthlife-3d` when it's no longer needed. An audit found no files
  changed outside `C:\tmp\mouthlife-3d`, whether in the Comfy install, `C:\ComfyUI-Models` or the venv. The
  ComfyUI I started is stopped, and the GPU is back to 0 % / 1.2 GB.
- **Mac leftovers to clean up (17.38 GB, all downloaded from Comfy-Org this session):**
  - `/Users/jab/ComfyUI-Installs/ComfyUI/ComfyUI/models/diffusion_models/trellis_2_int8_convrot.safetensors` (5,253,048,192)
  - `/Users/jab/ComfyUI-Installs/ComfyUI/ComfyUI/models/text_encoders/qwen_3_4b.safetensors` (8,044,982,048)
  - `/Users/jab/ComfyUI-Installs/ComfyUI/ComfyUI/models/clip_vision/dino_v3_vit_l.safetensors` (1,212,559,776)
  - `/Users/jab/ComfyUI-Installs/ComfyUI/ComfyUI/models/vae/trellis_2_shape_vae_bf16.safetensors` (1,095,844,024)
  - `/Users/jab/ComfyUI-Installs/ComfyUI/ComfyUI/models/vae/trellis_2_texture_vae_bf16.safetensors` (948,461,364)
  - `/Users/jab/ComfyUI-Installs/ComfyUI/ComfyUI/models/background_removal/birefnet.safetensors` (444,473,596)
  - `/Users/jab/ComfyUI-Installs/ComfyUI/ComfyUI/models/vae/ae.safetensors` (335,304,388)

  The 6 MB partial `z_image_turbo_int8_convrot.safetensors.part` was deleted. The Mac ComfyUI ran headless for
  about a minute (`--disable-all-custom-nodes`, 127.0.0.1:8189) and then was stopped. It ran no workflow.
  Earlier note: the Mac's `standalone-env` has no torch; the working interpreter is `ComfyUI/.venv/bin/python`.
  TRELLIS.2 on MPS was therefore never tested.

## How to reproduce

On the 5080 (Windows; ComfyUI 0.46.4 at `C:\Users\jeffr\ComfyUI-Installs\ComfyUI\ComfyUI`, python
`C:\Users\jeffr\Documents\ComfyUI\.venv\Scripts\python.exe`; it has native TRELLIS.2 nodes):

1. Put the weights listed above in `C:\tmp\mouthlife-3d\models\...` (or anywhere listed in an
   extra_model_paths YAML). Z-Image, Qwen3-4B and ae are already in `C:\ComfyUI-Models`.
2. Copy `win/extra_models.yaml` and `win/start_comfy.cmd` to `C:\tmp\mouthlife-3d\`.
3. From the Mac, start it with a tunnel:
   `ssh -L 8199:127.0.0.1:8199 jeffr@10.55.0.1 "C:\tmp\mouthlife-3d\start_comfy.cmd"`.
   It binds 127.0.0.1:8199 with `--disable-all-custom-nodes --offline`, and its user, temp, input, output and
   database all live in `C:\tmp\mouthlife-3d`.
4. Make a concept: `python3 scripts/comfy_run.py concept germ 12 "<prompt from scripts/prompts.json>"`. This
   uses Z-Image-Turbo with 8 steps, res_multistep, cfg 1 and AuraFlow shift 3.
5. Image to 3D plus Quest post-process: `python3 scripts/comfy_run.py mesh germ concepts/concept_germ_s12.png 3000`
   (use 5000 for the others). The graph follows the TRELLIS.2 branch of the bundled template
   `3d_pixal3d_trellis2_image_to_model.json`:
   - BiRefNet, then ImageCropToMask (pad 1.0), then Trellis2Conditioning with DINOv3.
   - Structure: 12 steps, cfg 7.5, CFGOverride 0.667, RescaleCFG 0.7, shift 5.
   - Shape 512: 20 steps, cfg 7.5, CFGOverride 0.769, RescaleCFG 0.5.
   - Upsample to 1024: 12 steps.
   - Texture: 12 steps, cfg 1.
   - Then: RemeshMesh (solid, res 384, smooth 3, fix_poles), DecimateMesh (QEM to the budget),
     MeshSmoothNormals 60°, UnwrapMesh (pec, 1024, padding 4) and BakeTextureFromVoxel 1024 using the dense
     mesh as reference. ApplyTextureToMesh and SaveGLB finish it. A 200k vertex-colour raw GLB is saved too.

   The exact graphs are in `workflows/mesh_*.api.json`.
6. Finalise in Blender 5.2 headless: `scripts/blender_run.sh germ_quest glb_comfy_quest/germ_quest_00001_.glb 0.5 height 3000 quest`.
   It does the following:
   - welds, drops loose and tiny islands, triangulates, and enforces the budget;
   - smooths by angle (50°);
   - scales to metres, centres X/Z and puts the base at y=0;
   - sets metallic 0 and roughness 0.85;
   - exports a Y-up GLB with a q90 JPEG texture, and renders the 3-view preview.

   The other props use: `biofilm 2.0 width 5000`, `floss 0.25 width 5000`, `watertower 12 height 5000`.
7. For the three.js check, serve `threejs/` on 127.0.0.1 and screenshot it with Playwright's
   chrome-headless-shell (`--use-angle=swiftshader --virtual-time-budget=20000 --screenshot=...`).
8. Stop ComfyUI with `taskkill /PID <cmd pid> /T /F` on the start_comfy.cmd process tree.

---

# Batch 2: game-path props (vertex colours, one matcap material)

Everything for batch 2 is in `batch2/`. It used the same 5080 pipeline and the same models and licences as
batch 1: Z-Image-Turbo (Apache-2.0) for concepts, then TRELLIS.2 (MIT) with DINOv3 conditioning and BiRefNet.
I downloaded nothing new and installed nothing. ComfyUI ran headless with `--disable-all-custom-nodes --offline`.

**Contact sheet:** `batch2/previews/threejs_r174_batch2_vc.png`. It is rendered by three.js r174 GLTFLoader with
**no scene lights**. Every shape uses one shared `MeshMatcapMaterial({vertexColors: true})` with a soft, neutral
canvas matcap. There is one tile per prop, a tile for the old canoe (v1), and a four-tile-wide true-scale lineup with a 1.7 m orange pole beside the
kerb lamp. The lamp tile shows the post and bulb GLBs together, both placed at the same origin. Page:
`batch2/threejs/index.html`.

## The game contract, as delivered

- **`batch2/game/` holds only the vertex-colour GLBs**, named by prop. These are the game path.
- Each GLB has:
  - one mesh, one primitive and one material, with attributes **POSITION, NORMAL and COLOR_0 only**;
  - no TEXCOORD, no textures or images, and no node transforms;
  - triangles under every cap (checked by `scripts/validate_game.py`; output in `batch2/logs/validate_game.txt`).
- Base colour is baked into **corner-domain vertex colours**, so faces can have hard colour edges. They are stored
  as linear float RGBA, which is what the glTF exporter writes. The material is a plain Principled BSDF
  (base colour = vertex colour, metallic 0, roughness 1). The game should ignore it and use its shared matcap
  material, giving one instanced draw per shape.
- **Origin at the foot centre, +Y up, real metres.**
  - The root node carries `extras.realHeightM`.
  - Note: `vr-r3/graphics-sprints-fable.md` §5 asks for *unit height*. I kept metres so that true sizes are
    built in. To get unit height, divide by `realHeightM`, or scale by `targetHeight / realHeightM` at load.
- **The textured GLB is also delivered for every prop**, as `batch2/glb_quest/<prop>_tex.glb`:
  - same geometry;
  - JPEG q90 base colour, 1024² for the landmarks and gate, 512² for the small props;
  - metallic 0, roughness 0.85.

  The vertex-colour twin is `<prop>_vc.glb`, which is byte-identical to the copy in `game/`.
- **Minimum thickness of 3 cm at true scale.**
  - How: before and after decimation, Blender casts a BVH ray inward from every vertex. Any vertex whose inner
    surface is closer than 3.15 cm is pushed out along its normal, in three passes each time.
  - Result: every prop's minimum is 3.0 cm or more except the wrapped sweet, where 0.7 % of vertices sit at
    2.95 cm (the wrapper's twisted ends).
  - Thin parts that were fixed: tokyo panel edges were 0.04 cm, the sweet wrapper 0.11 cm, the sugar edges
    0.4 cm and the gate banner 2.1 cm.

## Results per prop

Times are ComfyUI wall-clock on the RTX 5080 Laptop. Each covers BiRefNet, TRELLIS.2 structure, shape 512,
upsample 1024 and texture, then remesh, QEM decimate to the "Comfy faces" budget, unwrap and voxel bake. The
Blender game step (clean, thicken, decimate to the cap, colour bake, two exports and previews) took about
30 to 60 s per prop. Each concept took about 10 s. I made three seeds per prop (s31, s32 and s33) and picked the
best; the choices are in `batch2/previews/concept_choices_*.png`.

| Prop (`game/` file) | Concept used (Z-Image-Turbo) | Comfy time / faces | Tris (cap) | Size W × H × D (m) | vc GLB | tex GLB |
|---|---|---|---|---|---|---|
| Strep germ LOD (`germ_lod`) | batch-1 `concept_germ_s12` (same germ) | 70 s / 20k | **792** (800) | 1.27 × 0.51 × 0.55 | 81 KB | 83 KB |
| Kerb lamp post (`kerb_lamp`) | `concept_lamp_s31` | 30 s / 1.5k | **316** | 0.36 × 1.21 × 0.38 | 28 KB | 44 KB |
| Kerb lamp bulb (`kerb_lamp_bulb`) | same | (same mesh) | **78** (lamp total **394** of 400) | 0.44 × 0.39 × 0.43, sits at y 1.214–1.599 | 4.6 KB | 30 KB |
| District gate (`district_gate`) | `concept_gate_s31` | 75 s / 3k | **1,484** (1,500) | 3.74 × 3.75 × 1.15 | 107 KB | 155 KB |
| Sugar cubes (`sugar_cubes`) | `concept_sugar_s33` | 150 s / 1.2k | **296** (300) | 0.28 × 0.23 × 0.30 | 31 KB | 26 KB |
| Wrapped sweet (`wrapped_sweet`) | `concept_sweet_s33` (polka dots) | 55 s / 1.2k | **296** (300) | 0.25 × 0.13 × 0.13 | 12 KB | 56 KB |
| Tokyo mouthwash vending machine (`tokyo_vending`) | `concept_tokyo_s31` | 166 s / 5k | **4,984** (5,000) | 4.25 × 6.50 × 3.04 | 483 KB | 272 KB |
| New Orleans riverboat (`neworleans_riverboat`) | `concept_neworleans_s31` | 140 s / 5k | **4,980** | 10.00 × 9.22 × 6.51 | 477 KB | 318 KB |
| Accra painted canoe, v2 (`accra_canoe`) | `concept_accra2_s42` (redo, fresh seeds 41–44) | 35 s / 5k | **5,000** | 10.00 × 3.11 × 2.69 (long axis = X) | 141 KB | 253 KB |
| Aurora satellite (`aurora_satellite`) | `concept_aurora_s32` | 85 s / 5k | **4,998** | 8.00 × 6.96 × 4.73 | 338 KB | 257 KB |
| Toronto water tower (`toronto_watertower`) | batch-1 `concept_watertower2_s22` | (batch 1) | **4,992** | 5.85 × 12.00 × 7.61 | 359 KB | 239 KB |

The water tower is the batch-1 mesh pushed through the batch-2 game step, so the game set includes every
landmark made so far. The seeds and prompts are in `batch2/prompts.json`; each prompt is joined with its
`_style` suffix ("… no text, no letters, no logos"). The exact graphs are in `batch2/workflows/`.

### Prop-specific notes

- **Kerb lamp and bulb.** I cut the TRELLIS.2 lamp at y = 1.215 m, using the width profile from
  `scripts/glb_profile.py`. The post and bulb are separate GLBs that **share the same origin**: drop both at the
  same position and the bulb sits on the post. The bulb GLB's own foot is at y 1.214 m, not 0. That's deliberate,
  so the game can tint or glow it separately and still place it with the post's transform. The cut hole is
  capped. The cap has a faint blue patch on its underside, which is invisible from street level.
- **District gate keystone.** The round plaque at the top centre was flattened to a plane, before and after
  decimation.
  - Centre in glTF coordinates: **(0, 3.437, 0.316) m**. Radius **0.24 m**. Front face points to **+Z**.
  - Put the five-point star there, facing +Z and offset about 1 cm forward.
  - The banner is blank, with no text or logos.
  - Gate scale: I fixed the height at 3.75 m. The width then came out at 3.74 m, because the generated arch is
    nearly square. Stretching it to 4 m would distort the pillars. If 4 m wide matters more, scale X by 1.07 in
    code.
- **Germ LOD.** At 800 triangles, the first attempt (from the batch-1 3k mesh) gave jagged eyes. I re-ran
  TRELLIS.2 for a 20k-face source and decimated from that. The decimation protects high-colour-contrast
  vertices: they get weight 0 in a vertex group, plus two rings around them. The eyes are now round and readable
  (`previews/germ_lod_vc_preview.png`), though small and slightly soft. At 800 triangles the body segments are
  visibly faceted, which is fine for a distance LOD.
- **Wrapped sweet.** At 300 triangles, smooth vertex colours turned the polka dots into pink smears. This prop
  uses a **flat two-colour palette** instead: each face takes the nearest of white or cherry red, picked from
  the concept by k-means. A pass then removes lone specks. The dots read as crisp low-poly red patches. They are
  fewer and smaller than in the concept, but clean. On the first canoe, the same option made things *worse*: a
  dark cluster swallowed the blue rim. That rejected try is in `batch2/experiments/`.
- **Accra canoe (redone, v2).** The first canoe came out as a deep tub (4.4 × 3.8 × 10 m) with muddy stripes.
  It is kept as `batch2/experiments/accra_canoe_v1.glb` (plus `_tex`), and it has its own tile on the contact
  sheet.
  - **New concept.** The new prompt `accra2` asks for a long, slim, pointed wooden fishing canoe with a raised
    prow and stern, bold bands of red, yellow, green and blue, simple triangle and zigzag shapes, and a small
    cargo of toothbrushes.
  - **Seed choice.** I made four fresh seeds (41–44; small copies are in `previews/concept_accra2_s4*_small.png`)
    and picked **s42**, the only one with all four colours plus triangles. I passed over s44 because its zigzag
    could read as the letter "N".
  - **Shape.** TRELLIS.2 kept the shape this time: 10 m long, 2.7 m wide and 3.1 m tall, with knobbed prow and
    stern posts. No Z stretch was needed.
  - **Colour.** Smooth vertex colours were still muddy, with a mustard yellow and a navy keel; that version is
    `experiments/accra_canoe_v2_smooth.glb`. So the final uses an improved flat palette. It takes 9 k-means
    colours from the concept, ignoring dark edge pixels (`palette_min_v` 0.45). Faces are matched by
    brightness-normalised colour (`palette_chroma`), so shaded texels keep their hue, and two passes remove
    lone specks. The result is clean flat bands: red gunwale, yellow, green and blue, with red triangle shapes,
    and the vertex-colour GLB is only 141 KB.
  - **Limits.** The band edges are still a little ragged at 5k triangles, and the toothbrush cargo reads as a
    small bundle of coloured bristle heads near one end rather than full brushes.
  - **Mac disk.** At the owner's request, the Comfy working files for this redo stay on the 5080: the 200k raw
    mesh, the Comfy quest GLB and the baked PNG are in `C:\tmp\mouthlife-3d\out\`. Only the final GLBs,
    previews, the chosen concept and its crop are on the Mac.
- **Tokyo vending machine.** The front reads very well. The back panel was invented by the model and has soft
  pale blotches. That's OK for a landmark seen from the street, but worth knowing.
- **Aurora satellite.** It has a cute face, blush and a toothbrush antenna. The solar panels have plain "+"
  frame lines, not stars. The back of one panel has a faint white zigzag.
- **Art rules.** I checked every concept and every preview. There is no text, lettering, logos or brands, and
  no four-point sparkle or star. Everything is friendly and all-ages.

## Colour drift fix (vertex colours)

TRELLIS.2's voxel texture drifts away from the concept. It is over-saturated on some props (gate, germ) and
washed out on others (tokyo, water tower). After sampling the colours, the game step moves each prop gently
toward the concept image's mean saturation and value, measured over the background-removed crop. Hue is never
changed.

- **Saturation factor:** `1 + 0.7 × (clamp(S_concept / S_mesh, 0.6, 1.4) − 1)`. That gives at most −28 % or +28 %.
- **Value:** only ever lifted, by up to +17.5 %.

| Prop | mesh S → concept S | sat × | val × |
|---|---|---|---|
| germ_lod | 0.74 → 0.60 | 0.87 | 1.00 |
| kerb_lamp / bulb | 0.37 → 0.36 / 0.04 → 0.36 | 0.98 / 1.28 (on near-white, no visible change) | 1.05 / 1.00 |
| district_gate | 0.53 → 0.26 | 0.72 | 1.00 |
| sugar_cubes | 0.06 → 0.05 | 0.93 | 1.04 |
| wrapped_sweet | flat palette from the concept | n/a | n/a |
| tokyo_vending | 0.24 → 0.41 | 1.28 | 1.08 |
| neworleans_riverboat | 0.39 → 0.35 | 0.93 | 1.05 |
| accra_canoe (v2) | flat 9-colour palette from the concept | n/a | n/a |
| aurora_satellite | 0.33 → 0.37 | 1.08 | 1.02 |
| toronto_watertower | 0.20 → 0.26 | 1.21 | 1.10 |

The full numbers per prop (concept mean S/V, thickness before and after, keystone, palette) are in
`batch2/logs/stats_<prop>.json`.

**File size note.** The vertex-colour GLBs are larger than the textured ones at 5k triangles, about 340–490 KB
against 240–320 KB. Two things cause it: hard colour edges split vertices, and the exporter writes COLOR_0 as
float RGBA. If the game build has a glTF optimiser (for example gltf-transform `quantize` plus meshopt), COLOR_0
fits in normalised unsigned bytes and positions in 16-bit. That should bring them to about a third of the size.
I didn't install any tool to do it here.

## Batch 2 files

| Path (under `batch2/`) | What |
|---|---|
| `game/*.glb` | **The game path:** 11 vertex-colour GLBs (10 props, with the lamp split into post and bulb) |
| `glb_quest/<prop>_vc.glb`, `<prop>_tex.glb` | The vertex-colour and textured twins of each prop |
| `glb_comfy_quest/b2_*_quest_00001_.glb` | Comfy's own output (model space, UV + baked PNG), the Blender input |
| `glb_raw/b2_*_raw200k_00001_.glb` | The 200k-tri raw TRELLIS.2 surfaces with vertex colours |
| `concepts/concept_<prop>_s3{1,2,3}.png`, `<prop>_cond_00001_.png` | All concept seeds, and the crop that TRELLIS.2 saw |
| `textures/` | Comfy-baked base-colour PNGs |
| `previews/<prop>_vc_preview.png`, `_tex_preview.png` | Blender Workbench 3-view previews: matcap with vertex colours, and textured |
| `previews/threejs_r174_batch2_vc.png` | **The contact sheet** |
| `previews/concept_choices_*.png` | The three-seed concept sheets used for picking |
| `threejs/index.html` | The r174 matcap viewer. Serve `batch2/` and open `/threejs/index.html`. |
| `workflows/`, `logs/` | API workflows, Comfy outputs and timings, Blender logs, stats, validation, the 5080 audit |
| `experiments/` | Canoe v1 (the old game GLB and its textured twin), the rejected v1 flat-palette try, and the v2 smooth-colour version |
| `run_meshes.sh`, `game_cmds.sh` | The exact batch-2 runs, Comfy and Blender |

## Reproducing batch 2

1. Start ComfyUI on the 5080 through the tunnel, as in batch 1.
2. Concepts: `OUT_ROOT=$PWD/batch2 BATCH=b2_ python3 scripts/batch_concepts.py "lamp,gate,sugar,sweet,tokyo,neworleans,accra,aurora" "31,32,33"` (canoe redo: `"accra2" "41,42,43,44"`). Use `FETCH_ONLY=212,313,215` with `comfy_run.py mesh` to leave the raw mesh and textures on the 5080.
3. Meshes: `batch2/run_meshes.sh`. It runs `comfy_run.py mesh` with the face budget and texture size per prop.
   The germ source was `OUT_ROOT=$PWD/batch2 BATCH=b2_ python3 scripts/comfy_run.py mesh germ20k batch2/concepts/concept_germ_s12_from_batch1.png 20000 42 1024`.
4. Game step: `batch2/game_cmds.sh`. Each line calls `scripts/game_run.py '<json>' <comfy glb> <concept crop>`. That
   uploads `scripts/blender_game.py` and the inputs to `C:\tmp\mouthlife-3d\blender2\`, runs Blender 5.2
   headless over ssh, and pulls the results back into `glb_quest/`, `game/`, `previews/` and `logs/`. The config
   keys are documented at the top of `blender_game.py`:
   - `target_m` and `axis`;
   - `budget`;
   - `min_thick`;
   - `split` (lamp bulb);
   - `keystone` (gate);
   - `contrast_thr`, `protect_rings` and `protect_weight` (germ eyes);
   - `flat_palette` (sweet and canoe), `palette_min_v` and `palette_chroma` (canoe).
5. Validate: `python3 scripts/validate_game.py batch2/game`. Contact sheet: `scripts/shot_batch2.sh`. It serves
   `batch2/` on 127.0.0.1:8731 and screenshots with chrome-headless-shell under SwiftShader, then stops the
   server and removes the temporary profile.

## 5080 state after batch 2

- The ComfyUI I started (cmd PID 29860, and its python children) is stopped. The GPU was at 0 % and 948 MiB
  afterwards (desktop only). For the canoe redo I started it again (cmd PID 28500) and stopped it the same way
  afterwards; the GPU was back at 0 % and 839 MiB.
- No other GPU app was competing during the runs. The 100 % load seen mid-run was my own ComfyUI.
- `C:\tmp\mouthlife-3d` is now **8.50 GB**: the weights from batch 1, plus `out/`, `blender/`, `blender2/`,
  `in/`, `temp/` and `user/`. Deleting the folder removes everything I put on the laptop.
- The audit (`batch2/logs/audit_5080.txt`) found **no files changed since 12:20** in the ComfyUI install,
  `C:\ComfyUI-Models`, the ComfyUI venv or Blender's user folders.
- The Mac weights listed under "Mac leftovers" are **still in place**, as asked (17.38 GB).

> **2026-12-06:** the raw 200k meshes (`glb_raw/`, `batch2/glb_raw/`) were deleted from the Mac to save disk. The originals are on the 5080 in `out\3d\*_raw200k_00001_.glb`.
