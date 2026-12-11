# Coding task: slice Q1, made world, rig and tabletop city

You are the coder for slice Q1 of MouthLife for Meta Quest. Work only in the git worktree
`/private/tmp/mouthlife-quest` (branch `quest`, which already has slice Q0: `quest.html`,
`src/quest/`, `dev:quest` / `build:quest`, IWER in dev, `scripts/quest/smoke.mjs`). Read
`docs/quest-plan.md` first, especially §3.1 (the rig), §3.3 (shared code, the Quest stage
presenter), §3.5 (testing) and the Q1 row of §4, then `AGENTS.md`. Do not change shipping code
outside `src/quest/`, `scripts/quest/` and new `tests/quest*.test.ts` files. If you believe a
shared file must change, stop and say why instead.

## Build

1. **The city at identity.** Load any cartridge from `src/worlds/worldRegistry.ts` with a
   `WorldSession` (`new WorldSession(bus)`, `loadCartridge(cartridge, createDefaultSave(), mode)`;
   `PULP_RESCUE` mode for Pulp Rescue). Mount it with `buildCartridgeStageGroup`,
   `EnamelBiophysicsMaterial` (bound to the session grid with `bindGridBuffer`) and
   `CitySkylineBackdrop`, **never scaled, rotated or moved**: the city group's world matrix stays
   identity (assert it in a test). No sim stepping yet (that is Q2); the plaque shown is the city's
   starting state.
