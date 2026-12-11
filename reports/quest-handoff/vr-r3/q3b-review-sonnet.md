VERDICT: APPROVE WITH CHANGES. I found no shipping-code defect that must block. There is one must-fix: a test gap on a binding requirement, and the fix is one line. The should-fix items are about checks that would not catch real regressions and about per-frame garbage in the hot path.

Reviewed: `git diff 5d73c4d..336d62f`, read-only, in /private/tmp/mouthlife-quest. Read-only git and file reads only; nothing was built or run. The 14 commits all carry the Opus 5.5 co-author line.

## Checked and clean

- **Shared code.** `git diff --name-only d9c7b17..336d62f` lists nothing outside `src/quest/`, `scripts/quest/`, `tests/quest*` and `docs/`. The same holds for the Q3b range alone, so the web is untouched at the source level.
- **Enamel patch.**
  - `applyStreetPatch` (streetShader.ts) assigns `material.fragmentShader` and `Object.assign`s two uniforms onto the Quest's own `enamel.material`. That material and its `uniforms` object are per-instance (`new ShaderMaterial` in the `EnamelBiophysicsMaterial` constructor).
  - The module-level `FRAGMENT_SHADER` is an immutable string and is never touched. Nothing shared is mutated.
  - `buildCartridgeStageGroup` builds `upperEnamelMat` after the patch, from `enamelMaterial.fragmentShader` and `{...enamelMaterial.uniforms}`. It therefore carries the patched source and the same two uniform objects, so there is no missing-uniform compile error.
  - `patchShaderSource` throws unless the anchor count is exactly 1.
  - questStreet.test.ts counts anchors on both the mounted and the factory material. Its `unpatch` round trip proves the patched source differs only by the insertions, and the missing-anchor and duplicate-anchor cases are asserted. The test is real.
  - The patched GLSL uses only names in scope at each anchor: `N`, `rawPlaque`, `cleanEdge`, `plaqueMask`, `H1`, `cleanSheen`, `cleanEnamel` and `plaqueLit`. `uv` is a non-const local. The `QS_GRAIN` macro is declared above `valueNoise` but only expanded inside `main`, which is fine.
- **Entity materials.**
  - Every patched material is created per `EntityBatchRenderer` instance, so the web cannot see the patches. `createCrystalLitMaterial` returns a fresh `ShaderMaterial` each call.
  - The near-fade patches sit behind `uQuestNear.x`, which is 0 at the table, and `questNearFade` returns 1.0 there.
  - `closeUp.update` runs after `entities.update`. `setCab(false)` puts back the exact table geometry and material objects for particles and tufts.
  - Contact shadows at the table are the unfiltered list, and `fadeContactShadows` is a no-op there.
  - `fadeContactShadows` runs after `setContactShadows`, which copies with `arr[i].set(...)`, so the in-place `s.w *=` cannot compound across frames.
- **Culling.**
  - `setCulling` traverses only `mounted.group`. The overlay, dash, reticle, cab shell and the entity groups are untouched.
  - The entity batches stay `frustumCulled = false` through `makeInst` and the constructor loop.
  - Mounds, rings and domes are the only self-bounded meshes. Mounds call `computeBoundingSphere()` after every `setMatrixAt` and count change. Rings do the same after `count` is set. Domes do it once, after `count` is set, in the `placed` branch. r174's `computeBoundingSphere` honours `this.count`.
  - Shipping culling therefore does not rely on `xrFirstHit`.
  - The enamel and gingiva vertex shaders are static. Skyline moving groups move only through node transforms, so bounds stay valid.
  - The culling flag is re-applied on every `mount` (`setCabView(this.cabView, ...)`) and on every `applyView`. `cabCulls()` gates the test-only comfort scale. The unit test covers off, on, off, on and a city change.
- **Mounds.**
  - The cap is enforced in `selectMounds`.
  - The radius is `MOUND_RADIUS_M / metresPerUnit`, and the terrain comes from `sampleTerrainHeight` through `ground`, with no copy.
  - A burst needs a cell in `shown` last frame, within the radius, with density now below `CLEAN_THRESHOLD`.
  - Eviction at the cap and leaving the radius both drop a cell from `shown` quietly. The tests cover both controls.
