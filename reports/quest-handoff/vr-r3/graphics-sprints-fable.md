# MouthLife Quest: graphics sprints G1 to G3 (art lead's plan)

Read-only study of `/private/tmp/mouthlife-quest` (branch `quest`, at 23337a8) and the seat
screenshots in `q3b/shots-final/`. Nothing here was built or run. Costs are estimates from the
code, to be confirmed by the smoke script's budget rows.

## 0. What the seat looks like now, and what that tells us

From `cab-parked.png`, `cab-driving.png`, `q3b-skyline-north-toronto.png`, `q3b-aurora-from-cab.png`,
`q3b-no-art-city-from-cab.png`, `cab-after-seal.png`:

1. **The cab is the weakest thing on screen.** The dash shelf is one flat saturated-blue box with a
   cyan strip (`CabShell.ts:136-140`); pillars are plain dark rods (`:165`); the roof ring is a plain
   cyan torus (`:167`). Every part is `MeshLambertMaterial` with a little self-glow (`:51-54`). It
   fills the bottom fifth of the view all the time and has no highlight, no texture and no detail.
2. **The dash panel floats.** `DashPanel` draws two cards with `depthTest: false` at 0.75 m
   (`DashPanel.ts:59-68`); nothing holds them. They hover over the bristles, which is the one place
   the player must look.
3. **No hands, no controls, nothing moves inside.** `main.ts` reads gamepads only (`:913-930`); no
   controller or glove is drawn. The design promises "drawn gloves on a dash stick and lever"
   (quest-cockpit.md §3).
4. **The sky is a dark dome with 1,200 white dots** (`madeWorld.ts:35-93`). Stars are 1.5 to 5.5
   *pixels* (`:66`, `gl_PointSize`), so they are specks in a headset. No moon, no glow, no motion.
5. **The skyline is good shapes with a hard foot.** Blocks are drawn with the backdrop's
   `MeshBasicMaterial` (`CitySkylineBackdrop.ts:184`), so they take no depth cue; they meet the gum
   wall in a hard line, and the sky behind them is a flat band (the district sky quads at
   `cabSkyline.ts` `skyZ: -18`) that ends in a visible straight edge against the dome.
6. **A city with no art is a bare plain** (`q3b-no-art-city-from-cab.png`): floor, a low red kerb,
   stars. Nothing stands up between 2 m and the horizon except entities.
7. **Light never pools.** The headlamp is a term in the enamel shader (`OralLighting.ts:61`), but
   nothing on screen says "my lamp": no lamp on the cab, no visible beam, no warm patch that reads
   as ours.

Budget facts I am planning against:

- The brief gives 98–112 calls and 145–173k triangles. The last smoke log I can see
  (`q3b/smoke-cab-15.log:107-110`) prints 98–112 calls and **217k–274k** stereo triangles, three of
  four poses over 250k. Whichever is current, triangles are the tight number, not calls. Every item
  below states its triangles, and G1 starts with a reclaim (G1.0).
- Calls: about 8–22 spare. The three sprints together add **+9 calls** in the cab (table below).
- MSAA is already on. three r174 passes `antialias` to the `XRWebGLLayer` and asks for 4 samples on
  the projection layer (`node_modules/three/src/renderers/webxr/WebXRManager.js:285, 351`), and the
  renderer is created with `antialias: true` (`main.ts:419`). `setPixelRatio` (`main.ts:427`) does
  not apply in XR. So "turn on MSAA" is a verify item, not a build item (G1.1).

Rules that apply to every item:

- Quest side only: `src/quest/**`, `tests/quest*.test.ts`, `scripts/quest/smoke.mjs`. Nothing under
  `src/engine/` or `src/config/` is edited. Shared shaders are changed only through anchor patches
  on the Quest's own material instances, as `streetShader.ts` does, with the same vitest guard.
- No post-processing pass. Halos are small additive quads; "bloom" is never a full-screen blur.
- Everything new in the cab is opaque and drawn at `SHELL_ORDER` (`CabShell.ts:48`) so it hides
  enamel pixels and saves fill. Blended things are small and listed in the fill table (§4).
- Five-point stars only. Any pointed shape is built by one shared `fivePointStar()` helper (lifted
  from `CabShell.ts:244-250`), and a vitest asserts its outline has 10 vertices. The sky's stars stay
  round soft dots (`madeWorld.ts:81-86`); the moon and lamp stars use the helper.
- Every new visible layer gets a name in `QuestTestLayer` (`main.ts:264`) so the smoke script can
  shoot one pinned frame with and without it (the existing hide hook, `main.ts:1143, 1922-1926`) and
  measure the difference with the existing `maxChange` / `medianChange` / `colourShares` helpers
  (`scripts/quest/smoke.mjs:718, 750, 1074`). An item whose on-minus-off difference is zero fails.
