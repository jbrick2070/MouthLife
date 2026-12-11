# Coding Brief: Seat-Polish Sprint (After G4)

- **Worktree / Branch:** `/private/tmp/mouthlife-quest` (branch `quest`), starting from the accepted G4 head (`cde1531`).
- **Source queue:** [seat-polish-queue.md](seat-polish-queue.md) (10 items synthesized from [g2-graphics-astra.md](g2-graphics-astra.md) and [g2-graphics-neon.md](g2-graphics-neon.md), verified line-by-line against `cde1531`).
- **Scope:** **100% Quest-side only** — edit ONLY `src/quest/`, `scripts/quest/`, and `tests/quest*.test.ts`. **Zero changes** to `src/engine/`, `src/config/`, `src/worlds/`, or `vite.config.ts`. `webParity.mjs` must remain untouched and pass 3/3 (`0` pixels differ, `63/63` files match).
- **Hard invariants:**
  - **≤ 120 stereo draw calls** and **≤ 250,000 stereo triangles** across all **7** pinned budget rows (`parked at spawn`, `driving at Full`, `a disclose with foam`, `facing the skyline`, `closest to the haze`, `dense route + seal`, `all columns visible`).
  - **0** post-prewarm shader links, first texture uploads, or new programs across the full VR tour (including the new cab brush-fan shader).
  - Five-point stars only, all-ages wording, no post-processing, no headset testing, nothing leaves the device.
  - Test-only code strictly inside `if (TEST_HOOKS) { ... }` (or standalone tree-shaken helpers); every new test-only symbol added to `TEST_ONLY_NAMES` in `scripts/quest/smoke.mjs` and verified absent from `dist-quest/`.
  - Every commit ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Do not push or merge.

---

## 0. Overlap Audit Against G3 & G4 (Already Landed)

Before scoping, each recommendation in `g2-graphics-astra.md` and `g2-graphics-neon.md` was verified against HEAD `cde1531`:
- **Already landed in G3 (`852933c`):** Astra #4 (quieter dense plaque in `streetShader.ts`), Neon #5a (far-mound height sink removing screen-door `discard` in `mounds.ts`), Neon #8 (unified five-point star batch + merged static street props), Neon #9 (no 12 m headlamp rebound + boom headlamp suppression + mid-field macro AO/mottle).
- **Already landed in G4 (`cde1531`):** Astra #2 (larger 68 px 2-line balanced goal text in `panelModel.ts` / `DashPanel.ts`).
- **Explicitly rejected by queue:** Neon #2b (moving `GAUGES.azimuthDeg` from `27°` to `31.5°` — Q3a card placement stays fixed).

All **10** remaining queue items below are open at `cde1531`.

---

## 1. The 10 Seat-Polish Items (Verified Against Code)

### SP.1 — Brush fan: feathered working rim (Astra 1, Neon 1)
- **Files:** `src/quest/stage/closeUp.ts`, `src/quest/main.ts` (non-instanced stand-in support for `otherLooks` + test layer toggle `cabBrushFan`), `tests/questCloseUp.test.ts`, `tests/questShaderSmoothstep.test.ts`, `scripts/quest/smoke.mjs`.
- **Problem:** `EntityBatchRenderer`'s `bristleArcMesh` (`RingGeometry(0.68, BRUSH_BASE_RADIUS, 24, 1, -0.5, 1.0)` rotated `-π/2` about X) draws as a flat, hard-edged translucent mint sheet (`MeshBasicMaterial`) whose straight sides slice across enamel and gum.
- **Exact change:**
  1. Keep the exact `RingGeometry` on `fx.bristleArcMesh` untouched so `SWEEP_FAN_REACH` and `bristleFieldPoints()` remain exact.
  2. In `CabCloseUp`, create one cab-only `ShaderMaterial` (`cabArcMat`, `name: 'quest-cab-brush-fan'`, `transparent: true, depthWrite: false, side: THREE.DoubleSide`), swapped onto `fx.bristleArcMesh.material` on `setCab(true)` and restored to `this.table.arcMat` on `setCab(false)`.
  3. Compute polar coords directly in the vertex shader from unscaled `position.xz` (after `-π/2` X-rotation, `length(position.xz)` spans `[0.68, BRUSH_BASE_RADIUS]` and `atan(position.z, position.x)` spans `[-0.5, +0.5]` — zero geometry mutation or extra attributes):
     - `vR = clamp((length(position.xz) - 0.68) / (BRUSH_BASE_RADIUS - 0.68), 0.0, 1.0)`
     - `vTheta = atan(position.z, position.x)`
  4. In the fragment shader:
     - Taper the interior to **~20%** of its present opacity (`float interior = 0.20 * smoothstep(0.0, 0.22, vR) * (1.0 - smoothstep(0.88, 0.94, vR));`).
     - Concentrate the bright working edge in the **outer 10% of radius** (`vR` in `[0.90, 1.0]`), feathered with `fwidth(vR)`:
       ```glsl
       float fw = max(fwidth(vR), 0.008);
       float rim = smoothstep(0.90 - fw, 0.955, vR) * (1.0 - smoothstep(1.0 - fw * 1.5, 1.0, vR));
       ```
     - Feather both straight radial side edges smoothly (`float sideFade = smoothstep(0.0, 0.14, 0.5 - abs(vTheta));`) so no hard straight cutoff appears across the enamel.
     - Add a subtle radial sonic shimmer along the rim when scrubbing (`uScrub > 0.5 && uTime > 0.0`, static under Reduce Motion).
     - End `cabArcMat`'s fragment shader with `#include <colorspace_fragment>` so the mint tint matches `MeshBasicMaterial` sRGB output.
     - Multiply final alpha by `uOpacity` (copied each frame in `CabCloseUp.update()` from `this.cabArcMat.opacity`, which `EntityBatchRenderer.update()` just wrote as `0` zipping / `0.22` idle / `0.62` scrubbing — zero changes to `EntityBatchRenderer.ts`!), and sync `.opacity` between `cabArcMat` and `table.arcMat` inside `setCab()` so the first switch frame never uses stale opacity.
  5. Expose the inactive brush-fan look in `closeUp.otherLooks` (`instanced: false`) so `main.ts` prewarms a plain `THREE.Mesh(l.geometry, l.material)` stand-in (`0` post-prewarm shader links), and add `'quest-cab-brush-fan'` to the prewarm material assertions in `smoke.mjs`.
  6. Register any non-literal `smoothstep(...)` edges (using `fw`) in `tests/questShaderSmoothstep.test.ts` `UNDECIDED` (with a proof that `edge0 < edge1`, e.g., clamping `fw = clamp(fwidth(vR), 0.008, 0.04)` so `0.90 - fw < 0.955` and `1.0 - fw * 1.5 < 1.0` strictly!).