- **Test-only code.**
  - Every `TEST_HOOKS` use in the diff is an `if (...) {` statement.
  - There are no new test-only modules.
  - All 15 new hook member names are in the smoke `testOnly` regex.
  - `q3bLog` is referenced only inside `TEST_HOOKS` blocks, so it is dead code in the shipping build.
- **XR settings.**
  - `beginXrSession` sets the scale, then foveation, then calls `setSession`. It is the only `setSession` call site in main.ts.
  - r174 reads `framebufferScaleFactor` at WebXRManager.js:289 for the legacy layer and at :330 for the projection layer. Both come after the setters.
  - `uDetail` is written every frame from `cab.graphics.detail` in the cab and from `TABLE_DETAIL` at the table.
- **Skyline.**
  - Bucket keys mirror the backdrop's own construction order, with vertex-count checks and a throw on mismatch.
  - The unit test constructs a `CabSkyline` for every playable city that has art.
  - Material identity with the backdrop's dials is asserted. Authored district ids are carried on each light and block.
  - The hook reports the real light mesh points, not a bounding-box guess.
  - Front-row depth never crosses the board's north edge. I worked it through from the art files; the worst case is Tokyo at z of about -0.06.
- **Policy.** No child-only or adult-only wording. The new shapes are round discs, rings and bands, and there are no star or sparkle shapes. webParity.mjs serves only on 127.0.0.1 and has no outbound requests. Its worktree cleanup is in a `finally`.

## Must-fix

### 1. The culled-vs-unculled check cannot see a wrong bound on mounds, rings or domes.
- **Where:** main.ts:1863 (`forceNoCulling`) calls `stage.setCulling(false)`, which is QuestStage.ts:219 and traverses only `this.mounted.group`. The smoke compare is at smoke.mjs:2953, in `cabCullingChecks`.
- **Failure scenario:**
  - The mounds, colony rings and dome shells are the only batches whose bounds the coder maintains. They live under the entities group, not `city.group`.
  - They keep `frustumCulled = true` in both the "on" and the "off" pictures. The unculled picture is therefore not unculled for them.
  - A stale or too-small bound, for example mounds if `computeBoundingSphere` were dropped, or rings placed by the cab's first frame, would be culled identically in both pictures. `worst === 0` would pass while the player sees mounds or rings vanish when turning.
  - This is exactly what binding item 4 asked to catch: batches that moved or grew from zero, compared in both eyes.
- **Fix:** make `forceNoCulling(true)` also set `frustumCulled = false` on `stage.mounds.mesh`, `stage.closeUp.rings` and `stage.closeUp.domes`. Restore them to `true` on `false`. Keep the existing static-mesh behaviour.
  - Optionally add a smoke note that `m.count > 0` and `rings > 0` at each compared stop. The notes string already prints both, but the check does not require them.

## Should-fix

### 2. The plaque-edge raggedness metric mostly filters out the lobes the patch makes.
- **Where:** smoke.mjs:3247 (`wander`) and :3261.
- **The metric:** mean absolute deviation of each edge from its own 11-step running median. The coder measured 0.37 px with the patch against 0.11 px without. The thresholds are ≥2× and ≥+0.2 px.
- **Why it is weak:**
  - The patch warps the sampling position with `valueNoise(p*2.7)`, a period of about 0.37 units, plus a 0.12-unit octave.
  - The strip is only 1.4 units long and is viewed foreshortened. An 11-pixel median window is about 0.15 units of edge, so a 0.37-unit lobe passes straight through the median. The metric is a high-pass that mostly reports the fine octave.
  - The measured 0.37 px at 960×600 therefore says the visible lobes were mostly filtered out, not that they are present.
  - `isPlaquePx` is a colour threshold. The patch also changes the film's colour (grain ×0.1) and the rim normal. A pure colour or normal jitter crossing the threshold would add wander with no geometric warp at all.
  - The +0.2 px floor sits 0.06 px under the measured +0.26 px delta: a threshold set just below the measurement.