- Every new geometry builder returns a `{ group, dispose }` and takes plain data, so a later GLB can
  replace the procedural mesh behind the same function (see §5).

---

## G1. "The cab becomes a place" (about one coder-day)

The cab is on screen every frame, a metre from the eye, drawn first. Money spent here is seen
always, and it costs almost no fill because it replaces enamel pixels.

### G1.0 Triangle reclaim (do first, 30 minutes)

- **What:** nothing visible. Mounds are a `LatheGeometry(pts, 18)` (`mounds.ts:178-185`) drawn up to
  256 times per eye; far mounds are a few pixels high. Drop to 10 segments (and at most 4 profile
  points). Porthole pod sphere 40×24 (`CabShell.ts:207`) is only drawn in Porthole; leave it.
- **Cost:** saves roughly 40% of mound triangles (tens of thousands stereo at the cap).
- **Files:** `src/quest/stage/mounds.ts`, `tests/questMounds.test.ts`.
- **Check:** the budget rows print stereo triangles at "parked at spawn" at least 15% lower than the
  run before, and the existing `q3b-mounds.png` on/off difference check still passes with its
  current threshold (the mounds still read). Add a hard budget check that fails the run when any
  pose exceeds 250k stereo triangles or 120 calls (today it only prints a note, `smoke.mjs:4158`).

### G1.1 Smoothness: no first-view hitch, MSAA proven, no per-frame garbage

- **What you feel:** the first Y press, first blink, first reticle, first Porthole switch and first
  burst no longer drop a frame. `renderer.compile` walks only *visible* objects
  (`WebGLRenderer.js:955, 973`), and at mount the pod, reticle, overlay, the hidden one of the two
  skylines, the dash group and the table-or-cab view not in use are all `visible = false`
  (`CabShell.ts:180, 196, 260`; `QuestStage.ts:307`; `DashPanel.ts:92`). Their programs and textures
  compile on first show, in the headset, mid-frame.
- **Technique:**
  1. A `prewarm()` in a new `src/quest/stage/prewarm.ts`: remember visibility, make every Quest
     object visible, call `renderer.compileAsync(scene, camera)` (KHR_parallel_shader_compile on
     Quest), call `renderer.initTexture()` on both dash canvases and every generated texture, then
     restore visibility. Call it where `renderer.compile` is called now (`main.ts:888`). Hold the
     150 ms fade (already there for view switches) until it resolves.
  2. Per-frame allocations: `showReticle` makes four `Vector3`s a frame (`CabShell.ts:315-322`) and
     `setBoom` clones one (`:275`). Use scratch vectors, as `QuestStage.update` already does.
  3. Add `xrSamples` to the hook's `graphics` report (`main.ts:1778`): `gl.getParameter(gl.SAMPLES)`
     read while the XR framebuffer is bound, plus the layer's `antialias` flag.
- **Cost:** zero per frame.
- **Files:** `src/quest/stage/prewarm.ts` (new), `src/quest/main.ts`, `src/quest/cockpit/CabShell.ts`.
- **Check:** in the cab smoke round, record `drawBudget.programs` (`main.ts:1910`) right after the
  mount settles, then run the existing tour (Y to table and back, blink, reticle, Porthole, disclose,
  a burst, a seal). **The program count at the end must equal the count after mount**, and
  `renderer.info.memory.textures` must not rise. This fails today, which proves the check works.
  Separately: `graphics.xrSamples >= 4` under IWER when the layer reports antialias (if IWER's layer
  reports 0, the check asserts the flag `antialias === true` on the layer init instead, via the
  existing `spyLayer` option, `smoke.mjs:131`).

### G1.2 Cab materials: a matcap paint job (the single biggest look win)

- **What changes:** hull, pods, pillars, roof ring, boom, collar and nose stop being flat poster
  paint. They get a soft sky-blue top light, a warm rim from the street below, and a tight glossy
  highlight that slides as the head moves: toy-car enamel, chrome-ish trim, rubbery dark struts.
  From the seat this is what makes the shell read as a solid thing you sit in.
- **Technique:** three 128×128 matcap textures painted in code on a canvas (radial gradients: a
  "gloss paint", a "satin metal" for trim, a "rubber" for struts and boom), `MeshMatcapMaterial` with
  `color` set to the `HYDRA_COLORS` value so colours carry over (`CabShell.ts:123-131`). Matcap is
  cheaper than Lambert on the 3S (one texture read, no light loop) and is unlit, so it also removes
  the cab's dependence on the room's two lights (`madeWorld.ts:142-146`).
  One uniform tint lerps the matcap toward the cartridge palette's key colour by 15%, so the cab
  picks up the city's mood (yellow Toronto street, green Aurora) without real reflections.
