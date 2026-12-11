## 3. Architecture (web route)

Revised after the pre-code reviews by Astra and Fable (both: agree with changes), 5 December.

### 3.1 The city stays put; the player is scaled (the "rig")

The stage shaders work in world space: `EnamelBiophysicsMaterial` reads plaque at
`vWorldPos.xz / uWorldSize` after `modelMatrix`, and Disclose, rinse, foam, ripples, splats,
contact shadows, zone boxes, headlamp, fog, the gingiva material and the `EntityBatchRenderer`
shaders (the floss ribbon included) use world-space uniforms too. **So the city is never scaled
or moved.** It sits at identity in cartridge units, exactly as in the flat game. The player's XR
camera rig (the camera's parent group) carries the inverse board transform instead:

- **Table view:** the rig is scaled up (about 64× for a one-metre table) and placed at the south
  edge, so the player is a giant at the table. "Turn or raise the table" moves the rig around the
  city, never the city.
- **Ride inside:** the rig is at life scale in HYDRA-1's cab.
- **Finale flight:** the rig rides the flight path (§3.6).

The made world (sky, table top, panels) is built in the rig's or the city's frame as fits; hands
and controllers follow the rig. No shared shader changes.

### 3.2 A separate entry, kept apart from the web build

- `quest.html` and `src/quest/` (new). `vite build --mode quest` sets
  `build.rollupOptions.input = quest.html`, `build.outDir = dist-quest` and
  `publicDir = public-quest` (so the web `sw.js`, manifest and `privacy.html` are not copied in;
  the Quest gets its own manifest and offline scope at Q10). The music plugin stays in both modes.
  `dev:quest` serves `quest.html`.
- `tsconfig.json` already includes all of `src`, so `npm run build` type-checks `src/quest/` too;
  that is wanted.
- **Guards (vitest):** a test that walks static imports from `src/main.ts` and fails on reaching
  `src/quest/`; after a Quest build, a check that `dist-quest/` has no web `sw.js` or web manifest
  and that `dist/` still matches its file list.

### 3.3 Shared code and what the Quest adds

- **Used as is:** `WorldSession` (`new WorldSession(bus)`, `loadCartridge(cartridge, save, mode)`,
  `step(dt, input)`, `beginRenderInterpolation`), cartridges and `worldRegistry.ts`,
  `buildCartridgeStageGroup`, `EnamelBiophysicsMaterial`, `EntityBatchRenderer`,
  `CitySkylineBackdrop`, the pure HUD helpers (`zoneBarModel`, `computeObjectiveBreadcrumb`),
  scoring, chemistry, audio, `src/i18n/`, the coach.
- **The stage presenter is duplicated in `src/quest/stage/` for now, not extracted.** The
  per-frame glue in `SceneManager` (grid upload, `bindGridBuffer`, disclose, rinse, seal-age and
  contact-shadow uniforms, skyline progress, entity updates) is private. Extracting it would change
  shipping web code before the engine is chosen (Q5), and if Unity wins, the Quest web code is
  throwaway. The Quest copy names its source lines; if the web route wins at Q5, a reviewed shared
  extraction replaces the copy before Q9.
- **New in `src/quest/`:** the XR renderer and loop (`renderer.xr`, `setAnimationLoop`, a fixed-step
  accumulator of its own, because `ClockController` runs on window rAF and
  `document.visibilitychange`, which do not run in an immersive session), the made world, the rig,
  input, world panels, the save, the `mission:complete` handling that `main.ts` does on the web
  (scoring and awards), Ride inside, the finale flight, Practice.
- **Save:** `SaveSystem` through a prefixing `StorageLike` passed as `customStorage`, so the Quest
  uses its own keys (`mouthlife_quest_…`); the same audit for `VoiceCoach`, hints and controls,
  which write `window.localStorage` directly. A desk fixture comes from `createDefaultSave()`.
- **Audio:** `SoundEngine` unlocks on DOM events that controllers do not send; resume it inside the
  Enter VR click handler.
- **Text:** world panels draw text to a canvas texture through the existing `t()` translations
  (covers Japanese and Chinese). Quest-only strings live in a Quest namespace that the native apps
  never load; `i18n-extract.mjs` learns `src/quest/` at Q9.
- **Session modes:** `immersive-vr` (the made world, default) and `immersive-ar` (passthrough,
  transparent background; no camera images reach the app). Switching keeps the run. Q0 feature-
  detects both and requests from a user gesture.
- **Not used:** the DOM overlays in `src/ui/`, `GlowPass` and `SunShadowPass` at first (if they
  return, `renderer.xr.enabled = false` around their render-target passes), Capacitor, the watch
  link, Sync Codes, the brush-along, the web service worker.

### 3.4 Input

- **Forward is the bearing from the head to the board centre**, latched when the stick leaves the
  dead zone and held until it returns, so glancing aside never steers HYDRA-1. Aim rays are mapped
  into cartridge space through the rig.
- Handed `XRInputSource.gamepad` samples; button presses latch across frames with zero sim steps and
  are consumed once across multiple steps; held input clears when a source is lost.
- Surge is `fireRinseRequested` when the meter is full, as on the web.

### 3.5 Testing without a headset

- Pure logic in vitest (`npm test`): rig and board maths (a table point maps to the right grid cell
  for every cartridge), the input mapping, the fixed-step loop, pause and resume.
- Browser checks as a script, not part of `npm test`: Playwright from outside the repo through the
  existing `scripts/ms-store/browser.mjs` pattern (`PLAYWRIGHT_DIR`), software WebGL, failing on any
  console or shader error. **Meta's IWER** (Immersive Web Emulation Runtime, pinned `iwer@2.8.0`, a
  dev dependency) emulates a Quest in that script and in `dev:quest` only; a check fails if it
  reaches `dist-quest/`. With it, Q0 tests that a session starts, renders stereo frames, ends and
  recovers; Q2 tests real `XRInputSource.gamepad` reads; Q3 tests `visibilitychange`.