- **Judgement on the deviation:** accept the idea of measuring each edge against itself on and off. Do not accept the measure as it stands.
- **Fix (either):**
  - (a) Use the same frame with the patch on and off, and take the mean absolute difference of the two edge-position series. This is a direct measure of the warp and cancels terrain bend, so no median is needed.
  - (b) Keep the wander statistic but fit and remove only a low-order polynomial, not a median.
  - In both cases pick the threshold from several measured on and off runs, with headroom well beyond one pixel.

### 3. The grain check has a thin margin and its strength was raised to pass.
- **Where:** smoke.mjs:3281 (`tOn >= tOff * 1.12`).
- **Detail:**
  - The coder reports measured ratios of 1.18–1.57× at (32,16). The low end is 0.06 above the threshold.
  - Commit 34f99d6 raised grain to 0.34 and the fine normal to 0.5, which tunes the look toward the check.
  - Run-to-run drift in which spots count as "seen" could push the low end under 1.12. The one run that came in at 1.18 is the evidence.
- **Judgement:** accept the clean-alley location. It is a sensible known-clean region. Accept the strength, but treat it as an owner visual call in the headset.
- **Fix:** raise `cleanSpots` coverage, or add a per-spot majority condition (for example, at least 80% of spots individually above 1.1). Alternatively raise the effective signal by comparing 17 rows instead of a window averaged over mixed spots.

### 4. Per-frame allocations in the Quest hot path.
- **Where:**
  - mounds.ts:202 (a `new Map` every frame) plus a `{x,z}` object per mound.
  - mounds.ts:92, a `MoundSite` object per candidate every frame, about 450 at a dense cap.
  - mounds.ts:112, a `pops` array every frame.
  - QuestStage.ts:377, a `StageFrameResult` per frame.
  - QuestStage.ts:433, a closure per frame.
  - QuestStage.ts:438, a `CloseUpFrame` literal per frame.
  - closeUp.ts:295, a `[0.8, 1]` array per ring per frame.
  - closeUp.ts:490, `drawnState.rings.push({...})` per ring per frame, in shipping code that exists only for the test hook.
  - closeUp.ts:530, `all.slice(1, count)` per frame.
- **Failure scenario:** roughly 700 or more small objects per frame at 72–90 Hz on Quest drives young-generation GC. That is a likely source of occasional frame hitches during a Full sweep, in the dense-dirt cities.
- **Fix:**
  - Pool `MoundSite` objects, and swap two preallocated maps or sets, or index arrays by site id.
  - Reuse one result and one frame object.
  - Hoist `[0.8, 1]`.
  - Keep `drawnState` as a preallocated array, or fill it lazily only when a test hook reads it.
  - Let `contactShadows()` return an offset instead of slicing.

### 5. Non-germ changed entities are never proven visible at normal range.
- **Where:** binding item 3: "each changed entity must also be proven visible at normal range". The smoke proves it for the germ (smoke.mjs around the germ-5m check), the rings, the domes, the sparks at 3 m and the tufts.
- **Not covered:** the per-fragment fade variant `NEAR_FADE_PATCH`, applied to bridge, site (colony crystal), siteHalo, sucrose, spring and beacon, and the basic-material `acidPoolInst` hook. No check shows a pixel of any of them at 4–6 m.
- **Failure scenario:** a GLSL typo or wrong `uQuestNear` use in that path (the whole-instance germ variant is a different snippet) could hide colony crystals everywhere in the cab. Every current check would still pass, because the germ, the rings and the sparks use other paths.
- **Fix:** add a hide-layer or near-fade-off toggle for `siteInst`, or force `uQuestNear.x` to 0 for one frozen frame, and show a diff of at least N pixels around a colony crystal at 5 m. Do the same for one acid pool if a city has one in view.

### 6. The ragged-edge warp moves what is shown up to about a cell from what the sim holds, and the mounds and dome shell do not follow it.
- **Where:** streetShader.ts, the `ragged edge` patch (`qWarp * 0.36`).
- **Detail:**
  - Maximum displacement is about 0.36 × 0.725, or 0.26 units. A cell is 0.25.
  - It moves the plaque edge, but also the B-channel armour edge and the seal edge, because all three come from the one `surf` read.
  - The mounds sit at the unwarped cell. The dome shell's cut reads `uSurfaceTex.b` with the unwarped `uv` (closeUp.ts, the DOME_FRAG).
  - A mound at an edge cell can stand just off the film, and the dome shell's cut edge can differ from the ground's armour lip by up to a cell.