- **Cost:** 0 calls, 0 triangles, fill slightly *down*. Three 128² textures.
- **Files:** `src/quest/cockpit/cabMaterials.ts` (new: `paintMatcap()`, `cabMaterial(kind, colour)`),
  `src/quest/cockpit/CabShell.ts`, `tests/questCabShell.test.ts`.
- **Check:** pinned frame `cab-parked`; measure the dash shelf's pixel box (project `DASH_SHELF`
  corners with the existing `eyeBox`, `smoke.mjs:676`). **Luminance spread (max minus min of summed
  channels) inside the shelf box must be ≥ 60**; today it is near 0 because the slab is one flat
  colour. And the box's mean hue must stay within 15° of `HYDRA_COLORS.hull` (the paint is still
  blue). Vitest: the three matcap canvases are not uniform (their corner and centre pixels differ)
  and every cab part's material is a matcap.

### G1.3 Dash binnacle, instrument trim and a surface texture

- **What changes:** the floating cards get a home. A raised binnacle (a hooded housing) sits on the
  shelf under the goal panel, with a smaller pod for the gauges, a bezel lip round each, two rows of
  rivets, a grip-tape strip along the shelf's front, and a panel-line pattern (seams, a hazard
  chevron band in the trim colour, a small HYDRA-1 stencil) on the shelf top. The shelf front edge is
  rounded so it no longer reads as a box.
- **Technique:**
  - Geometry built in code and **merged into one `BufferGeometry` per material** (three materials:
    gloss, trim, rubber) with `mergeGeometries`, so the whole static shell goes from ~16 draws to 3.
    That *frees* about 10 calls a frame, which pays for the rest of the plan.
  - One 512×512 canvas "livery" texture (mipmaps, anisotropy 4) mapped on the shelf top and sills as
    the matcap material's `map`: seams, chevrons, stencil, fine speckle. Drawn once.
  - The dash cards keep `depthTest: false` and `renderOrder 900` (they must stay on top, per the
    comment at `DashPanel.ts:60-61`); the binnacle is placed just behind each card using the same
    `placeFacingEye` numbers (`DashPanel.ts:37-43`, `DASH`, `GAUGES`), 6 mm back and 12 mm larger all
    round, so the card sits in a frame.
- **Cost:** about +1,200 triangles per eye; calls net −10 (16 parts → 3 merged + boom + collar).
- **Files:** `src/quest/cockpit/cabParts.ts` (new: `buildBinnacle()`, `buildShelf()`, `buildSills()`,
  each returning geometry by material), `src/quest/cockpit/cabLivery.ts` (new canvas), `CabShell.ts`,
  `tests/questCabShell.test.ts`.
- **Checks:**
  - Bezel: in the pinned `cab-dash-closeup` frame, sample a 6-pixel band just outside each card's
    projected box (`dash.boxes()` gives the corners): **≥ 80% of band pixels are within 90 of the
    bezel colour** (`colourShares`). Today that band is street or bristles.
  - Livery: on/off diff with a `cabLivery` test layer (swaps the map for white): median change in
    the shelf box ≥ 12.
  - Sight line: the existing "bristles visible from the seat" check must still pass; add a vitest
    that no binnacle vertex is above the line from the eye to the nearest bristle row (the constraint
    stated at `CabShell.ts:21`).
  - Budget: cab draw calls at "parked at spawn" ≤ the previous run's count minus 6.

### G1.4 Lights you own: headlamp pods, a five-point-star antenna lamp, status lamps

- **What changes:**
  - Two round headlamp housings on the nose with bright lenses; each lens has a soft round halo.
  - A short antenna on the roof ring's front with a **five-point star** lamp on top, pulsing slowly;
    it turns gold for a second when a district seals and when Surge is full.
  - Three small jewel lamps on the binnacle hood that mirror the gauges (Surge, floss ready, city
    meter) so the state reads in peripheral vision without looking down.
  - A faint under-dash glow strip that lights the top of the sills in the trim colour.
- **Technique:** lens and star are small emissive meshes (`MeshBasicMaterial`, `toneMapped: false`).
  The star is the shared `fivePointStar()` shape, extruded 8 mm. Halos are **one instanced draw** of
  camera-facing quads with a round falloff shader (additive, `depthWrite: false`, depth-tested):
  6 instances, each under 4° across. No bloom pass. The star pulse is `0.85 + 0.15·sin(t·1.6)`,
  frozen at 1 under reduced motion (`StageFrame.reducedMotion`).
  Status comes from the same `GaugeModel` the dash draws (`DashPanel.ts:96`), so there is no new sim
  read.
- **Cost:** +2 calls (emissive lenses merged into one mesh, halos one instanced draw), ~600
  triangles per eye. Fill: six small additive quads, under 1% of an eye in total.
- **Files:** `src/quest/cockpit/cabLamps.ts` (new), `src/quest/cockpit/fivePointStar.ts` (new, used by
  the reticle too), `CabShell.ts`, `main.ts` (pass the gauge model and seal event), tests.