2. **The Quest stage presenter** in `src/quest/stage/` (e.g. `QuestStage.ts`): a copy of the
   minimum per-frame glue from `SceneManager` that makes the stage draw correctly with no play
   running: grid upload (`syncRgbaBuffer` → `markTextureNeedsUpdate`), `updateFrameUniforms`, empty
   foam/ripples/splats/district seals, skyline `update`, and the lighting the materials need. Name
   the source lines it copies in a comment at the top (e.g. "after SceneManager.renderFrame, the
   ARCADE branch, lines …"). Set its own `uDepthCue` and `uHeadlamp` for the giant-scale table view
   so the city is **not fogged or flat** when seen from about a metre (in rig terms) away; do not
   reuse the flat game's camera distances. No `GlowPass` / `SunShadowPass`.
3. **The rig.** A pure module (e.g. `src/quest/rig.ts`) that computes, from a cartridge's extents
   (`worldWidth`, `worldDepth`, playable bounds) and the skyline's drawn bounds, the rig transform
   that makes the city appear as a table about 1.0 m across, sitting on the Q0 table top at its
   height, with the player at the south edge looking north (the flat game's orientation). Provide
   the inverse too: a point on the table in rig/room space → cartridge (x, z) → grid cell. Apply it
   to the XR rig group from Q0 (the camera's parent) and to the preview camera so the preview shows
   the same framing. The made world (sky dome, table) must look right at this scale: build it in the
   frame that keeps it at its real-world size around the player (your choice; explain it).
4. **City picker in the preview:** a small `<select>` (or buttons) in `quest.html` listing every
   registry entry by its existing translated name if available (fall back to the id), switching the
   mounted city with full disposal of the previous one (no leaked GPU resources: dispose geometries,
   materials, textures).
5. **A city with no art** (`cityArtForHost` returns `null`, or a future host not in
   `FINALE_HOST_IDS`) must still mount and render with a plain skyline or none, without errors.
6. Extend the dev/test hook with `{ cityId, cityIdentity: boolean }` or similar so the browser
   script can confirm the mounted city and that its transform is identity.

## Tests (vitest)

- `tests/questRig.test.ts`: for **all six** registry cartridges plus a synthetic future cartridge
  (unusual size, e.g. 48 × 40, no art): the fitted table is about 1.0 m across (state the
  tolerance), the playable area lies within the table, the rig is a uniform scale (no shear), and
  room point → cartridge → grid cell round-trips for corners, centre and a few interior points
  (including the cell index the sim would use: check how `OralSurfaceGrid` maps x/z to cells and
  match it). Pulp Rescue: 32 × 32 board under Toronto's 64-wide skyline — the board fits the
  table; the skyline may extend beyond it; say so in the test.
- `tests/questStage.test.ts` (no WebGL needed if you keep the logic pure): the presenter sets the
  depth-cue start beyond the farthest table point from the seated eye, so nothing on the board is
  fogged; the headlamp settings; the city group stays identity after mounting each city.

## Browser script

Extend `scripts/quest/smoke.mjs` (keep all Q0 checks):
- For each city (switch with the picker): no console or shader errors; a screenshot with clearly
  more than background colours on the table region; **plaque visible** (compare a screenshot region
  over the board against the plain enamel colour, or read the grid's plaque coverage through the
  hook and require a visible difference on screen — your choice, explain it); the hook reports the
  city id and identity transform.
- Views: front (default), oblique (orbit 45°) and rear (orbit 180°) for Toronto — no errors, the
  skyline still draws (not vanished or flickering between two consecutive frames).
- In an IWER VR session with Toronto mounted: frames render in stereo with the rig applied.
- Save screenshots to the scratchpad folder
  `/private/tmp/claude-501/-Users-jab-MouthLife/11062a83-a16b-46ec-b95b-96a83a3e219d/scratchpad/q1/`
  (one per city plus the three Toronto views).

## Exit (run them yourself and paste trimmed output in your report)

- `npx tsc --noEmit` clean; `npm test` all pass (Q0 ended at 4,268 passed, 1 skipped) plus yours.
- `npm run build` succeeds and `dist/` file list unchanged (hashes aside); `npm run build:quest`
  succeeds.
- `PLAYWRIGHT_DIR=/private/tmp/pw node scripts/quest/smoke.mjs` and `--dist` both PASS.

## Rules

- Same as Q0: all-ages wording, no four-point sparkle shapes, nothing leaves the device, small
  readable code, brief comments where intent is not obvious.
- Commit on `quest` in small logical commits, each ending with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Do not push or merge.
- Keep the Mac quiet: headless browsers only, no simulators.

Report: files changed, commands with trimmed output, screenshots' paths, what the city looks like
from the table (honestly: does it read well at this scale?), anything you could not do, and any
deviation from this brief.

## Changes from Astra's pre-code review (these override the brief above where they differ)

### Must fix

1. **Define what fits on the table.** Q0’s top is 1.2 × 0.8 m. A 32 × 32 Pulp Rescue board scaled to 1 m wide is also 1 m deep and overhangs. Its smaller playable mask would still pass the proposed containment test. Fit the full board against both table dimensions, allowing Pulp Rescue to be 0.8 m wide. Use skyline bounds separately for framing. Toronto’s nominal 64-unit drawing actually paints from x = −34 to 98. [madeWorld.ts:7](/private/tmp/mouthlife-quest/src/quest/madeWorld.ts:7) · [pulpRescueCartridge.ts:13](/private/tmp/mouthlife-quest/src/worlds/pulpRescueCartridge.ts:13) · [pulpRescueCartridge.ts:30](/private/tmp/mouthlife-quest/src/worlds/pulpRescueCartridge.ts:30) · [toronto.txt:6](/private/tmp/mouthlife-quest/src/config/skylines/toronto.txt:6)

2. **Specify vertical clearance and camera framing.** Putting cartridge y = 0 flush with the wooden top buries much of the gingiva and the skyline foot. Place the tabletop below the intended visible geometry. Q0’s preview camera is unparented, orbits at 1.9 m and clips at 100 units. Scaling only its position puts the Toronto orbit about 122 units from its target. Transform the preview camera and target consistently and verify the board and dome survive clipping. [CartridgeMeshBuilder.ts:464](/private/tmp/mouthlife-quest/src/engine/render/CartridgeMeshBuilder.ts:464) · [citySkylineGeometry.ts:117](/private/tmp/mouthlife-quest/src/config/citySkylineGeometry.ts:117) · [main.ts:92](/private/tmp/mouthlife-quest/src/quest/main.ts:92)

3. **Apply lighting to enamel and every returned gingiva material.** The flat game updates both, and enables `uDiveLook` separately from shadow rendering. The headlamp’s `w` blends position and selects a hard-coded 22-to-3.4-unit range. It is not an intensity control. Test the uniforms on the mounted materials in cartridge units and check visible relief from the seated view. [SceneManager.ts:1033](/private/tmp/mouthlife-quest/src/engine/render/SceneManager.ts:1033) · [SceneManager.ts:1045](/private/tmp/mouthlife-quest/src/engine/render/SceneManager.ts:1045) · [OralLighting.ts:61](/private/tmp/mouthlife-quest/src/engine/render/OralLighting.ts:61)

4. **Make plaque and stereo checks falsifiable.** Clean enamel already varies with geometry and lighting. CPU coverage plus a multicoloured board can pass with a disconnected texture. In dev, compare the same projected enamel patch with its starting density and with density zero, holding camera and time fixed. In IWER, project known board points through each rendered eye and check framing and apparent size. Q0 counts two views even when both miss the city. Keep hook assertions dev-only and exercise the picker visually in `--dist`, which explicitly requires the hook to be absent. [EnamelBiophysicsMaterial.ts:103](/private/tmp/mouthlife-quest/src/engine/render/EnamelBiophysicsMaterial.ts:103) · [smoke.mjs:164](/private/tmp/mouthlife-quest/scripts/quest/smoke.mjs:164) · [smoke.mjs:214](/private/tmp/mouthlife-quest/scripts/quest/smoke.mjs:214)

5. **Mount the synthetic no-art cartridge in the presenter test.** Passing synthetic extents to rig math never exercises the fallback. The shared backdrop already returns an empty group for missing art. Verify that mounting, updating, computing bounds and switching away all work with that empty group. Art availability comes from `cityArtForHost`, independently of finale membership. [CitySkylineBackdrop.ts:106](/private/tmp/mouthlife-quest/src/engine/render/CitySkylineBackdrop.ts:106) · [citySkylines.ts:24](/private/tmp/mouthlife-quest/src/config/citySkylines.ts:24)

### Should fix

1. **Define the grid-edge expectation.** Exact `worldWidth` or `worldDepth` is outside the grid. Test the final cell at its centre and the exact outer edge as a miss. Clamping silently disagrees with the sim. [OralSurfaceGrid.ts:416](/private/tmp/mouthlife-quest/src/engine/surface/OralSurfaceGrid.ts:416)

2. **Define a rear-view landmark and freeze motion for the comparison.** The skyline is double-sided, but its opaque paint layers reverse depth order from behind. A stable sky strip can hide the landmark and still pass. Normal updates also intentionally twinkle and move. Specify the acceptable rear appearance and compare a landmark region at a fixed animation time. [CitySkylineBackdrop.ts:183](/private/tmp/mouthlife-quest/src/engine/render/CitySkylineBackdrop.ts:183) · [CitySkylineBackdrop.ts:215](/private/tmp/mouthlife-quest/src/engine/render/CitySkylineBackdrop.ts:215) · [citySkylineGeometry.ts:465](/private/tmp/mouthlife-quest/src/config/citySkylineGeometry.ts:465)

3. **Explicitly allow the Quest-only `quest.html` edit.** Its picker also needs pointer events enabled. Q0 disables them on the bar and restores them only on buttons, so a `<select>` can pass programmatic selection while ignoring clicks. [quest.html:38](/private/tmp/mouthlife-quest/quest.html:38) · [quest.html:46](/private/tmp/mouthlife-quest/quest.html:46)
Also: the Quest-only edit to `quest.html` (picker) is allowed; enable pointer events on it.
