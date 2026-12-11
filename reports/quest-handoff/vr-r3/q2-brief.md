# Coding task: slice Q2, driving HYDRA-1 on the table

You are the coder for slice Q2 of MouthLife for Meta Quest. Work only in the git worktree
`/private/tmp/mouthlife-quest` (branch `quest`; slices Q0 and Q1 are done: the separate Quest
build, the made world, the scaled rig with the city at identity, the Quest stage presenter in
`src/quest/stage/`, the city picker, `scripts/quest/smoke.mjs` with dev / `--dist` /
`--dist-test` modes, IWER in dev and test builds only). Read `docs/quest-plan.md` first,
especially §3.3, §3.4 (input), §3.5 (testing) and the Q2 row of §4, then `AGENTS.md`. Do not change
shipping code outside `src/quest/`, `scripts/quest/`, `quest.html` and new `tests/quest*.test.ts`
files. If a shared file must change, stop and say why.

## Build

1. **Fixed-step loop** (`src/quest/loop.ts`, pure and unit-tested): an accumulator driven by the XR
   animation loop's timestamps (not window rAF, not `ClockController`), stepping
   `WorldSession.step(dt, input)` at the web game's fixed step (find it in `ClockController` /
   `main.ts` and reuse the same constant), at most the same maximum steps per frame, dropping
   excess time after a long gap (no spiral), and calling `beginRenderInterpolation(alpha)` /
   `endRenderInterpolation()` around drawing as `main.ts` does. Pause stops the accumulator; resume
   starts from zero elapsed (no time jump).
2. **Input** (`src/quest/input/`, the mapping pure and unit-tested), per plan §3.4:
   - Left stick moves HYDRA-1. **Forward is the horizontal bearing from the head to the board
     centre**, latched when the stick leaves the dead zone and held until it returns to it. Map the
     stick through that bearing into cartridge x/z for `moveX` / `moveZ`. Use the web game's dead
     zone if it has one.
   - Buttons (handed `XRInputSource.gamepad`, standard xr-standard mapping): right trigger = scrub
     (held); A = Floss Zip; B = rinse (Surge when the meter is full: `fireRinseRequested`, as on the
     web); left trigger or X = Disclose. Check the web game's actual action set and names in
     `InputManager.ts` / `GamepadInput.ts` and mirror them; if a mapping above conflicts with how the
     web game treats an action (e.g. floss needs an aim point), follow the web game and say so.
   - `aimWorldPos`: from the right controller's ray intersected with the board plane, mapped into
     cartridge space through the rig inverse (Q1 has the maths); null when the ray misses.
   - Button presses latch across frames with zero sim steps and are consumed exactly once across
     multiple steps; held input clears when a source is lost or the session pauses.
   - Desktop preview: keyboard (WASD / arrows to move relative to the preview camera's bearing to
     the board, Space scrub, F floss, R rinse, E disclose) so the drive can be tried without a
     headset; reuse the web game's keys if they differ and say so.
3. **Play:** load the chosen city's `WorldSession` for play (the Q1 mount plus stepping). Draw
   HYDRA-1 and every entity through the shared `EntityBatchRenderer` (as `SceneManager` does; extend
   the Quest presenter, naming the copied source lines). Effects (floss beam, rinse wave, disclose,
   foam, seals) must appear where the sim puts them on the board.