- **Budget:** `+0` stereo calls, `+0` stereo triangles, `+1` prewarmed program (`48 -> 49`).
- **Desk verification:**
  - Unit (`tests/questCloseUp.test.ts`): `setCab(true)` swaps `bristleArcMesh.material` to `quest-cab-brush-fan`, `setCab(false)` restores exact `table.arcMat`, `RingGeometry` untouched, `otherLooks` includes the inactive fan material with `instanced: false`.
  - Smoke (`smoke.mjs`): park over a dirty/clean boundary with fixed cab heading and swing the boom — bright outer rim follows the boom (`≥ 20` rim vs interior opacity ratio), headlamp pool stays with cab, straight radial side edge transition `< 12` channel sum across a 4 px band (no hard sheet step), dirty/clean boundary remains visible through the fan interior, and a real scrub retreats the plaque cleanly at the bristles.

---

### SP.2 — Tufts read as soft tufts (Astra 6, Neon 1)
- **Files:** `src/quest/stage/closeUp.ts`, `tests/questCloseUp.test.ts`, `tests/questScrubFeel.test.ts`.
- **Problem:** `cabTuftGeo = new THREE.CylinderGeometry(0.024, 0.04, 0.46, 6, 1)` produces bright flat circular caps and peg-like vertical silhouettes from the seat.
- **Exact change:**
  1. Keep exact 6-sided, 1-segment cylinder topology and 21 instances (`+0` calls, `+0` triangles).
  2. Narrow upper radius from **`0.024` -> `0.015`** (15 mm) while preserving lower contact radius (`0.04`) and `CAB_TUFT_Y = { root: 0.15, tip: -0.31, height: 0.46 }`.
  3. Blend the upper side-wall vertex normals (`y > 0` and `abs(ny) < 0.9`) **45% toward `(0, 1, 0)`** (re-normalized) once at geometry build time before prewarm, softening the flat-cap rim highlight.
  4. Apply a slight **static outward tilt (`4 mm`, `CAB_TUFT_OUTWARD_TILT = 0.004`)** to the upper ring (`(1.0 - aTipWeight) * side`) inside `TUFT_FEEDBACK_VERT_PATCH`, gated on a **separate cab-only uniform** (`uQuestNear.x > 0.5` passed to `bristleTuftInst.material`) — NEVER overloading `uTuftFeedback.x`, which remains strictly for flex/buzz (`cab && tuftFeedbackEnabled && scrubbing ? 1 : 0`). Thus the static outward tilt stays active at idle, under Reduce Motion, and when `tuftFeedbackEnabled === false`, keeping G4.2's root-stability checks (`toggleTuftFeedback` and clean-vs-loaded `< 1e-6` / `< 0.05 px`) exact. Mirror the same static offset on `root` in `readTuftPoseWorld()` whenever `closeUp.inCab` is true.
  5. Preserve the lower contact tips and the white/mint row pattern (`0xf0fdfa` / `0x5eead4`).
- **Budget:** `+0` stereo calls, `+0` stereo triangles.
- **Desk verification:**
  - Unit: upper radius `0.015`, lower radius `0.04`, exact same triangle/vertex count as before, blended upper normals have `ny > 0.35`, G4.2 root-fixed and clean-zero-flex checks still pass.
  - Smoke: compare idle/scrub crops from the seated tuft pose — smaller flat-cap top area, `21` tufts still pass Q3b `height/width >= 1.5` & open-tuft visibility gates, G4.2 clean-vs-loaded root shift `< 0.5 px` and tip flex intact.

---

### SP.3 — Binnacle struts off the windshield, cards NOT moved (Astra 3; reject Neon's card move)
- **Files:** `src/quest/cockpit/cabParts.ts`, `tests/questCabParts.test.ts`, `scripts/quest/smoke.mjs`.
- **Geometric analysis (verified via exact 3D stereo projection of `DASH_SHELF`, `GOAL_CARD`, `GAUGE_CARD`, and `bristleFieldPoints`):**
  - `GOAL_CARD` (`0.75 m, az 0°, below 20°`) and `GAUGE_CARD` (`0.75 m, az 27°, below 22°`) are **NOT moved** (Q3a placement preserved).
  - A **single straight rod** from `GOAL_CARD`'s outboard back down to `DASH_SHELF` (`y = -0.50, z = -0.41`) cuts straight across the **base** brush fan (`gap = 0 px` at seat and lean-left) because the base fan sits directly between the goal card (`20–25°` down) and shelf (`50°` down) and extends wider left than the goal card.
  - Moreover, at `leanL`/`leanR` `bobUp`, BOTH unmoved cards lie strictly inside the 2D convex hull of `bristleFieldPoints('widest')` (Bass + Overdrive: `x = 217..833, y = 305..524` vs `GOAL_CARD` `x = 386..749, y = 326..396`), so by the Jordan Curve Theorem **no continuous support rod connected to the unmoved goal card can achieve `0/18` widest-fan overlap** (matching the pre-existing note in `smoke.mjs:8117` and `headset-day-list.md:3–5`).