- **Checks:**
  - Vitest: `fivePointStar()` has exactly 10 outline vertices alternating two radii; the antenna
    lamp's geometry is built from it. A grep-style test fails if any Quest file builds a star with
    a vertex count other than 10 (guards the four-point rule).
  - Pinned frame looking up-forward at the roof ring: the star's projected box has ≥ 25% of pixels
    within 90 of the lamp colour, and on/off diff (`cabLamps` layer) max change ≥ 150.
  - State: hold the clock, set Surge full through the existing hook, shoot; the Surge jewel's box
    changes from teal to gold (`colourShares`, as the zone-bar check at `smoke.mjs:914`).
  - Halo size guard: each halo's projected radius ≤ 4° (a number from the hook), so nobody later
    turns it into a screen-filling glow.

### G1.5 Gloves and controls that mirror your inputs

- **What changes:** a stubby drive stick on the left of the shelf and a scrub lever on the right,
  each with a chunky mitten glove on it. The stick tilts with the left thumbstick; the lever pulls
  with the right trigger; the left glove squeezes (scale pulse) on grip for Full speed. Nothing is
  grabbed; they only show what the cab is doing (quest-cockpit.md §3, "Hands").
- **Technique:** gloves are 3 capsules + a sphere merged (about 300 triangles each), matcap "rubber"
  in the trim colour. Stick and lever are two small groups rotated from the input values `main.ts`
  already has each frame (`readControllers`, `:975`), smoothed with a 60 ms low-pass. Fixed to the
  cab frame, so they never swim.
- **Cost:** +2 calls (two moving groups, each one merged mesh), ~900 triangles per eye.
- **Files:** `src/quest/cockpit/cabControls.ts` (new), `main.ts`, tests.
- **Checks:** vitest on the pure mapping (stick 0 → upright, full forward → 18° tilt, trigger 1 →
  lever at its stop, reduced motion keeps the mapping). Smoke: with the IWER left stick held forward
  (`stickPush`, `smoke.mjs:1124`), the hook reports the stick's tilt ≥ 15°, and the stick's pixel box
  differs between neutral and pushed frames (max change ≥ 100). Both gloves' boxes lie fully below
  the bristles' box (they never cover the work).

**G1 totals (cab):** calls about **−6 net** (−10 merge, +2 lamps, +2 controls), triangles about
+2.7k per eye, minus the G1.0 reclaim. No new fill beyond six small halo quads.

---

## G2. "A sky and a horizon worth looking at" (about one coder-day)

The top half of each eye is sky and skyline. It is cheap fill (no enamel shader), so it is where
richness is nearly free.

### G2.1 Sky v2: gradient, five-point moon-star, glow band, soft twinkle