4. **World panel:** the zone bar and the one goal line as a panel standing just beyond the far
   edge of the table, facing the player, drawn to a canvas texture with the shared pure helpers
   (`zoneBarModel`, `computeObjectiveBreadcrumb`) and the existing `t()` translations (English is
   fine in the preview; the panel must not break with other languages' longer strings).
5. **Save:** the Quest save through `SaveSystem` with a prefixing `StorageLike` passed as
   `customStorage`, keys starting `mouthlife_quest_`. No Sync Codes, no import/export. Audit and
   list (do not change shared code) any shared module the Quest path uses that writes
   `window.localStorage` directly.
6. **Mission complete:** the `mission:complete` handling that `main.ts` does on the web (scoring,
   awards, what gets saved), reproduced in `src/quest/` for the Quest save, minus anything tied to
   Sync Codes, the watch or real brushing. Name what you mirrored and what you left out.
7. Extend the dev/test hook with what the browser script needs (sim time, probe position, district
   seal states, last events), dev and test builds only.

## Tests (vitest)

- `tests/questLoop.test.ts`: fixed step, max steps per frame, long-gap clamp, pause/resume with no
  jump, interpolation alpha in [0, 1).
- `tests/questInput.test.ts`: the bearing mapping from a rotated table, from opposite sides of the
  table, and with the player looking down (pitch must not change the bearing); latching while the
  stick is held and re-latching after it returns to the dead zone; glancing aside while holding the
  stick does not steer; button latch/consume across zero and multiple steps; held input cleared on
  source loss and pause; aim ray hit/miss and its mapping to a cartridge cell.
- `tests/questSave.test.ts`: the save writes only `mouthlife_quest_` keys and round-trips.
- A sim-level test: a scripted input sequence drives Toronto's first district to a seal through the
  Quest loop + input mapping (no browser), observing `district:sealed`.

## Browser script

Extend `scripts/quest/smoke.mjs` (keep all earlier checks, all three modes):
- Dev and `--dist-test` with IWER: in a VR session, drive Toronto with **emulated gamepad input**
  (IWER's controller API) until the first district seals; observe `district:sealed` through the
  hook **and** the visible change: the zone bar segment, the skyline lights for that district and
  the goal line all change on screen (compare screenshots before and after).
- Scrubbing one patch cleans that patch: steer to a known cell, scrub, and check that cell's
  plaque falls in the sim and that the same projected patch on screen changes, with the rig as
  fitted (Q1 shows how to project a board point).
- Floss Zip: the beam is drawn between the sim's endpoints on the board (project both endpoints and
  check the beam pixels lie between them).
- Preview with the keyboard: a short drive moves HYDRA-1 in the expected direction.
- No console, page or WebGL errors throughout; no off-device requests.

## Exit

- `npx tsc --noEmit` clean; `npm test` all pass (Q1 ended at 4,350 passed, 1 skipped) plus yours.
- `npm run build` succeeds with `dist/` file list unchanged; `build:quest` and `build:quest:test`
  succeed with no warnings.
- `smoke.mjs`, `--dist` and `--dist-test` all PASS (run with `PLAYWRIGHT_DIR=/private/tmp/pw`).

## Rules

All-ages wording; no four-point sparkle shapes; nothing leaves the device; small readable code with
brief comments where intent is not obvious. Commit on `quest` in small logical commits, each ending
with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Do not push or merge. Headless
browsers only, no simulators.

Report: files changed, commands with trimmed output, screenshots (save with `--shots` to
`/private/tmp/claude-501/-Users-jab-MouthLife/11062a83-a16b-46ec-b95b-96a83a3e219d/scratchpad/q2/`),
how driving feels in the preview (honestly), what you mirrored from `main.ts` and what you left out,
anything you could not do, and every deviation from this brief.

## Changes from Astra's pre-code review and Sonnet's Q1 review (these override the brief above where they differ)

### Must fix

1. **Correct the ray transform.** Q1 puts the cameras under the scaled rig and leaves the city at identity. An XR reference-space ray reaches cartridge space through the rig’s **forward** world matrix. A controller ray already expressed in Three.js world space is already in cartridge units. Applying the inverse as instructed would misplace aim. Test a known off-centre hit from the actual `targetRaySpace`, including the standing offset. `src/quest/main.ts:130–153`, `src/quest/rig.ts:80–100`.

2. **Wire the mounted session to the Quest save and completion listener.** Q1 creates a private `EventBus` and a fresh default save on every mount. That can leave driving functional while upgrades disappear and completion events go unheard. Use the loaded Quest save and one completion subscription per active run. Reuse `recordMissionCompletion` with the emitted breakdown and mounted cartridge’s history IDs. Test an Arcade first clear, repeat clear, and Pulp Rescue win/timeout through the handler, then reload and verify rewards, records and companion state. A Toronto district seal never exercises Arcade completion. `src/quest/stage/QuestStage.ts:88–91`, `src/engine/sim/WorldSession.ts:217–222,1309–1345`, `src/main.ts:774–796`, `src/engine/persistence/SaveSystem.ts:1222–1268`.

3. **Isolate Q1’s plaque-wipe test from live play.** It zeros the entire grid, waits several frames, then restores only density. With Q2 stepping, those frames can restore colonies, seal districts or finish Rescue and write rewards. Freeze simulation during this rendering fixture or give it a disposable session and save. Start the driving check from untouched Toronto state. `scripts/quest/smoke.mjs:332–350`, `src/quest/main.ts:477–489`, `src/engine/sim/WorldSession.ts:1246–1261,1315–1322`.

4. **Test the actions a seal cannot prove.** A normal floss cast also produces beam endpoints. Require `floss:sliced.zipped === true` and arrival at the far mouth. Check beam pixels against the active XR eye, allowing for terrain height and filament curvature. Exercise both Disclose bindings and B at empty and full meter. Q1 sets both wave strengths to zero, so check their rendered origins as well as their events. `src/engine/sim/WorldSession.ts:629–641,803–809,917–923`, `src/engine/render/EntityBatchRenderer.ts:1072–1082`, `src/quest/stage/QuestStage.ts:165–181`, `scripts/quest/smoke.mjs:457–461`.

5. **Make the visual exits specific.** The goal can legitimately stay the same across a seal because remaining colonies and domes take priority. Choose a scripted transition with known before/after text and check the affected panel and district light separately. For the scrub patch, move HYDRA-1 clear before the after-image so its hull or foam cannot satisfy the pixel comparison. Add a visible keyboard-drive check to `--dist`; its current production path would pass with gameplay compiled only into test builds. `src/ui/hudHelpers.ts:330–352`, `src/engine/render/SceneManager.ts:778–791`, `scripts/quest/smoke.mjs:646–655`.

6. **Reconcile translations with the build guard.** The existing translator dynamically imports locale packs. Loading them produces locale chunks, while the Quest allow-list admits only `quest` and `three` JavaScript chunks. Permit the specific locale outputs and test one longer translation in the built panel. Pass `false` for controller goal hints. `src/i18n/uiTranslator.ts:126–130,188–197`, `scripts/quest/allowedFiles.mjs:4–9`, `src/ui/hudHelpers.ts:309–321`.

### Should fix

- Specify the **100 ms delta clamp** as well as the eight-step ceiling. Importing `FIXED_DT` also reaches the native-platform module during development. A Quest-local constant with a parity test avoids that dependency. `src/engine/ClockController.ts:12–16,313–328`, `src/engine/nativePlatform.ts:1`.
- Use the shared radial dead zone with the **handed XR thumbstick axes 2/3**. For preview, E/Q/R are existing Floss/Surge/Scan bindings. `src/engine/GamepadInput.ts:107–129`, `node_modules/iwer/lib/device/configs/controller/meta.js:21–25`, `src/engine/controls/controlBindings.ts:369–372`.
- Keep one entity batch across city changes and apply Q1’s XR culling workaround to new meshes. The batch’s `dispose()` releases only two resources. Compare stereo draw counts at equivalent simulation states because entity visibility changes during play. `src/quest/stage/QuestStage.ts:113–119`, `src/engine/render/EntityBatchRenderer.ts:1083–1085,1373–1376`, `scripts/quest/smoke.mjs:456`.
From Sonnet's Q1 review: every new mesh (entities, effects, panels) needs frustumCulled = false under the scaled rig (three's XR union frustum mixes units). Drive the headlamp from the probe as the flat game does (Q1 left a TODO). The Q1 fixes (per-city table sized to the drawn board plus a rim, applyRigPose helper, QuestStage.dispose, mount-failure safety) land just before you start; build on them.
