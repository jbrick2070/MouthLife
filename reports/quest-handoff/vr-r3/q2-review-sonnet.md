# Q2 post-code review (Sonnet): `git diff f671895..1357fa6`, branch `quest`

**Verdict: APPROVE WITH CHANGES.** No must-fix. The loop, input maths, ray transform, save isolation and completion wiring are correct. All 25 files sit inside the allowed paths. I ran `npx vitest run tests/quest*.test.ts` (176 pass) and `tests/eraseSave.test.ts` (27 pass). I did not run the browser smoke or any build. The findings below are 5 should and 5 low.

## What I verified (so the findings below are not re-litigated)

- **Fixed-step loop.** `src/quest/loop.ts` matches `ClockController.tickFrame` (303-328): 1/60 s step, 100 ms clamp, `subSteps < 8`, accumulator zeroed at the ceiling. Alpha stays in [0, 1). A NaN or backwards timestamp gives 0. `pause()` and `resume()` restart from zero, and `restart()` is called on session start, session end and city change. The 8-step reset branch is unreachable with the 100 ms clamp (at most 7 steps), as on the web. The parity test reads the source text, so the constants cannot drift silently.
- **Bearing latch.** `mapping.ts` and `QuestInput.ts` are right. The latch happens on leaving the dead zone and is released when the stick returns. Head position alone feeds it, so pitch cannot matter. With no pose it falls back to the last bearing. `mapStick`'s "right" is (-fz, fx), which is correct for x east and z south.
- **Aim ray.** `aim.ts` uses the rig's forward `matrixWorld`, not the inverse. three r174's XR camera update composes `parent.matrixWorld * pose`, so it is consistent with the rig being the camera's parent (`main.ts:254-255`). `readControllers` calls `rig.updateMatrixWorld()` first. The unit test uses an off-centre hit at rig height 0 and 1.6 m. The "inverse would aim elsewhere" assertion sits in `if (wrong)`, so it is soft (see finding 9).
- **Button latch.** Presses latch across zero-step frames and the first step consumes them. A held button is one press. Both Disclose bindings are covered. A lost source, or a source that returns with a button already down, gives no press. Pause drops pending presses and held input. All of this is tested.
- **Save isolation.** `SaveSystem(bus, prefixedStorage(...))` routes every read and write through the prefix. `SaveSystem` has no direct `window.localStorage` use apart from its no-`customStorage` fallback (`SaveSystem.ts:706`, `:1013`). Two shared calls write `window.localStorage` directly, but only on erase paths the Quest never calls: `clearBrushNotes()` at `SaveSystem.ts:963` and `clearDiary()` at `:965`. The shared modules in the Quest import graph that touch `localStorage` directly are `pacerPrefs`, `pendingBrush`, `testDiary`, `controlBindings` and `hudHelpers`' hint store. I found no runtime call to any of them from `src/quest/` (import-closure scan plus grep). The built bundle and the smoke check "only mouthlife_quest_ keys" agree.
- **Completion handler.** `recordQuestMission` mirrors `main.ts:774-796` in the same order: Pulp Rescue resolve, ions and save; Arcade `restoreFullSmoothBask`; `recordMissionCompletion` with the breakdown and the cartridge's `historyNoteIds`; the report facts. It also fixes the web's `indexOf = -1` edge. `WorldSession.finishMission` runs once (`completed` guards it). `QuestRun.attach` detaches first, and `MountedCity.dispose` calls `bus.clearAll()`, so there is one subscription per run. The tests cover first clear, repeat clear, Pulp Rescue win and timeout, reload, the old-bus-ignored case, and the beacon. The one-bus-per-run design and `QuestRun` listening on the shared save bus for `upgrade:unlocked` is correct.
- **GPU and listener lifetime.** All `EntityBatchRenderer` meshes are built in its constructor (no mesh creation after line 806), so the constructor-time `frustumCulled = false` traverse covers them all. One batch for the stage's life mirrors `SceneManager`. The per-city resources are `owned` and disposed (Q1's memory lap check still covers it).
- **Hook gating.** The `import.meta.env.DEV || VITE_TEST_BUILD` block removes the hook. `dist-quest/assets/quest-*.js` has no `__MOUTHLIFE_QUEST__`, `holdSim`, `setPlaqueCleared`, `iwer` or `autopilotCartridge`; the test build has the hook and no `iwer`. IWER's dynamic import is gated by `import.meta.env.DEV`.
- **Wording, art, network.** No four-point sparkle in the diff. `panelText` swaps ✨ for ★ (U+2605, five points), after translation. No audience wording issues. No `fetch`, XHR or WebSocket in the Quest path, and locale chunks are same-origin files.
- **Bursts.** I checked eight bursts in `bursts.ts` against `main.ts` 482-724; positions, counts, speeds and colours match.