- A rendered check that scrubbing one grid patch cleans that patch, with the rig turned and scaled.

### 3.6 Finale (Q8; larger than a camera swap)

`FinaleStage3D` owns its renderer and PMREM environment, moves its camera in `renderCity` and
`renderEnding`, projects effects through that camera (point sizes, the ray-marched fractal), uses
`GlowPass` for its look, head-locks the molar during the credits, and calls `forceContextLoss()` on
dispose (which would end an XR session). `CityFinaleOverlay` supplies the host, score text, fades,
Skip, pause and song changes on a 2D canvas. The show is a diorama (relief bent at radius 70), so
the flight stays in front of it. Plan:

- Extract scene construction and the time-driven update from the camera; each host keeps its own
  renderer; the Quest moves the rig along the flight and never calls `forceContextLoss()` on the XR
  renderer. `finale3d.ts` and `cityFinale.ts` (Swift checksum twins) do not change.
- **The 30-second show (60 s song / 72 s ending) stays exactly as AGENTS.md fixes it.** The Quest
  adds a lead-in before it and a glide after it, on a looped song until the owner's VR music
  exists; the shared show's timing is untouched.
- XR versions of the host, text, fades, Skip and pause; nothing head-locked; Lookouts selectable
  before the first camera movement, including on a player's first seal; exit and replay in the
  same session tested.

## 4. Slices

Each slice: acceptance checks written first, pre-code review, a separate coder, a Sonnet review of
the exact diff, independent QA, then merge into `quest`. Desk slices need no headset. The engine
decision moves forward (Q5) so less work is built before it.

| # | Slice | Where | Exit |
| --- | --- | --- | --- |
| Q0 | **Quest build skeleton.** §3.2 isolation; `quest.html`, `src/quest/main.ts`, `dev:quest` / `build:quest`, `public-quest/`, `dist-quest/` ignored; WebGL2 renderer with XR enabled; Enter VR / passthrough buttons only where supported; desktop preview camera otherwise; IWER in dev and the browser script only. | desk | `tsc` clean; all existing tests pass; import-walk guard; `dist/` file list unchanged and `dist-quest/` has no web `sw.js`, manifest or IWER; browser script: preview loads with no errors, an emulated session starts, renders, ends and the preview recovers. |
| Q1 | **Made world, rig and tabletop city.** Sky, table, XR lighting; any cartridge at identity with the rig fitted from its extents (Pulp Rescue's 32×32 board under Toronto's 64-wide skyline; a city with no art falls back cleanly); the Quest stage presenter (plaque visible); city picker in the preview. | desk | Unit tests: rig fit for all six cartridges plus a synthetic future one; table point → grid cell. Browser script: each city renders with plaque visible, no errors; front, oblique and rear views checked. |
| Q2 | **Driving.** Fixed-step loop; §3.4 input (gamepad, keyboard in preview); scrub, Floss Zip, rinse, Disclose, Surge; HYDRA-1 and entities; zone bar and goal line as a world panel; Quest save keys; `mission:complete` handling. | desk | Unit tests for §3.4 (rotated table, opposite sides, looking down, latch/consume, source loss) and the loop. Browser script with IWER: drive Toronto to a seal through emulated gamepad input, observing `district:sealed` and the visible zone, skyline and goal change; scrubbing one patch cleans that patch. |
| Q3 | **Session life.** Recenter, exit, pause on XR `visibilitychange`, no time jump on return, audio follows, VR ↔ passthrough switch keeps the run. | desk, then headset | Unit tests; IWER `visibilitychange`; on headset: enter, exit, re-enter twice. |
| Q4 | **Headset day 1–2** (owner unboxes the Quest). HTTPS preview in the Quest browser; table height and scale; frame times on Quest 3 (`updateTargetFrameRate(72)` checked); storage behaviour (eviction, reinstall) checked early because the save depends on it. | headset | Run log. |
| Q5 | **Engine comparison, early.** A Toronto "beauty corner" and a short flight passage in WebXR and in a Unity URP slice, Quest 3S after a 15-minute warm-up. | headset | Frame times (72 fps, 13.9 ms) and the owner's choice by eye. Decides the engine before Ride inside, Practice and the finale. |
| Q6 | **Ride inside** with the comfort rules, blink zips, tight-space narrowing, dash city model, return to table. | desk + headset | Comfort ladder; no roll, pitch or shake in code (test). |
| Q7 | **Practice**: brush and floss pick, See inside (temporary per-surface contact data), Free modes, Practice Ritual, badges. Mirror convention stated (the wearer's upper right is on their right, as in the coach); hand motion maps so a short real stroke is a short stroke on the model; rinse a separate exercise; a dental reviewer checks the animations. | desk + headset | Coach timing reused unchanged (test); practice never writes brushing records (test). |
| Q8 | **Finale flight** per §3.6. | desk + headset | Existing finale tests unchanged on both editions; every city yields a safe flight path (test); owner flies Toronto. |
| Q9 | Every city through Ride inside and the flight; Home, settings, all languages, accessibility; shared stage-presenter extraction if the web route won. | desk + headset | Full campaign on headset; translations complete. |
| Q10 | Store package: own manifest and offline scope, installed offline, storage survives an update, Mixed Ages launch age-category handling, listing, comfort rating. | headset | Store submission checklist. |

Q4 onward needs the Quest. Q5 also needs a Quest 3S (borrow or buy). Comfort testing needs four
to six testers of different ages, with their or their family's agreement.