- **What changes:** a three-stop gradient (deep navy overhead, teal-blue mid, a warm glow at the
  horizon in the cartridge's own sky colour), a soft aurora-like ribbon that drifts very slowly, a
  big friendly moon with a few craters low on the authored north side (a second landmark for
  finding north), a handful of large **five-point** stars among the round dots, and stars that are
  sized in degrees, not pixels, so they are visible in the headset.
- **Technique:** replace the vertex-coloured dome's material with a small `ShaderMaterial` on the
  same sphere (`madeWorld.ts:35-53`): gradient from the view direction's height, ribbon from two
  sines of azimuth and time (no noise texture, no loop), horizon glow colour as a uniform set per
  city from `cartridge.palette`. Still `depthWrite: false`, drawn at `renderOrder −2` after the cab,
  so the cab hides it.
  Stars: keep `THREE.Points` but set `gl_PointSize` from a uniform "pixels per degree" (the hook
  already knows each eye's projection, `main.ts:1392`), clamp 2–9 px, and add a per-star phase for a
  slow ±15% twinkle (off under reduced motion). The dozen big stars and the moon are one instanced
  draw of textured quads on the dome (a 256² canvas atlas: one five-point star, one moon).
  The table view keeps today's sky unless `view === 'cab'` (a uniform switch), so the table's
  checked pictures do not move.
- **Cost:** +1 call (moon and big stars). Fill: the dome is already drawn everywhere the cab is not;
  the new fragment shader is about 10 instructions. No extra layers.
- **Files:** `src/quest/madeWorld.ts` (it is Quest-side), `src/quest/stage/skyLook.ts` (new, pure:
  palette → sky colours, star size from pixels-per-degree), `main.ts`, `tests/questSky.test.ts` (new).
- **Checks:**
  - Gradient: pinned frame looking 30° up; three sample boxes at 5°, 25° and 60° elevation. Summed
    channels must **fall monotonically with elevation** and the 5° box must be ≥ 40 brighter than
    the 60° box. (Today the difference exists but the horizon box is hidden by the flat district-sky
    band; the check is taken facing south, away from the skyline.)
  - Star size: hook returns the largest star's size in pixels for the left eye; assert 5–9 px at
    IWER's Quest 3 projection. Vitest on `skyLook`: sizes clamp, reduced motion gives amplitude 0.
  - Moon: its projected box has ≥ 50% pixels within 90 of the moon colour; on/off diff (`skyArt`
    layer) max change ≥ 150. Table round trip pictures (`q3b-table-before-y`) unchanged to 0.

### G2.2 Horizon haze and skyline grounding

- **What changes:** the skyline stops ending in a hard line. A soft band of haze sits at the foot of
  the towers (they rise out of mist), the flat district-sky band fades into the dome instead of
  ending in a straight edge, and far towers are slightly paler than near ones.
- **Technique:** the cab skyline's materials are the backdrop's own `MeshBasicMaterial`s and must not
  be touched (`cabSkyline.ts` header; they also drive the window lights). So add geometry instead:
  - one haze strip per row: a vertical quad strip along the skyline's foot (front row and back row,
    `CAB_SKYLINE_PLACE.frontRowZ / backRowZ`), 1.6 units tall, vertex alpha 0.75 at the foot to 0 at
    the top, in the horizon glow colour, alpha-blended, `depthWrite: false`. Both rows in one mesh.
  - the back row's paleness comes free: its haze strip sits in front of it.
  - a top-edge fade strip over the district-sky band's upper edge, same mesh.
- **Cost:** +1 call, ~40 triangles. **Fill: flag.** The strips cover a band about 3–5° tall across
  the view when facing north: about 4% of an eye, one blended layer, plain colour. Acceptable; it
  must not grow. Hidden (not drawn) at the table.
- **Files:** `src/quest/stage/horizonHaze.ts` (new), `QuestStage.ts` (own it per city, show in cab),
  `main.ts` (layer name), tests.
- **Checks:** pinned `q3b-skyline-north-toronto` pose; a column of pixels through a tower's foot.
  **The largest step between vertically adjacent pixels in the bottom 12 pixels of the tower must be
  under 60** with haze on, and over 120 with the `haze` layer hidden (the hard foot today). Fill
  guard: the hook reports the haze strip's projected height at the view centre; assert ≤ 6°.

### G2.3 Skyline life: beacons, searchlights and a far flyer

- **What changes:** red aircraft-warning beacons blink on the tallest towers; two slow searchlight
  beams sweep the sky behind the skyline; a tiny dental-shuttle silhouette crosses the sky every 40
  seconds. In a city with no art, the beacons and beams still stand on the horizon ring (see G3.2),
  so the bare city has a far layer too.
- **Technique:** beacon positions come from the same drawing the skyline is built from: the top
  centre of the N tallest pieces per district (`cabSkyline.ts` already walks every piece). Beacons
  are instances in the **same halo batch as G1.4** (world-space instances added to it), so no new
  draw. Searchlights are two long thin additive triangles (vertex alpha, one mesh). The flyer is one
  small merged mesh (60 triangles) on a circular path, hidden under reduced motion.
- **Cost:** +2 calls (beams, flyer), ~150 triangles. Fill: beams are thin (under 2° wide), additive,
  over sky only.
- **Files:** `src/quest/stage/skyLife.ts` (new), `cabSkyline.ts` (export tallest-piece tops, pure),
  `QuestStage.ts`, tests.
- **Checks:** vitest: tallest-piece picker returns Toronto's tower first and stays on its authored
  side. Smoke: hold the render clock at two times half a blink period apart (the existing clock
  hold, `main.ts:171, 463`); the beacon's projected box changes by ≥ 120 between them, and by 0
  with reduced motion. The flyer's hook position advances between the two times.

### G2.4 Gum walls: texture and calm at distance

- **What changes:** the gum kerb and ridges get soft vertical folds and a slow wet sheen near the
  eye, and stop sparkling at distance. The glittering pink strip visible along the far kerb in
  `cab-parked.png` is the gingiva shader's stipple (`sp = vWorldPos * 9.5`) feeding a `pow(…, 140)`
  glint (`CartridgeMeshBuilder.ts:60-64, 96-99`); beyond about 8 m that noise is smaller than a
  pixel and shimmers as the head moves. MSAA does not fix shader aliasing.
- **Technique:** an anchor patch on the Quest's own gingiva material instances
  (`MountedCity.materials`, `QuestStage.ts:316`), exactly as `applyStreetPatch` does for the enamel
  (`streetShader.ts:148`), gated by the same `uQuestStreet` switch so the table is untouched:
  - fade the stipple amplitude and the 140-power glint to zero between 6 m and 14 m from the eye;
  - within 6 m add a low-frequency fold (one extra `gnoise` at 1.3/unit, vertical stretch) to the
    albedo and normal.
  Anchors: `vec3 sp = vWorldPos * 9.5;` and `float glint = uDetail > 0 ? …`. A vitest fails if
  either anchor is missing or repeated (`patchShaderSource` already throws, `streetShader.ts:127`).
- **Cost:** 0 calls, 0 triangles. Fill: one extra noise within 6 m only; the far field gets
  *cheaper* (glint and second noise skipped). Gum covers little of the view.
- **Files:** `src/quest/stage/gumShader.ts` (new), `QuestStage.ts`, `tests/questGum.test.ts` (new).
- **Checks:**
  - Shimmer: pinned pose facing the far kerb; shoot two frames with the head moved 2 mm sideways
    (IWER head pose, `headAt`, `smoke.mjs:1106`). In the far-kerb box, the **median per-pixel change
    must be under 8 with the patch on and is over 20 with it off**. This is the shimmer, measured.
  - Near texture: on/off diff at 2 m from a gum ridge, median change ≥ 6.
  - Web parity: `scripts/quest/webParity.mjs` unchanged (the shared file is not edited).

**G2 totals:** +4 calls, about +250 triangles per eye, one flagged blended band (haze, ~4% of an
eye when facing north).

---

## G3. "Things in the street" (about one coder-day)

More models and more life between the nose and the horizon. This is the sprint that eats budget, so
every prop is instanced and capped.

### G3.1 Headlamp light pool and beam (no new lights)

- **What changes:** a warm, soft-edged oval of light on the street ahead of the nose that moves with
  the cab, and two faint cones from the headlamp pods (G1.4) to the pool. It says "these are my
  headlights", gives the eye a fixed reference while driving (a comfort plus), and makes the
  mounds in front cast a readable shape.
- **Technique:** the enamel shader already has a headlamp term driven by `uHeadlamp`
  (`QuestStage.ts:477-484`, `tableLook.ts:39`). In the cab, add one more street anchor patch
  (`streetShader.ts`; anchor `baseColor *= 1.0 + headlamp(vWorldPos, N);`, `EnamelBiophysicsMaterial.ts:265`, the only `headlamp(` call there; the vitest keeps it unique) that
  multiplies the lamp's contribution by a soft oval mask centred 2.2 m ahead of the seat along the
  cab's heading and tints it warm; gated by `uQuestStreet` and by the existing `qsNear` distance
  test so the far field is untouched. **No decal quad and no extra pass**: the pool is a few
  instructions inside pixels that are shaded anyway.
  Cones: two thin additive quads from each lens toward the pool, vertex alpha fading to 0, in the
  cab frame (they join the G1.4 halo material; +0 or +1 call).
- **Cost:** 0–1 calls. Fill: about +6 instructions on near enamel pixels only. **Flag:** this touches
  the costliest shader. It must sit inside the existing `if (qsNear > 0.0)` block, add no texture
  read and no loop. If the Q4 headset day shows the enamel is the bottleneck, this is the first
  thing to switch off (it is behind `cabDetail`, 0 disables it).
- **Files:** `src/quest/stage/streetShader.ts`, `QuestStage.ts` (two uniforms: pool centre and cab
  forward), `src/quest/cockpit/cabLamps.ts`, `tests/questStreet.test.ts`.
- **Checks:** pinned parked frame on clean enamel (use the existing wipe hook used for
  `plaque-*-wiped`): the box 2.2 m ahead must be **≥ 25 brighter (summed channels) than boxes at the
  same distance 3 m to each side**, and the difference drops under 5 with `streetDetail` off
  (`QuestStage.ts:138`). Turn the cab 90° (snap turn ×3): the bright box follows the cab heading,
  not the boom. The anchor-restoration test (`questStreet.test.ts`) still gives the shared source
  back byte for byte.

### G3.2 Street props: one instanced kit, placed by rule

- **What changes:** things stand in the street. Per city, a kit of small toy-like props placed
  deterministically on clean ground, along the gum kerbs and at district borders:
  - **kerb lamps:** short posts with a glowing bulb every 6 m along the gum wall (they light up, post
    by post, in a sealed district: the street-level twin of the skyline windows);
  - **district gates:** two posts and a banner arch where the route crosses a district border,
    banner in the district's zone-bar colour, a five-point star on the keystone once sealed;
  - **sugar crumbs and candy bits:** cubes, a wrapped sweet, a lollipop stick lying on dirty ground
    (they vanish with the plaque, popping through `bursts.ts` like mounds);
  - **toothpaste blobs and bubbles:** soft striped blobs on clean ground after a scrub pass (capped
    ring buffer of 24, fading after 20 s);
  - **horizon ring for a no-art city:** 16 simple pylons with beacons on the far gum ridge, so
    `q3b-no-art-city-from-cab.png` gets a far layer and a north marker (one taller, gold pylon).
- **Technique:** one `InstancedMesh` per prop shape, at most **5 shapes**, all sharing one matcap
  material with `instanceColor`; each geometry ≤ 250 triangles; total instances capped at 160 in
  view range (24 m), nearest-first with hysteresis, reusing the selection code pattern in
  `mounds.ts` (`selectMounds`, pooled sites, bounds kept true so they can be frustum-culled,
  `QuestStage.ts:170-171`). Placement is a pure function of the cartridge (districts, walls, terrain
  sampler) and a seed, in a new pure module, so vitest can check it without a renderer. Props never
  stand within 1.2 m of an entity spawn, a colony ring or the route's centre line, and they have no
  collision (they are scenery; anything on the driving line is a crumb or blob the brush clears).
  Kerb-lamp bulbs and gate stars are instances in the shared halo batch.
- **Cost:** +5 calls, at most 160 × 250 = 40k triangles per eye worst case; target **≤ 12k per eye**
  by keeping typical shapes near 80 triangles (posts, cubes) and only the gate at 250. This is the
  plan's largest triangle item; G1.0's reclaim is what pays for it. Fill: opaque, small.
- **Files:** `src/quest/stage/streetProps.ts` (new, renderer), `src/quest/stage/propPlacement.ts`
  (new, pure), `src/quest/stage/propShapes.ts` (new: one builder per shape, the GLB slot, §5),
  `QuestStage.ts`, `bursts.ts` (crumb pop), `main.ts` (layer name `props`), `tests/questProps.test.ts`.
- **Checks:**
  - Vitest: placement is deterministic for a seed; no prop within 1.2 m of any spawn, ring or route
    point for **every** shipped cartridge and the synthetic city; count ≤ cap; every city gets ≥ 12
    props; the no-art city gets its 16 pylons with exactly one gold.
  - Smoke: `props` on/off diff at the parked Toronto pose: ≥ 400 changed pixels and max change ≥ 100;
    the same in the no-art city facing north (the bare-city fix, measured).
  - Sealed lamps: seal a district through the existing autopilot route (`cab-after-seal`), then the
    kerb-lamp bulb boxes in that district change by ≥ 120 and those in an unsealed district by < 10.
  - Budget: every pose ≤ 120 calls and ≤ 250k stereo triangles (the hard check from G1.0).
  - Sight: no prop pixel inside the bristles' box at the parked pose (the work stays clear).

### G3.3 Ambient motion: drifting motes and rising bubbles

- **What changes:** the air is not empty. A sparse field of slow, soft motes drifts through the
  headlamp's reach, and small bubbles rise from freshly cleaned enamel for a few seconds. Motion is
  slow and world-fixed (good for comfort: it gives parallax that agrees with the cab's motion).
- **Technique:** one `THREE.Points` of 220 points in a 16 m box that wraps around the seat (position
  = fract of world position, computed in the vertex shader, so no CPU work and no popping), size in
  degrees like the sky stars, round soft dots, alpha fading within 1 m of the eye (as the cab
  particles do, `closeUp.ts` `CAB_PARTICLE_FADE_M`) and beyond 12 m. Bubbles reuse the same draw
  with a per-point rise speed. Off under reduced motion (count 0) and at the table.
- **Cost:** +1 call, 220 points. **Fill: flag.** Points are 3–6 px blended sprites; 220 of them is
  under 0.5% of an eye. The cap is the guard; do not raise the count or size to "make it denser".
- **Files:** `src/quest/stage/ambientMotes.ts` (new), `QuestStage.ts`, `main.ts` (layer `motes`), tests.
- **Checks:** on/off diff at the parked pose: between 40 and 600 changed pixels (visible, and not a
  snowstorm). Hold the clock at t and t + 2 s: at least 30 of those pixels differ (they move).
  Reduced motion: on/off diff is 0. Hook reports the largest mote's size ≤ 7 px.

### G3.4 Cleaning payoff: a sparkle sweep that reads from the seat

- **What changes:** when a mound pops or a patch goes clean, three or four **five-point** star glints
  flash on the clean enamel and fade in 0.4 s, and a seal sends a ring of them racing along the
  kerb lamps. The core loop's reward becomes visible at seat scale (today the pop is seven
  film-coloured flecks, `bursts.ts:18-20`).
- **Technique:** a 48-instance pool of ground-facing star quads (the shared `fivePointStar()` shape
  as geometry, not a texture, so the outline is exact and MSAA-smooth), additive, scaled up then
  down over its life in the vertex shader from a per-instance birth time. Spawned from the mound
  pops `QuestStage.update` already returns (`QuestStage.ts:467-468`) and the `district:sealed` event
  (`bursts.ts:44`).
- **Cost:** +1 call, 48 × 8 triangles. Fill: tiny, short-lived.
- **Files:** `src/quest/stage/cleanGlints.ts` (new), `bursts.ts`, `QuestStage.ts`, tests.
- **Checks:** smoke, in the existing scrub round (`scrubPatchCheck`, `smoke.mjs:1251`): hold the
  clock 0.1 s after a mound pop; the hook lists ≥ 3 live glints at the popped cell, and their
  projected boxes have max change ≥ 120 against the same frame with the `glints` layer hidden.
  0.6 s later the hook lists 0. Vitest: the glint geometry has 10 outline vertices.

**G3 totals:** +7 to +8 calls, about +13k triangles per eye worst case at the prop cap, two flagged
blended items (motes, glints), one flagged shader item (light pool).

---

## 4. Budget and fill-rate ledger

| Sprint | Calls (per eye) | Triangles (per eye) | Blended fill added |
| --- | --- | --- | --- |
| G1.0 reclaim | 0 | large minus (mounds) | none |
| G1 cab | −6 net | +2.7k | 6 halo quads, < 1% |
| G2 sky and horizon | +4 | +0.25k | haze band ~4% facing north; beams thin |
| G3 street | +7 to +8 | +13k at cap | motes < 0.5%, glints tiny; pool is in-shader |
| **Total** | **about +5 to +6 per eye (+10 to +12 stereo)** | **about +16k per eye before the reclaim** | |

`renderer.info` counts both eyes, so each per-eye draw is two on the smoke script's stereo number.
Stereo calls today are 98–112, so at face value the worst pose ("facing the skyline", 112) lands at
about 124 after all three sprints, four over the 120 budget, even with the G1.3 merge counted. To
fit: ship four prop shapes instead of five and drop the G2.3 flyer (−2 per eye, 120 stereo), and
rely on the props and haze being frustum-culled in the poses where they are behind the head. Without
the G1.3 merge the plan does not fit at all, so G1.3 is not optional. The hard budget check added in
G1.0 keeps this honest sprint by sprint: a sprint that goes over gives something back before it
merges.

Fill-rate risks on the 3S, in order:

1. **G3.1 light pool** touches the enamel shader, which covers half of each eye. Kept to a few
   instructions inside the existing near-field branch; behind `cabDetail`.
2. **G2.2 haze band** is the only sizeable blended area. One layer, plain colour, capped at 6° tall.
3. **Halo batch** (G1.4, G2.3, G3.2 bulbs): many small additive quads. Guard: each ≤ 4°, total
   instances ≤ 64, and none is ever drawn larger "for bloom".
4. **Never do:** a full-screen bloom or colour-grade pass, a transparent canopy glass sheet (a
   full-view blended layer over the enamel), real-time cube reflections on the cab, shadow maps,
   soft particles that read depth. The vignette overlay (`CabShell.ts:183-196`) is already one
   full-view blended quad while moving; do not add a second.
5. Foveation stays at 1 (`xrGraphics.ts:24`). New detail is concentrated in the centre-low (cab) and
   centre (street ahead); nothing in this plan depends on sharp periphery.

What I would cut first if a sprint runs long: G2.3 flyer, G3.3 bubbles, G1.4 under-dash glow. What
I would not cut: G1.1, G1.2, G1.3 (they are the smoothness and the "cooler cab" the owner asked
for), G2.4's shimmer fix, G3.2's no-art horizon ring.

## 5. Where generated GLB props could slot in later

Nothing above depends on them. To keep the door open:

- `propShapes.ts` exposes `shapeFor(kind): BufferGeometry` with a fixed contract: ≤ 5k triangles
  (procedural ones are ≤ 250), unit height, origin at the foot, +y up, one material slot, vertex
  colours optional. A later `glbShapes.ts` can load a GLB, merge it to one geometry, bake its base
  colour to vertex colours (so it still shares the one matcap material and one draw per shape), and
  return it through the same function. The instancing, placement, culling and tests do not change.
- Same contract for `cabParts.ts` (gloves, stick, lamp housings): each builder returns geometry per
  material, so a GLB glove replaces `buildGlove()` only.
- A GLB prop must pass the same acceptance checks (on/off diff, budget, sight line), plus a new
  vitest that rejects any loaded shape over 5k triangles or with more than one material.
- GLB textures are not used on the 3S path in this plan (extra texture reads per prop draw, extra
  memory); vertex colour plus matcap keeps the toy look consistent with the procedural kit.

## 6. Order of work inside each sprint

- **G1:** G1.0 → G1.1 (both invisible, both make the later checks meaningful) → G1.2 → G1.3 → G1.4 →
  G1.5. Stop after G1.3 if the day is short; G1.4 and G1.5 are independent.
- **G2:** G2.4 (shimmer, smallest) → G2.1 → G2.2 → G2.3.
- **G3:** G3.2 placement module and tests → G3.2 renderer → G3.1 → G3.4 → G3.3.

Every sprint ends with the full smoke run, the web parity script, the hard budget check, and a
fresh set of the standard seat screenshots for the owner to compare side by side with
`q3b/shots-final/`.