- **Why it is not a must-fix:** it is cosmetic and the smoke confirms the real cut and scrub behave. It also decides whether the "retreats exactly where the brush clears" claim in the header comment is true. The edge retreats at the brush, but displaced by up to 0.26 units.
- **Fix:** damp the warp where the dome or seal channels are active, or cap it at about half a cell (0.12) so the displayed edge never leaves its true cell by more than half a cell. Alternatively warp only the red (plaque) read and leave g and b on the unwarped `uv`.

## Nits

7. **`--only` can look like a full pass.** smoke.mjs:3948 prints `PASS: n/m` for a partial run. Print `PARTIAL (--only X)` when `ONLY` is set. Deviation accepted otherwise.
8. **Budget annotation.** The over-budget note compares stereo-frame totals with the Q5 "about 120 draw calls and 250k triangles". The cockpit doc does not say per eye or per frame. Print both stereo and per-eye halves, labelled.
9. **The XR graphics unit test covers only the legacy layer path.** questXrGraphics.test.ts uses `renderState: { layers: undefined }`. Quest Browser uses the projection-layer path (WebXRManager.js:330, `scaleFactor`). The setter order argument is the same, but add one case with a fake `XRWebGLBinding.createProjectionLayer` so 0.9 is seen reaching `scaleFactor`.
10. **`QuestStage.dispose` never calls `mounds.dispose()`.** The mound geometry and material are released by the group traversal, but the `InstancedMesh`'s own GL buffers (`instanceMatrix`, `instanceColor`) are not. It is harmless in the app, where the stage lives for the page, but it leaks in test code. Add the call beside `closeUp.dispose()`.
11. **Test assertion hides a bound.** questCabSkyline.test.ts:'stands its blocks in two depth rows' skips every `v.z > 0` vertex as "roadside props". A block face that crossed the board's north edge would be silently ignored. Today it does not (Tokyo is -0.06), so assert that the non-prop block vertices are all z ≤ 0, using the `blocks` meshes' `district`, or the 'base' bucket minus prop anchors.
12. **The tuft check measures geometry, not pixels.** It is deterministic, and the `lit` condition checks that hiding the tufts changes the pixels in each silhouette box, so I accept the deviation of measuring only the part above the ground. Add the ground-height term to the comment so the next reader knows the 1.5× is for the visible part.
13. **Mounds beyond the radius appear without a fade.** They pop in at 12 m. They are small, so it is tolerable. A fade or an end-scale would soften it.

## Deviations, ruled
| Deviation | Ruling |
|---|---|
| Plaque-edge raggedness vs its own 11-step median (0.37 vs 0.11 px; ≥2× and ≥+0.2 px) | Accept the on-vs-off design; reject the median measure and the thin +0.2 floor (finding 2) |
| Grain on the clean alley (32,16), 1.12× threshold, 1.18–1.57× measured | Accept the location; tighten margin (finding 3) |
| Grain 0.34, fine normal 0.5 | Accept as a look tune; owner to judge in headset |
| Tuft check above the ground only | Accept |
| Aurora pictures from 5.5 units south of the rim | Accept; the entry check does cover 1.0 down to −1.5 m and ends in a zero-pixel assertion |
| `--only cab\|iwer` | Accept with nit 7 |
| `colonyRingPose` and `fadeContactShadows` fixes | Accept; both reviewed and correct |
| Skyline shipped as v1 extrusion on the backdrop's materials | Accept. It depends on the backdrop's private construction order, but a mismatch throws and the unit tests run every playable city |
| `webParity.mjs` (no AudioContext, accumulator zeroed, seeded random, HUD as text, pixels, stamp normalised) | Accept. The baseline-vs-baseline repeat check is a proper control, the comparison is meaningful for a single gameplay frame, and the asset byte compare is strong. Notes: it overwrites `dist/` and borrows HEAD's `node_modules` for the base, which is fine because package files are unchanged |