## Judgement of the eleven declared deviations

1. **Keys E floss, Q surge, R scan, Space scrub: ACCEPT.** `controlBindings.ts:361-362` gives floss `k:8` (E), surge `k:20` (Q), scan `k:21` (R), scrub `k:44` (Space). Astra's change overrides the brief's F/E/R. The preventDefault and blur handling are sound.
2. **Floss with no board hit uses smart aim: ACCEPT.** `InputManager.ts:1228-1250` sends `aimWorldPos = null` without a cursor, and `WorldSession.fireFlossActuator` then calls `findSmartFlossDirection`. When the right ray does hit the board the aim is non-null, which is the mouse-cursor behaviour on the web.
3. **Hooks hold the sim: ACCEPT.** The wipe fixture now holds the sim and restores the previous hold (`main.ts:725-745`). Driving starts from a held fresh Toronto (`smoke.mjs:701`, `emulatedRounds`). See finding 8: some hook-only branches remain in production code.
4. **XR visibilitychange pause: ACCEPT, but see finding 1.** The plan puts this in Q3; it is cheap and correct in code, but it has no test.
5. **Locale chunks allowed: ACCEPT.** The regex names exactly the nine packs, and the built files match the glob in `uiTranslator.ts:126-130`. See finding 6: nothing in the Quest sets a language, so these chunks are never fetched in production today.
6. **Separate entity groups, one batch, `frustumCulled=false`: ACCEPT.** Verified above.
7. **Q1 tests adjusted: ACCEPT.** The change is the new `mount(cartridge, save)` argument and the lamp expectation. The lamp test copies `SceneManager.updateOralLighting` (1050-1055), which is correct as a parity pin.
8. **★ for ✨: ACCEPT.**
9. **`QUEST_KEY_PREFIX` as a template literal: ACCEPT, as low (finding 7).** It does evade `eraseSave.test.ts`'s `'(mouthlife[._]…)'` regex: a quoted `'mouthlife_quest_'` would match and the test would then demand an erase/kept entry. It does not hide a defect today: the web never writes those keys, and the Quest's own erase is Q9. But it games a guard by shape rather than by decision.
10. **Smoke leans the head in; `--dist` looks straight down: ACCEPT.** Leaning in is what a player does. `--dist` is capped at pitch 1.4 rad (not exactly down), which is fine for the bearing. See finding 2 for the circularity this adds.
11. **Beam pixels with versus without the beam (`hideFloss`): ACCEPT, and it is good.** Both frames are held (sim and visuals), so only the filament differs. `flossPoint` mirrors the shader's bend, so a shader change would fail the check.

## Findings

1. **[should] XR pause/resume wiring is untested.** `main.ts:377` wires `visibilitychange` to `setPaused` (`:422-431`), and neither vitest nor the smoke exercises it. `tests/questLoop` and `tests/questInput` cover the parts, but not that the event pauses both and resumes with no jump.
   - Failure: if `setPaused`'s `paused === loop.isPaused` early return, or the listener, is wrong, held trigger and stick would keep driving through the system menu, or time would jump on return.
   - Fix: extract the pair (loop plus input) into a small tested unit, or drive IWER's visibility change in the smoke: hold the stick and trigger, set `visible-blurred`, assert `sim.steps` and `simSec` stand still and `lastCommand` is neutral, then restore and assert no step burst.

2. **[should] The browser drive is circular on the bearing.** The in-page driver turns its stick through the game's own `input.latchedForward` (`smoke.mjs:518`, `stickToward` in `autopilot.mjs`). If the XR head-to-bearing path were wrong (sign, wrong matrix), the driver would invert whatever the game latched and every check would still pass. The pure tests cover `horizontalBearing`, but nothing checks `readControllers`' head (`main.ts:506`) through the real session.
   - Fix: in `vrPlayRound`, after the first stick push from the seated pose, assert `latchedForward` is about (0, -1). Also move the emulated head to the east side, push, and assert it is about (-1, 0).