- **Exact change:**
  1. Replace the two high windshield-slashing rods (`STRUT_PILLAR_Y = +0.10`) in `binnacleStruts(D)` with low shelf-mounted supports (all segments + elbow cap named `cab-binnacle-strut` so `xrFirstHit` recognizes them, `STRUT_RADIUS = 0.007`, 8-segment rods merged into `cab-body-rubber` -> **+0 calls**):
     - **Left support (goal card -> shelf front-left, 2 segments):** compact outboard L-bracket leaving the goal card's outboard back below its top (`onCard(GOAL_CARD, -goalSide, 0.80 * goalTop, back)`) out to an outboard elbow tucked inside the cab's `0.56 m` half-width (`(-0.52, -0.21, -0.64)`), then downward/back to the shelf corner `(-0.53, D.topY, D.frontZ + 0.03)` (with a tiny 6-segment joint cap named `'cab-binnacle-strut'` at the elbow).
     - **Right support (gauge card -> shelf front-right, 1 segment):** single straight 8-segment rod from `onCard(GAUGE_CARD, gaugeSide, 0.50 * gaugeTop, back)` directly down to the shelf corner `(0.53, D.topY, D.frontZ + 0.03)`.
  2. Verified projection results:
     - **`0` strut pixels above the goal card top** at seated level-head view (**100% reduction**, exceeding Astra 3's `≥ 70%` target; zero diagonal slashing across skyline, gum horizon, or searchlights!).
     - **`0 / 18` overlaps with the `base` brush fan** across all 18 `seat / leanL / leanR × bob × L/R eye` rows (visibly anchored at both card backs and shelf corners).
     - `widest` (Bass + Overdrive) overlap is measured and logged across all 18 rows (documented on `headset-day-list.md`; visually softened by SP.1's 20%-interior feathered brush fan).
  3. Update `tests/questCabParts.test.ts` (replace the old `inColumn > 0` / above-card-top assertion with assertions verifying shelf attachment at `y === D.topY`, zero samples inside the central `±16°` brush column below the goal card, zero samples above card top at seat, and updated base-fan clearance across `STRUT_FRAMES` while keeping `SWEEP_FAN_REACH` parity) and `scripts/quest/smoke.mjs` (update `STRUT_POSES` `minSeen` array from length `2` to length `3` covering `[leftUpper, leftLower, right]` so segment 2 — the right strut — is explicitly gated at seat and lean-right, adjust `STRUT_MIN_GAP_PX` to the verified shelf-mounted base-fan floor, and add the `cab-binnacle-strut` pixel isolation check confirming `≥ 70%` fewer strut pixels above the goal card top and `0` upper-windshield hits).
- **Budget:** `+0` stereo calls, `+~40` stereo triangles (1 extra 8-segment rod + tiny elbow cap in `cab-body-rubber`).

---

### SP.4 — Skyline setback 4–8 m north for Tokyo & Toronto (Astra 5, Neon 3)
- **Files:** `src/quest/stage/cabSkyline.ts`, `src/quest/stage/horizonHaze.ts`, `src/quest/stage/skyGlow.ts`, `src/quest/stage/skyLife.ts`, `src/quest/stage/QuestStage.ts`, `tests/questCabSkyline.test.ts`, `tests/questHaze.test.ts`, `tests/questSkyLife.test.ts`, `scripts/quest/smoke.mjs`.
- **Problem:** At `frontRowZ = -4.5`, foreground Tokyo façades fill the windshield and clip the Skytree's decks, and Toronto's CN Tower observation pod hits the cab roof ring (`34.6°` elevation). Meanwhile Aurora's extruded Earth/station slabs (`minDepth = 1.5`) read as chunky boxes.
- **Exact change:**
  1. In `cabSkyline.ts`: add pure helper `skylineSetback(hostId)` returning **`6` m** for `'toronto'` and **`4` m** for `'tokyo'` (verified via exact `skylineHeightDeg` against the `25° <= p80 <= 40°` gate; `0` for other cities — adjust Tokyo between `4` and `6` if real triangulated `p80` allows `5` or `6` while staying `>= 25.5°`!). Expose `readonly setback: number`, `readonly frontRowZ: number`, `readonly backRowZ: number`, `readonly skyZ: number`, `readonly minDepth: number` on `CabSkyline`.
  2. Shift `frontRowZ`, `backRowZ`, and `skyZ` by `-setback` so every standing block, window plane (`frontOf(host)`), moving group (`rests`), `footFaces`, `roofs` (and thus all beacon anchors), and `skyGlow` district sky plane moves together while preserving authored bearings and `CAB_SKYLINE_SCALE = 3`.
  3. For `hostId === 'orbit_aurora'`, use crisp orbital block depth `minDepth = 0.25` (instead of `1.5`) so Earth, station wings, and the spacewalk astronaut stay crisp instead of thick slabs.
  4. In `skyLife.ts`: pass `skyline.setback` into `buildSearchlights(worldWidth, setback)` (shifting `BEAMS[i].z` by `-setback` so beam feet stay strictly between `backRowZ` and `skyZ`). Update `horizonHaze.ts` bounding sphere Z and `smoke.mjs` `hazeChecks` `probeZ` (`skyline.backRowZ - 1`).
- **Budget:** `+0` stereo calls, `+0` stereo triangles (remeasure all 7 budget rows after setback).
- **Desk verification:**
  - Unit (`questCabSkyline.test.ts`, `questSkyLife.test.ts`): all art cities pass `25° <= p80 <= 40°`, Tokyo & Toronto blocks/roofs/beacons/beams reflect their exact setback, Aurora uses `minDepth = 0.25`.
  - Smoke: for both Toronto and Tokyo, sample start + 2 reachable route poses with level head (`pitch = 0`) — at least 2 of 3 poses show the identifying tower upper profile (CN Tower main pod & SkyPod; Skytree upper observation decks) clear of the roof ring and top crop in both eyes; lit windows and haze remain aligned to host façades; retain one close looming pose.

---

### SP.5 — Moon: soft terminator, softer dark-side craters, corona, per-city azimuth offset, single moon in Tokyo & Aurora (Astra 7, Neon 6)
- **Files:** `src/quest/stage/cabSky.ts`, `src/quest/stage/skyLook.ts`, `src/quest/main.ts`, `tests/questSky.test.ts`, `scripts/quest/smoke.mjs`.
- **Problem:** The moon disc is flatly lit with uniform dark spotted craters, zero atmospheric halo, sits near/behind Toronto's CN Tower tip at `az = 24°`, and duplicates the 2D moons already drawn in `tokyo.txt` (line 19) and `orbit_aurora.txt` (lines 28–31).
- **Exact change:**
  1. In `cabSky.ts` (`paintSkyAtlas`): keep the 256×128 atlas (`SKY_ATLAS.cell = 128`).
     - Draw a soft warm radial **lunar corona** from the disc edge (`r = C * 0.35`) out to `C * 0.49` fading smoothly to alpha `0` (corners strictly clear).
     - Draw the moon disc at `r = C * 0.35` with a broad, soft directional **terminator** (upper-left warm cream `#fffaf0` smoothly shading across a curved limb gradient to cool-warm shadow `#8d8576` on the lower-right dark side).
     - Clip all crater draws to the `r = C * 0.35` moon disc (`ctx.save(); ctx.beginPath(); ctx.arc(cx, cx, r, 0, Math.PI * 2); ctx.clip(); ... ctx.restore()`) so craters never bleed into the `0.35..0.49` corona ring, and scale crater contrast by illumination along the terminator axis so dark-side craters are significantly softer (`alpha 0.25–0.35` vs `0.65` on lit side).
  2. In `skyLook.ts`:
     - Increase `MOON.size` from `7.5°` -> **`9.5°`** so the `0.35 / 0.50` solid disc spans **`~6.65°`** (matching G2's apparent disc) surrounded by a gentle `~1.4°` corona.
     - Add pure helper `moonForCity(hostId)`:
       - Per-city azimuth: **`toronto` -> `36°`** (`+12°` offset from `24°`, verified to clear Toronto's CN Tower tip by `> 1.5` moon diameters across Toronto route poses after SP.4's 6 m setback); default `24°`.
       - Single-moon rule: **`tokyo` and `orbit_aurora` -> `visible: false`** (their skyline drawings already draw a moon).
  3. In `cabSky.ts` (`setCity(skyHorizonHex, hostId?)`): **rebuild instance `0`'s full matrix (position, `lookAt(0,0,0)`, and full non-zero scale when `visible`, or scale `0` when `!visible`)** on every city switch so returning from `tokyo` or `orbit_aurora` always restores the moon cleanly (`art.instanceMatrix.needsUpdate = true`). Update `main.ts` `cabSkyState.art` to report the mounted city's live moon bearing, scale/size, and visibility (passing `city.cartridge.hostId` into `cabSky.setCity`).
- **Budget:** `+0` stereo calls, `+0` stereo triangles.
- **Desk verification:**
  - Unit (`questSky.test.ts`): `moonForCity('toronto').azimuth === 36`, `moonForCity('tokyo').visible === false`, `moonForCity('orbit_aurora').visible === false`, default `24°` & visible, `cabSky.setCity` updates instance 0 matrix, zeroes scale for Tokyo/Aurora, and restores full scale when switching back to Toronto.
  - Smoke (`smoke.mjs`):
    - Update `cabSkyChecks` `g2-sky-moon` to aim at the mounted city's moon bearing (`36°` in Toronto), adjust the disc-fill gate for the new `r = 0.35 * C` solid disc (`pi * 0.35^2 = 0.385`, `fill in [0.28, 0.52]` at `d >= 60`) while adding explicit checks for the directional terminator (`lit upper-left > shaded lower-right + 35` channel sum) and soft lunar corona outside the solid disc (`+10..+50` over bare dome, corners `< 20`).
    - Update snap-turn check (`smoke.mjs:4975`) to check Toronto's `36°` bearing + invariance across snap turn, verify ≥ 1 apparent moon diameter of clearance from CN Tower tip in both eyes at ≥ 2 of 3 Toronto route poses, and verify Tokyo (`world_3`) and Aurora (`world_5`) have `cabSky` moon hidden (`visible === false`, scale `0`).

---

### SP.6 — Near-gum zebra rings & specular blowout in `gumShader.ts` (Neon 4)
- **Files:** `src/quest/stage/gumShader.ts`, `tests/questGum.test.ts`, `scripts/quest/smoke.mjs`.
- **Problem:** Near the north kerb (`< 4 m`), `N += vec3(qgFold - 0.5, 0.0, 0.5 - qgFold) * (0.7 * qgFoldAmt)` tilts normals ±20° diagonally and `sin(uMotionTime * 0.7 + qgFold * 9.0)` wraps through multiple `2π` cycles, creating pink-and-white zebra rings and whiteout specular hotspots.
- **Exact change:**
  1. Keep all 7 anchors in `GINGIVA_GUM_PATCHES` verbatim so `tests/questGum.test.ts`'s byte-exact `unpatch()` guard passes unchanged.
  2. In `folds in the normal` (`qgFoldAmt > 0.0`):
     - Sample a second tap offset along the horizontal tangent (`float qgFold2 = gnoise((vWorldPos + vec3(0.18, 0.0, 0.18)) * vec3(1.30, 0.40, 1.30)); float qgSlope = qgFold - qgFold2;`) and perturb `N` gently with amplitude **`0.24`** (`N = safeUnit(N + vec3(qgSlope, 0.0, -qgSlope) * (0.24 * qgFoldAmt));`) so folds read as soft vertical gingival pleats.
  3. In `wet sheen` (`qgFoldAmt > 0.0`):
     - Lower phase frequency from `qgFold * 9.0` -> **`qgFold * 2.6`**, lower gain from `0.8` -> **`0.30`**, and cap `broad = min(broad, 0.26);` so close gum stays velvety-wet without specular blowout.
  4. Leave the `6–14 m` far-field stipple/glint fade & skip branch untouched.
- **Budget:** `+0` stereo calls, `+0` stereo triangles (+1 cheap `gnoise` only inside `< 6 m` gum pixels).
- **Desk verification:**
  - Unit (`questGum.test.ts`): all existing anchor, far-skip, and table-identity guards pass unchanged.
  - Smoke (`smoke.mjs`): all existing G2.4 gates stay green (far 2 mm shimmer, 20 mm sway, 2 m near-fold `median >= 6`, fine-detail preservation `>= 0.85`), PLUS new near-gum check confirming 98th-percentile summed RGB `< 640` (no whiteout blowout) and smooth luminance without zebra rings.

---

### SP.7 — Horizon star extinction & IGN dither on sky dome (Neon 6)
- **Files:** `src/quest/stage/cabSky.ts`, `tests/questSky.test.ts`, `scripts/quest/smoke.mjs`.
- **Problem:** White star dots punch straight down through bright horizon haze to `y = -0.12`, and the dark sky-dome gradient exhibits 8-bit colour banding.
- **Exact change:**
  1. In `STAR_VERT`: multiply `vBright` by `smoothstep(0.04, 0.26, normalize(position).y)` so stars fade smoothly to zero near the horizon (`< 2.3°`) and stay at `1.0` above `15°` (leaving G2.1's `25°–70°` star-size tests 100% unchanged).
  2. In `DOME_FRAG`: add 1-line Interleaved Gradient Noise (IGN) dither **after** `#include <colorspace_fragment>`:
     ```glsl
     float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
     gl_FragColor.rgb += (ign - 0.5) / 255.0;
     ```
     Applying `±0.5 / 255.0` in post-sRGB output space eliminates 8-bit banding cleanly with ≤ 1 LSB perturbation and zero dark-sky brightness bias.
- **Budget:** `+0` stereo calls, `+0` stereo triangles.
- **Desk verification:**
  - Unit (`questSky.test.ts`): verify `STAR_VERT` horizon extinction smoothstep and `DOME_FRAG` IGN dither line.
  - Smoke (`smoke.mjs`): in `future_city` / Toronto facing south, star-on vs star-off max pixel change in the `0°–2°` band above the gum horizon is `< 2` (stars extinguished at horizon), while all G2.1 `25°–70°` star-size, clamp, and gradient colour gates remain green.

---

### SP.8 — Cab entity depth cue for far colonies & springs + near colony shrink (Neon 5)
- **Files:** `src/quest/stage/closeUp.ts`, `src/quest/stage/QuestStage.ts`, `src/quest/main.ts` (`TEST_HOOKS` depth-cue toggle), `tests/questCloseUp.test.ts`, `tests/questShaderSmoothstep.test.ts`, `scripts/quest/smoke.mjs`.
- **Problem:** Far colonies (`siteInst`) and salivary springs (`springInst`) lack atmospheric depth cue and read as overly dark stickers over the fogged enamel; a colony right under the dash dissolves into a large screen-door stipple pyramid.
- **Exact change (100% Quest-side in `closeUp.ts`, never editing `EntityBatchRenderer.ts`):**
  1. Add `readonly depthCue: THREE.IUniform<THREE.Vector2> = { value: new THREE.Vector2(1000, 0) }` and `setDepthCue(start: number, density: number)` to `CabCloseUp`. Sync `this.closeUp.setDepthCue(cue.start, cue.density)` in `QuestStage.update()` **after** `cue` is computed at line 659 (eliminating any 1-frame lag behind `enamel.material.uniforms.uDepthCue`), gated off at the table via `uQuestNear.x > 0.5`.
  2. Patch `siteInst` and `springInst` fragment shaders (`DEPTH_CUE_PATCH`, anchored on `void main() {` for `uniform vec2 uQuestDepthCue;` and `gl_FragColor = vec4(col, uOpacity);`) to apply the exact `OralLighting.ts` depth cue when `uQuestNear.x > 0.5`:
     ```glsl
     if (uQuestNear.x > 0.5) {
       float qBeyond = max(0.0, distance(cameraPosition, vWorldPos) - uQuestDepthCue.x);
       col = mix(vec3(0.045, 0.095, 0.145), col, exp2(-qBeyond * uQuestDepthCue.y));
     }
     ```
  3. Patch `siteInst`'s vertex shader (`SITE_SHRINK_VERT_PATCH`, anchored on `void main() {` and `vec4 localPos = vec4(position, 1.0);`, gated by `uQuestNear.x > 0.5`):
     - Explicitly declare `uniform vec4 uQuestNear;` in the vertex shader (`LIT_PROP_VERT` does not declare it) and bind `m.uniforms.uQuestNear = this.near`.
     - Compute `qSiteCentre` via `#ifdef USE_INSTANCING` (matching `NEAR_FADE_WHOLE_VERT_PATCH`):
       ```glsl
       if (uQuestNear.x > 0.5) {
         vec3 qSiteCentre = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
         #ifdef USE_INSTANCING
           qSiteCentre = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
         #endif
         float qSiteDistM = length(qSiteCentre.xz - cameraPosition.xz) * uQuestNear.y;
         localPos.xyz *= mix(0.55, 1.0, smoothstep(1.15, 2.6, qSiteDistM));
       }
       ```
       Using literal `1.15, 2.6` keeps `questShaderSmoothstep.test.ts` green automatically!
     - Between `2.6 m` and `1.6 m`, the colony visibly scales down (`1.0 -> ~0.70`) **before** the dither dissolve starts at `1.6 m`, reaching `0.55` at `1.15 m`.
  4. Expose a `TEST_HOOKS`-only toggle (`setEntityDepthCue(on)` / `entityDepthCueEnabled`, listed in `TEST_ONLY_NAMES`) so `smoke.mjs` can measure the exact pixel delta on far colonies/springs.
  5. Update `tests/questCloseUp.test.ts` to also strip `DEPTH_CUE_PATCH` and `SITE_SHRINK_VERT_PATCH` during byte-exact shader restoration checks on `siteInst` and `springInst`.
- **Budget:** `+0` stereo calls, `+0` stereo triangles.
- **Desk verification:**
  - Unit (`questCloseUp.test.ts`): verify byte-exact anchor restoration for both `DEPTH_CUE_PATCH` (on `siteInst` & `springInst`) and `SITE_SHRINK_VERT_PATCH` (on `siteInst`), verify `uQuestNear.x == 0` disables both at the table, and verify `colonyNearScale(distM)` pure math (`1.0` at `>= 2.6 m`, `< 0.85` at `1.8 m` before dissolve starts, `0.55` at `<= 1.15 m`).
  - Smoke (`smoke.mjs`): (a) on a far colony & spring (`> 28 m` away, e.g. from Toronto start facing east), toggling `entityDepthCue` shifts their mean RGB toward `(11, 24, 37)` (`≥ 10` channel sum diff), while table view diff is `0`; (b) approaching a colony to `1.8 m` (still `100%` un-dissolved above `1.6 m`), projected bounding height shrinks cleanly (`≤ 0.82×` unshrunk reference) before dissolve starts.

---

### SP.9 — Cab interior craft: livery contrast & uncovered chevrons, two-tone gloves, pillar collars, antenna star gradient (Neon 7)
- **Files:** `src/quest/cockpit/cabLivery.ts`, `src/quest/cockpit/cabParts.ts`, `src/quest/cockpit/cabControls.ts`, `src/quest/cockpit/cabLamps.ts`, `src/quest/main.ts` (`TEST_HOOKS` unpainted-hull livery control & `cabPaint('mask')`), `tests/questCabParts.test.ts`, `tests/questCabControls.test.ts`, `tests/questCabLamps.test.ts`, `scripts/quest/smoke.mjs`.
- **Exact change:**
  1. **Livery contrast & uncovered chevrons (`cabLivery.ts`, `cabParts.ts`, `main.ts`):**
     - In `cabParts.ts` (`prepare()`): set vertex colour to `0xffffff` ONLY on the `+y` face (`i = 8..11`) of `livery: 'shelf' | 'sill'` pieces so the `512×512` sRGB atlas carries true colour on the shelf/sill tops while `LIVERY_UV.neutral` stays pure white `(255, 255, 255, 255)` for every other gloss part (zero extra draw calls).
     - In `cabLivery.ts`: paint `HYDRA_COLORS.hull` (`#1e40af`, shaded `0.86×` ground with `#0d1e54` panel grooves & subtle speckle) directly into the shelf/sill regions; shift `seamV` to `v = 0.14` (and paint the stencil AFTER seams so no groove bisects the text); draw a crisp **pale-cyan (`#67e8f9`) `HYDRA-1` stencil** in the open central shelf bay (`u = 0.34..0.66, v = 0.22..0.42`, clear of both control boots at `u ≈ 0.14` and `0.86` and clear of `cab-grip`); add a slim cyan accent pinstripe; and place the **chevron strip at `u = 0.20..0.80, v = 0.52..0.64`** — strictly behind `cab-grip` (`v = 0.683..0.917`) so 100% of the chevrons are uncovered!
     - In `main.ts` (`if (TEST_HOOKS)`): export a small `plainHullLiveryTexture()` helper (flat `HYDRA_COLORS.hull` in `shelf`/`sill`, pure white in `neutral`) used ONLY by `hideLayer('cabLivery', true)` so hiding livery renders genuine unpainted hull blue on the shelf instead of solid white (keeping `cabPaintChecks` Lambert/flat/matcap spread and `g1-livery` median diff completely honest), and recognize `cab-body-gloss` livery faces (`distance(color, vec3(1.0)) < 0.01`) inside `cabPaint('mask')`.
  2. **Two-tone gloves (`cabControls.ts`):**
     - Return tagged part colours from `gloveParts(at, inner)`: deep navy cuff (`HYDRA_COLORS.hull = 0x1e40af`), darker teal palm (`0x0e7490`), bright cyan dorsal mitten & thumb (`HYDRA_COLORS.trim = 0x22d3ee`), plus a slim cyan wrist ring (`6×8` segs) and warm-gold top cap (`0xfacc15`, `8×4` segs) on the stick knob / lever handle. Keep each control mesh `< 1200` triangles and `> 36°` off-nose (`questCabControls.test.ts`).
  3. **Pillar collars & antenna-base boss (`cabParts.ts` `buildFrame`):**
     - Add 4 compact satin collar sleeves (`rodGeometry` aligned strictly along the tilted A-pillar vectors, radius `0.025`, 10-sided, named `'cab-pillar-collar'`) where the two A-pillars join the roof ring and dash shelf corners, plus 1 compact satin antenna-base boss (`'cab-antenna-boss'`) on the roof ring at `(0, roofY, -0.58)` (merged into `cab-body-satin`, 0 extra calls). Add `'cab-pillar-collar'` to `FRONT` in `smoke.mjs:2671` so Aurora's steepest-climb ray check recognizes it.
  4. **Antenna star radial gradient (`cabLamps.ts`):**
     - Keep the exact `fivePointStarShape` 10-point outline (`questCabLamps.test.ts` outline guard unchanged; note `ExtrudeGeometry` has vertices at `r = 0.47 * outer` inner valleys and `1.0 * outer` tips).
     - Precompute normalized radial factor per vertex (`0` at inner valleys -> `1` at outer tips). During normal mint/teal operation, brighten inner-valley vertices gently toward white-mint (`lerp(look.color, 0xe8fffb, (1 - rNorm) * 0.28)` — keeps channel-sum distance to `TEAL_RETICLE` `<= 78 < 90` so `g1-star-on` `STAR_MIN_SHARE >= 0.25` stays safely green while visibly brightening the core over the saturated `#5eead4` tips!); during a gold flash, keep crisp uniform `LAMP_COLORS.gold` (preserving `questCabLamps.test.ts` flash vertex assertion).
- **Budget:** `+0` stereo calls, `~+420` stereo triangles.
- **Desk verification:**
  - Unit: RGB livery contrast + pure-white neutral corner; multi-colour glove vertex attributes + `< 1200` tris + `> 36°`; collar sleeves & antenna boss present in `cab-body-satin`; star core vertices brighter than tip vertices while outline remains exact 5-point star.
  - Smoke: in `g1-dash-closeup` / `cab-livery`: `HYDRA-1` stencil pixels exceed surrounding shelf by `≥ 45` channel sum, uncovered chevron band changes `≥ 20` median on `cabLivery` toggle; glove crops show `≥ 2` distinct colour bands with luminance spread `≥ 45`; pillar collar sleeves & antenna star core-to-tip gradient visible in `g1-antenna-up`.

---

### SP.10 — Foundation skirts, drop flat `@prop` wafers, translucent tinted foot haze (Neon 3)
- **Files:** `src/quest/stage/cabSkyline.ts`, `src/quest/stage/horizonHaze.ts`, `src/quest/stage/skyGlow.ts`, `src/quest/stage/QuestStage.ts`, `tests/questCabSkyline.test.ts`, `tests/questHaze.test.ts`, `tests/questShaderSmoothstep.test.ts`, `scripts/quest/smoke.mjs`.
- **Problem:** Buildings stop at `baseY = -0.6` and float above the gum sightline from high ground, forcing `HAZE_ROW_ALPHA.foot` to be an opaque `[1, 1, 0]` flat cyan/purple tape strip; meanwhile flat `0.12`-thick `@prop` wafers on the kerb clash with G3's 3D `.mlp` kerb lamps.
- **Exact change:**
  1. **Foundation skirts (`cabSkyline.ts`):**
     - Add `skirtBottomY: -3.4` to `CAB_SKYLINE_PLACE`.
     - For every ground-touching standing block with `p.group === 0 && !p.light && by <= P.baseY + 0.3 && by > P.skirtBottomY` (excluding Aurora's Earth curve whose `by = -18.6 < skirtBottomY`!), extrude front and side foundation-skirt quads straight down from each actual ground-level bottom edge (`ay <= b.minY + 0.1 && byEdge <= b.minY + 0.1` on `outline(p.tris)`, avoiding overhanging upper spans!) from `y = mappedY` down to `y = P.skirtBottomY` (`-3.4`) into the same `base` bucket. Shade the top edge at the block's exact foot colour (`CAB_SKYLINE_DEPTH.foot`, zero artificial seam at `baseY`) smoothly darkening to `0.45×` at `-3.4` (and back-row horizon-lerped identically to the block).
  2. **Drop flat `@prop` wafers (`cabSkyline.ts`):**
     - Keep Step 1's backdrop material-matching walk 100% intact (strict validation against `CitySkylineBackdrop` preserved).
     - Remove Step 3's roadside `@prop` wafer generation loop (`anchors.forEach(...)`), eliminating all 2D cutout kerb wafers (`-400` to `-600` stereo tris). Update `tests/questCabSkyline.test.ts` to assert `0` `@prop` vertices and use `sky.backRowZ` / `sky.frontRowZ`.
  3. **Translucent tinted foot haze (`horizonHaze.ts`, `skyGlow.ts`, `QuestStage.ts`):**
     - Expose `readonly activeDistricts: readonly number[]` (or `readonly activeCount: number`) on `SkyGlow` so only real mounted district sky dials are averaged — never unused `0` slots or Aurora/`future_city` empty skies!
     - Lower `HAZE_ROW_ALPHA.foot` from `[1, 1, 0]` -> **`[0.62, 0.50, 0]`** (never opaque tape!).
     - Add uniforms `uDialTint` (`vec3`, defaulted to `uGlow` so 1-arg `haze.update(eye)` in `questHaze.test.ts` stays backward-compatible; updated zero-allocation in `haze.update(eye, skyGlow.dials, skyGlow.activeDistricts)` when `activeDistricts.length > 0`, blending `uGlow` 25% toward the active average dial colour; skipped when `activeDistricts.length === 0` so Aurora's haze is never darkened!) and `uEnds` (`vec2(x0, x1)`) with `uEdgeFeather` (`GLOW_FEATHER = 24`) for smooth lateral edge feathering (`smoothstep(uEnds.x, uEnds.x + uEdgeFeather, vX) * (1.0 - smoothstep(uEnds.y - uEdgeFeather, uEnds.y, vX))`, registered in `tests/questShaderSmoothstep.test.ts` `UNDECIDED`). Update `geometry.boundingSphere` Z from `skyline.backRowZ / 2`.
     - **G2.2 Foot gate & `smoke.mjs`:** Update `smoke.mjs:5130` `probeZ` to `skylineBackZ - 1` (respecting Toronto's 6 m setback!). Because seamless skirts remove the old `-0.6` building-to-sky cliff (so `off > 120` no longer occurs at `baseY = -0.6` when haze is hidden), update `smoke.mjs` `hazeChecks` to verify **all** visible tower-foot columns (`>= 4` per eye at `feetPose`) have `verticalStep(feetOn) < 60` with translucent haze (`HAZE_ROW_ALPHA.foot[0] <= 0.72`), AND verify `verticalStep(feetOff) < 60` (proving the skirt eliminates the floating gap even with haze off!) while `skyHaze` on/off still visibly softens the lower skyline (`layerDiff > 0`) and live `skyGlow` dial brightening (`0.12 -> 1.0`) tints the foot haze. Update `tests/questHaze.test.ts` to use `sky.frontRowZ`/`sky.backRowZ`/`sky.minDepth` and expect the new haze uniforms (`uGlow`, `uDialTint`, `uEnds`, `uEdgeFeather`).
- **Budget:** `+0` stereo calls, `~−200` to `+100` stereo triangles net (skirts offset by removing `@prop` wafers).
- **Desk verification:**
  - Unit (`questCabSkyline.test.ts`, `questHaze.test.ts`, `questShaderSmoothstep.test.ts`): verify `0` `@prop` wafer vertices in `CabSkyline`, verify ground-touching blocks reach `skirtBottomY = -3.4` (and Aurora Earth stays untouched), verify `HAZE_ROW_ALPHA.foot[0] <= 0.72` (`0.62` target), `uDialTint` skips empty skies (`activeDistricts.length === 0`), zero-allocation `update()`, column span `<= 6°`, smoothstep guard passes.
  - Smoke (`smoke.mjs`): G2.2 haze area (`<= 8%`), column span (`<= 6°`), glow top-edge step (`<= dome + 6`), translucent foot-step gate (`< 60` across `>= 4` visible tower feet per eye with skirt + translucent haze ON and `layerDiff > 0`), zero `@prop` wafer pixels on Toronto's north kerb, and live `skyGlow` dial brightening visibly tints the foot haze (`dials 0.12 -> 1.0`).

---

## 2. Budget & Prewarm Ledger (Projected vs. Hard Cap)

Hard cap: **≤ 120 stereo calls** and **≤ 250,000 stereo triangles** in every row; **0** post-prewarm links/uploads/new programs.

| Item | Stereo Calls Δ | Stereo Tris Δ | Prewarm Programs Δ | Notes |
| --- | ---: | ---: | ---: | --- |
| SP.1 Feathered brush fan | `0` | `0` | `+1` | Prewarmed via `closeUp.otherLooks` (`instanced: false`) |
| SP.2 Soft tapered tufts | `0` | `0` | `0` | Same 6-sided topology & 21 instances |
| SP.3 Shelf binnacle struts | `0` | `~+40` | `0` | Merged into `cab-body-rubber` |
| SP.4 Tokyo & Toronto setback | `0` | `0` | `0` | Remeasure all 7 rows after frustum shift |
| SP.5 Upgraded moon & 1-moon | `0` | `0` | `0` | Same 256×128 atlas & 13-instance `cabSky.art` |
| SP.6 Gum shader fix | `0` | `0` | `0` | Same 7 anchors; `< 6 m` branch only |
| SP.7 Star horizon fade & dither | `0` | `0` | `0` | Same `cabSky` dome & star shaders |
| SP.8 Entity depth cue & shrink | `0` | `0` | `0` | Same `siteInst` & `springInst` shaders |
| SP.9 Livery, gloves, collars, star | `0` | `~+420` | `0` | Merged into existing cab draws |
| SP.10 Skirts, drop `@prop`, haze | `0` | `−200..+100` | `0` | Skirts offset by removing `@prop` wafers |
| **Total projected delta** | **`+0`** | **`+260..+560`** | **`+1` (`48→49`)** | **Worst row stays ~`116 / 120` calls & `~179.4k / 250k` tris** |

---

## 3. Before/After Screenshot Plan (`reports/quest-handoff/seat-polish/` & `before/`)

Capture identical pinned poses at base head `cde1531` (`before/`) and final Seat-Polish head (`seat-polish/`):
1. `sp-brush-fan-tufts.png` — Seated scrubbing pose over a dirty/clean boundary with boom off-axis (shows SP.1 feathered working rim + headlamp separation + SP.2 soft tapered tufts).
2. `sp-windshield-struts.png` — Seated level-head view facing north in Toronto (shows SP.3 struts off the windshield, SP.4 CN Tower framing, SP.5 moon clear of tower, SP.10 skirts + translucent tinted haze + zero `@prop` wafers).
3. `sp-tokyo-skyline.png` — Tokyo landmark route pose (shows SP.4 setback framing Skytree decks + SP.5 single moon + SP.10 grounded skirts & tinted haze).
4. `sp-moon-sky.png` — Looking up at Toronto moon & sky gradient (shows SP.5 terminator/soft dark craters/corona + SP.7 dithered dome & horizon star extinction).
5. `sp-near-gum.png` — Close north-kerb gum pose `< 3 m` (shows SP.6 velvety wet pleats with zebra rings & whiteout gone).
6. `sp-far-entities-near-colony.png` — Toronto east view showing far colony/spring atmospheric depth cue (SP.8) + close colony approach at `1.8 m` (`sp-colony-shrink.png`) showing pre-dissolve shrink.
7. `sp-cab-craft.png` — Dash & controls close-up (shows SP.9 pale-cyan `HYDRA-1` stencil, uncovered chevrons, two-tone gloves) + `sp-pillar-star.png` (pillar collars, antenna boss, star radial core glow).
8. `sp-aurora-skyline.png` — Station Aurora north view (shows SP.4 crisp thin orbital depth + SP.5 single moon).

---

## 4. Commit & Exit QA Plan

- **Commit cadence:** 4–6 logical commits (e.g., SP.1+SP.2 brush & tufts; SP.3 shelf struts + SP.9 cab craft; SP.4+SP.10 skyline setback, skirts, drop `@prop`, tinted haze; SP.5+SP.7 sky & moon; SP.6+SP.8 gum & entity depth/shrink; SP QA & smoke tests), each ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Independent review:** Pre-code review of this brief + post-code independent exact-diff & before/after visual review via `agy` (`gemini-4-hydrogen-high` + `claude-sonnet-5-5-medium`) until **APPROVE**.
- **Full exit QA marathon (at final approved head):**
  - `npx tsc --noEmit` (`0` errors)
  - `npx vitest run` (all passing)
  - `npm run build`, `npm run build:quest`, `npm run build:quest:test` (`0` warnings, `0` leaked test-only names, `0` recordings)
  - `smoke.mjs --dist` × 3 consecutive
  - `webParity.mjs` × 3 consecutive (`63/63` files, `0` pixels differ)
  - `smoke.mjs --dist-test` × 3 consecutive (sequential)
  - `smoke.mjs` (dev) × 3 consecutive (sequential)
- **Deliverables:** `reports/quest-handoff/seat-polish-report.md`, appended Q4 checks in `vr-r3/headset-day-list.md`, and disk cleanup (`dist*` and large logs deleted, `/private/tmp/pw` kept intact, `0` stray processes).
