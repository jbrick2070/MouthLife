## Verdict: **APPROVE**

All **7 Must-Fix** items and **6 Should-Fix** items from [seat-polish-prereview-hydrogen.md](file:///Users/jab/MouthLife/reports/quest-handoff/vr-r3/seat-polish-prereview-hydrogen.md) are cleanly resolved in the revised [seat-polish-brief.md](file:///Users/jab/MouthLife/reports/quest-handoff/vr-r3/seat-polish-brief.md). **No blockers remain.**

---

### Must-Fix Resolution Status (7 / 7 Resolved)

1. **MF-1 (SP.2 — Static 4 mm tuft tilt vs. `uTuftFeedback.x`):** **RESOLVED**
   - [seat-polish-brief.md](file:///Users/jab/MouthLife/reports/quest-handoff/vr-r3/seat-polish-brief.md#L64) keeps `uTuftFeedback.x` strictly for flex/buzz (`cab && tuftFeedbackEnabled && scrubbing ? 1 : 0`), gates the static `CAB_TUFT_OUTWARD_TILT = 0.004` on `uQuestNear.x > 0.5` passed to `bristleTuftInst.material`, and mirrors the static offset on `root` in `readTuftPoseWorld()` whenever `closeUp.inCab` is true.
   - *Spot-check:* [closeUp.ts](file:///private/tmp/mouthlife-quest/src/quest/stage/closeUp.ts#L563-L568) does not include `bristleTuftInst` in `NEAR_FADE_LIT`, so `tuftMat.uniforms.uQuestNear = this.near` and `uniform vec4 uQuestNear;` in `TUFT_FEEDBACK_VERT_PATCH` must both be wired (which matches the brief).

2. **MF-2 (SP.3 — 3-segment `binnacleStruts()` vs. `smoke.mjs` & `questCabParts.test.ts`):** **RESOLVED**
   - [seat-polish-brief.md](file:///Users/jab/MouthLife/reports/quest-handoff/vr-r3/seat-polish-brief.md#L80-L87) names all segments + joint cap `'cab-binnacle-strut'`, tucks the elbow to `(-0.52, -0.21, -0.64)`, updates `tests/questCabParts.test.ts` (replacing the `inColumn > 0` / above-card-top assertions and `STRUT_FRAMES` clearance), and updates `STRUT_POSES` `minSeen` in [smoke.mjs](file:///private/tmp/mouthlife-quest/scripts/quest/smoke.mjs#L8171-L8175) from length `2` to length `3` (`[leftUpper, leftLower, right]`) plus `STRUT_MIN_GAP_PX`.

3. **MF-3 (SP.4 + SP.10 — G2.2 foot-step gate, unlisted tests, Aurora Earth skirt, `uDialTint`):** **RESOLVED**
   - [seat-polish-brief.md](file:///Users/jab/MouthLife/reports/quest-handoff/vr-r3/seat-polish-brief.md#L93-L99) and [seat-polish-brief.md](file:///Users/jab/MouthLife/reports/quest-handoff/vr-r3/seat-polish-brief.md#L223-L237) add `src/quest/stage/skyGlow.ts`, `tests/questCabSkyline.test.ts`, and `tests/questHaze.test.ts` to the file lists; shift `probeZ` to `skylineBackZ - 1`; update G2.2 `hazeChecks` in `smoke.mjs` to assert `< 60` vertical step across `>= 4` tower feet per eye with skirt + translucent haze ON (and `< 60` with haze off, plus `layerDiff > 0` and dial tinting); constrain skirts to `by <= P.baseY + 0.3 && by > P.skirtBottomY` along ground-level bottom edges (excluding Aurora's Earth at `by = -18.6`); and expose `activeDistricts` on `SkyGlow` so `uDialTint` skips the 25% blend when `activeDistricts.length === 0`.

4. **MF-4 (SP.5 — G2.1 `smoke.mjs` moon checks & `setCity` matrix rebuild):** **RESOLVED**
   - [seat-polish-brief.md](file:///Users/jab/MouthLife/reports/quest-handoff/vr-r3/seat-polish-brief.md#L116-L126) updates `g2-sky-moon` (`36°` bearing in Toronto, `fill in [0.28, 0.52]` for `r = 0.35 * C`, terminator & corona checks) and `smoke.mjs:4975` (`36°` bearing + Tokyo/Aurora hidden moon checks), explicitly rebuilds instance `0`'s full matrix (position, `lookAt`, scale `0` vs. non-zero) in `cabSky.setCity(skyHorizonHex, hostId?)`, and updates `cabSkyState.art` in `main.ts`.

5. **MF-5 (SP.8 — `SITE_SHRINK_VERT_PATCH` GLSL, 1-frame `uDepthCue` lag, `questCloseUp.test.ts`):** **RESOLVED**
   - [seat-polish-brief.md](file:///Users/jab/MouthLife/reports/quest-handoff/vr-r3/seat-polish-brief.md#L169-L193) explicitly declares `uniform vec4 uQuestNear;` in `SITE_SHRINK_VERT_PATCH`, computes `qSiteCentre` via `#ifdef USE_INSTANCING`, syncs `closeUp.setDepthCue(cue.start, cue.density)` in `QuestStage.update()` **after** `cue` is computed at line 659 of [QuestStage.ts](file:///private/tmp/mouthlife-quest/src/quest/stage/QuestStage.ts#L659), and updates [questCloseUp.test.ts](file:///private/tmp/mouthlife-quest/tests/questCloseUp.test.ts#L80-L82) to strip `DEPTH_CUE_PATCH` and `SITE_SHRINK_VERT_PATCH`.
   - *Spot-check:* Confirmed in [EntityBatchRenderer.ts](file:///private/tmp/mouthlife-quest/src/engine/render/EntityBatchRenderer.ts#L722-L747) that `siteInst` and `springInst` each own a dedicated `createCrystalLitMaterial` instance.

6. **MF-6 (SP.9 — `0xffffff` shelf vertex color, `cabPaint`, `seamV`, star `TEAL_RETICLE`):** **RESOLVED**
   - [seat-polish-brief.md](file:///Users/jab/MouthLife/reports/quest-handoff/vr-r3/seat-polish-brief.md#L202-L214) lists `tests/questCabParts.test.ts` for RGB livery assertions, introduces `TEST_HOOKS`-only `plainHullLiveryTexture()` for `hideLayer('cabLivery', true)` and recognizes `cab-body-gloss` `vec3(1.0)` livery faces in `cabPaint('mask')` (spot-checked: no other cockpit piece in `src/quest/cockpit/` uses `0xffffff`), moves `seamV` to `v = 0.14` painted before the stencil, and caps star inner-valley lerp at `0.28` toward `#e8fffb` (channel-sum distance `<= 78 < 90` to `TEAL_RETICLE`) while keeping uniform `LAMP_COLORS.gold` on flash.

7. **MF-7 (SP.1 + SP.8 + SP.10 — `tests/questShaderSmoothstep.test.ts` gate):** **RESOLVED**
   - [seat-polish-brief.md](file:///Users/jab/MouthLife/reports/quest-handoff/vr-r3/seat-polish-brief.md#L29), [L49](file:///Users/jab/MouthLife/reports/quest-handoff/vr-r3/seat-polish-brief.md#L49), [L166](file:///Users/jab/MouthLife/reports/quest-handoff/vr-r3/seat-polish-brief.md#L166), [L190](file:///Users/jab/MouthLife/reports/quest-handoff/vr-r3/seat-polish-brief.md#L190), [L223](file:///Users/jab/MouthLife/reports/quest-handoff/vr-r3/seat-polish-brief.md#L223), and [L235](file:///Users/jab/MouthLife/reports/quest-handoff/vr-r3/seat-polish-brief.md#L235) list `tests/questShaderSmoothstep.test.ts` across SP.1, SP.8, and SP.10, use literal `(1.15, 2.6)` in SP.8, and register the SP.1 (`fw`) and SP.10 (`uEnds` / `uEdgeFeather`) calls in `UNDECIDED`.

---

### Should-Fix Resolution Status (6 / 6 Resolved)

- **SF-1 (SP.1 `cabArcMat` color space & switch-frame opacity):** **RESOLVED** ([L46-L47](file:///Users/jab/MouthLife/reports/quest-handoff/vr-r3/seat-polish-brief.md#L46-L47) — ends with `#include <colorspace_fragment>` and syncs `.opacity` in `setCab()`).
- **SF-2 (SP.1 `prewarm.ts` / `main.ts` stand-in type):** **RESOLVED** ([L29](file:///Users/jab/MouthLife/reports/quest-handoff/vr-r3/seat-polish-brief.md#L29), [L48](file:///Users/jab/MouthLife/reports/quest-handoff/vr-r3/seat-polish-brief.md#L48) — `THREE.Mesh` stand-in when `instanced === false` + `'quest-cab-brush-fan'` prewarm check in `smoke.mjs`).
- **SF-3 (SP.5 `paintSkyAtlas` crater clipping):** **RESOLVED** ([L114](file:///Users/jab/MouthLife/reports/quest-handoff/vr-r3/seat-polish-brief.md#L114) — clipped to `r = C * 0.35` disc).
- **SF-4 (SP.9 collar alignment & `FRONT` list):** **RESOLVED** ([L211](file:///Users/jab/MouthLife/reports/quest-handoff/vr-r3/seat-polish-brief.md#L211) — `rodGeometry` along tilted A-pillars + `'cab-pillar-collar'` added to `FRONT` in `smoke.mjs:2671`).
- **SF-5 (SP.9 `cabControls.ts` triangle delta):** **RESOLVED** ([L209](file:///Users/jab/MouthLife/reports/quest-handoff/vr-r3/seat-polish-brief.md#L209), [L258](file:///Users/jab/MouthLife/reports/quest-handoff/vr-r3/seat-polish-brief.md#L258) — `6×8` / `8×4` rings/caps, `~+420` stereo tris).
- **SF-6 (SP.10 `horizonHaze.ts` bounds & signature):** **RESOLVED** ([L235](file:///Users/jab/MouthLife/reports/quest-handoff/vr-r3/seat-polish-brief.md#L235) — 1-arg `haze.update(eye)` compatible, `boundingSphere` Z updated from `skyline.backRowZ / 2`, `activeDistricts` exposed on `SkyGlow`).

---

### Non-Blocking Implementation Notes

- **SP.1 `fw` clamp consistency:** [seat-polish-brief.md](file:///Users/jab/MouthLife/reports/quest-handoff/vr-r3/seat-polish-brief.md#L49) notes `clamp(fwidth(vR), 0.008, 0.04)` to prove `0.90 - fw < 0.955` and `1.0 - fw * 1.5 < 1.0`, whereas the GLSL snippet at [L41](file:///Users/jab/MouthLife/reports/quest-handoff/vr-r3/seat-polish-brief.md#L41) shows `max(fwidth(vR), 0.008)`. Use `clamp(fwidth(vR), 0.008, 0.04)` in the shader so the proof holds at all grazing angles.
- **SP.10 `uEnds` source in `horizonHaze.ts`:** Derive `uEnds` from `skyline.footFaces` (`min x0`, `max x1`, defaulting to `(0, 0)` when empty) rather than `skyGlow`'s `x0/x1` (which are `Infinity / -Infinity` in Aurora and `future_city` per [skyGlow.ts](file:///private/tmp/mouthlife-quest/src/quest/stage/skyGlow.ts#L165-L166)), and add `varying float vX;` to `VERT`/`FRAG` in [horizonHaze.ts](file:///private/tmp/mouthlife-quest/src/quest/stage/horizonHaze.ts#L135-L150).
- **`TEST_ONLY_NAMES`:** Ensure `plainHullLiveryTexture`, `cabBrushFan`, `setEntityDepthCue`, and `entityDepthCueEnabled` (plus any other new `TEST_HOOKS` identifiers) are added to `TEST_ONLY_NAMES` in [smoke.mjs](file:///private/tmp/mouthlife-quest/scripts/quest/smoke.mjs#L1712-L1731).

*(Note: This was a read-only re-review; no files were modified and no tests or plan artifacts were generated.)*