3. **[should] Two "on screen" checks are weaker than they read.**
   - `smoke.mjs:792` passes with `goalChange >= 1` (a mean sum-of-channel change of 1 across the goal box) plus text contrast of the after-image. A texture that never redrew can still clear that bar, because the card is 92% opaque over a changing background. The only proof the goal line redraws on the texture is this pixel check, since the hook reads the model.
   - `smoke.mjs:789` shows segment 1 changing, but segment 1's fill also goes from 0 to full during the drive, so the check passes without the gold seal colour or check mark.
   - Fix: count changed pixels in the goal box (`changedPixels`, a threshold of a few hundred) and sample the segment's fill colour after the seal (about #facc15, not teal #2dd4bf).

4. **[should] The panel is unreadable from three sides of the table.**
   - `WorldPanel.ts` builds a single-sided `PlaneGeometry` at the north edge facing +z, and `main.ts:475` only repositions it per city. The plan (§2) says "wherever you stand or lean round the table" and the brief says "facing the player". A player on the north, east or west side sees nothing or a sliver, even though the bearing code explicitly supports driving from any side.
   - Fix: yaw the panel (room frame, about y only) toward the head or camera each refresh, or use two back-to-back planes. Add a check at another side.

5. **[should] One thrown error ends the render loop for good.** three r174's `WebGLAnimation.onAnimationFrame` re-requests the next frame only after the callback returns (`node_modules/three/src/renderers/webgl/WebGLAnimation.js:8-14`). The Q2 callback (`main.ts:523-595`) runs the sim step, the completion handler (a bus `emit` with no try/catch, `EventBus.ts:23`), the panel redraw and `stage.update`. The only `finally` just ends interpolation.
   - Failure: any exception (a sim bug, a bad save, a canvas error) leaves the headset showing a frozen frame with no recovery and no message.
   - Fix: wrap the body in try/catch that calls `report(err)` and continues, keeping the `finally`.

6. **[low] Nothing sets the language in production.** `uiTranslator.setLanguage` is only called from the test hook (`main.ts:906`), so a non-English headset always shows English and the allowed locale chunks are never loaded. The brief allows English for the preview, but the guard change is currently dead capability. Note it for the Q9 settings work. The panel's own text fit is tested through `setLanguage('de')` and the fit unit tests.

7. **[low] The key-prefix workaround should be a decision, not a trick.** `save.ts:12` uses a template literal to dodge `tests/eraseSave.test.ts`. Today that is accurate (see deviation 9), but the web's Erase Save will never clear Quest data, and a future shared-origin deployment would leave a Quest save undeletable from the web.
   - Fix: keep it, but add a one-line note to `docs/quest-plan.md` §7 (Quest erase lands with Q9), and add a `tests/questSave` assertion that no other quoted `mouthlife…` key appears under `src/quest/`.

8. **[low] Test-only logic remains in production code.** `held.hideFloss` (`main.ts:580`, two matches in `dist-quest`), `held.on` and the `held.sim`/`held.visuals` branches run in the shipping loop; the event log (64 payloads) is also kept in production. They are unreachable without the hook, so there is no capability leak, but they add dead code and a payload log to the shipping bundle. Gate them with the same `DEV || VITE_TEST_BUILD` constant if you want a cleaner bundle.

9. **[low] Two assertions are soft.**
   - `tests/questInput.test.ts` guards "the inverse would aim elsewhere" with `if (wrong)`, so it passes vacuously when the inverse misses the board. Use `expect(wrong === null || far).toBe(true)`.
   - No test reaches the 8-step reset branch (it is unreachable behind the clamp); that is accurate to the web, but the test name "never takes more than 8 steps" overstates what it proves.

10. **[low] Context restore does not re-mark the entity batch or enamel textures.** `SceneManager.ts:414-418` calls `enamelMat.markTextureNeedsUpdate()` and `entityBatch.markTexturesNeedsUpdate()` on `webglcontextrestored`. The Quest handler (`main.ts:337-341`) only fixes the status line. three re-uploads textures with a non-zero version after a restore, so this may be fine, but nothing in `contextLossRound` checks the picture after restore (only frame counts and the status line). Call both marks in the restore handler, or add a pixel check after restore.

## Scope and rules

Changed files are all under `src/quest/`, `scripts/quest/`, `tests/quest*.test.ts`. No shared file changed (no `quest.html`, `vite.config.ts` or `package.json` change either). The built `dist-quest` carries no hook or IWER.
