# Q2 re-review (Sonnet): `git diff 1357fa6..89667de`

**Verdict: APPROVE.** All ten findings are fixed, and each fix is sound and falsifiable. The new code has three low-severity issues and no should or must. I read the diff, the new tests and `playClock.ts`; I did not run vitest, the smoke or a build. The `dist-quest/assets` files are dated 22:39, after the 22:18 head commit, and contain none of `hideFloss`, `throwFrame`, `frameLog`, `xrOccluded`, `holdSim`, the throw message or `future_host`.

## My ten findings

| # | Status | Evidence |
|---|---|---|
| 1 pause wiring untested | Fixed | `playClock.ts` is a pure unit and `main.ts:404` calls `clock.setPaused`. `tests/questPlayClock.test.ts` checks the pause (no steps, stick, trigger and bearing released), resume with no burst or jump, a press or held button through the pause not counting as a press, a double pause, and a step that leaves a press waiting. `pauseCheck` in the smoke drives IWER `visible-blurred`: steps, `simSec`, probe, `lastCommand` frozen over more than 10 XR frames, `scrubHeld` and the latch cleared. On return, `frameLog` shows the first frame back with 0 steps, none after with more than 3, and sim time within wall time. It fails if the pause is not wired. |
| 2 circular bearing | Fixed | `bearingAndPanelChecks` asserts the real latched forward: (0, -1) seated and released to null on letting go, then (-1, 0) from the east side. The expected values are independent of the game's own latch, so the circularity is gone. |
| 3 weak pixel checks | Fixed | The goal line needs at least 200 changed pixels inside its box plus contrast. Segment 1 needs at least 50% gold (#facc15) and at most 5% teal after the seal. Both are falsifiable. |
| 4 one-sided panel | Fixed | `faceToward`, `panelYawToward` and `turnPanel` turn the panel about y. A 4 degree dead band means no jitter. It snaps after `place()` and eases the short way with no overshoot, and the unit tests cover all four sides. The smoke checks from the east that facing is above 0.995, the goal line is at least 120 px wide left to right (a back-face would be negative), and contrast is at least 40. It then checks that sitting back turns the panel to face the seat. |
| 5 throw ends the loop | Fixed | `drawFrame` is wrapped in try/catch calling `report(err)`, with the interpolation `finally` kept. `throwOnce` plus `thrownFrameRound` assert the status line, `lastError` and more than 20 further frames drawn. |
| 6 language | Fixed | Recorded in the plan as O5. |
| 7 key prefix | Fixed | Recorded as O6. The new `questSave` test scans `src/quest/*.ts` for quoted or backticked `mouthlife…` keys. It requires at least one and that every one is `save.ts` with the prefix. A comment's `mouthlife_quest_…` does not match because of the ellipsis. |
| 8 test-only code in production | Fixed | See (b). |
| 9 soft assertions | Fixed | The `if (wrong)` guard is gone. The new test builds the ray the inverse would put on W, asserts the inverse reading hits W, asserts the true room-space answer is far off the board (so the forward reading gives null), and asserts that on a huge board the forward reading equals the room-space truth. It fails if forward and inverse are swapped. The 8-step test is renamed and now asserts the real maximum is 6 or 7 and below 8. |
| 10 context restore | Fixed | The restore handler calls `enamel.markTextureNeedsUpdate()` and `entities.markTexturesNeedsUpdate()`. `contextLossRound` compares a 4x3 grid of regions before and after (max change at most 30, median at most 10). It guards against a blank board, but cannot prove the marks themselves are needed, because three.js re-uploads anyway. That is acceptable as a regression guard. |

## Specific questions

**(a) `xrOccluded` and the 17-sample floss check: a real test.**
- The samples are t = 0.10 to 0.90 in steps of 0.05, which is 17 (indices 4 to 36). Occlusion comes from the left eye by raycast against every visible, depth-writing mesh except the floss mesh.
- To pass it needs at least 8 samples in sight, at least one on each side of t = 0.5, and no in-sight sample without a beam pixel within the slack of 0.3 times pixels-per-unit plus 2.5. It also needs more than 30 beam pixels and at most 2% stray, and the stray test counts a beam running past the endpoints.
- Marking too many samples hidden can only lower the count below 8 and fail, so it cannot pass vacuously. The residual risk is flakiness, not vacuity: terrain relief done in the vertex shader would not appear in a raycast, so a sample could count as in sight while really hidden. That would fail the check, not pass it.
- Low (#12): a sample right at a bridge's silhouette edge can be matched by beam pixels from the neighbouring visible part within the slack.

**(b) `TEST_HOOKS` gating: correct.**
- `DEV || VITE_TEST_BUILD === '1'` matches `vite.config.ts:131`, which defines `'1'` for the `test-build` and `quest-test` modes.
- Production needs outside the gate: `renderNowSec`, `alpha = lf.alpha`, `session.step(dt, cmd)` with `take()`, `simHeld` defaulting to false, `scrubbing`, the reduced-motion handling, `clock.*` and the facing call all sit outside any `if (TEST_HOOKS)` block.
- Inside the gate: `held.*`, `lastCommand`, `taken`, `stepsTaken`, `frameLog`, the future city, the hook, `hideFloss` and `throwFrame`. `QuestRun` takes `logEvents` as `TEST_HOOKS`, and `beacon:collected` and `mission:complete` are subscribed regardless.
- Nothing production needs sits inside a gate by mistake.
- Low (#11): `checkBuildFiles` only checks for `__MOUTHLIFE_QUEST__` and `future_host`. Nothing would catch a later test-only name leaking into `dist-quest`. Add `hideFloss|throwFrame|frameLog|xrOccluded|holdSim` to the not-expected check.

**(c) `playClock.ts` and `turnPanel`: sound.**
- `PlayClock` is a thin pairing of `FixedStepLoop` and `QuestInput`. `take()` consumes the presses, so a step that skips it leaves them waiting, and that is tested.
- `turnPanel` uses a hysteresis of start 4 degrees and stop 0.5 degrees, with a shortest-way atan2 wrap and a 0.25 s time constant. Tests cover sway giving no change (an exact zero), a wrap across ±π that stays monotone and never goes through 0, and dt = 0 giving no turn.
- Low (#13): `faceToward` converts the eye with `room.worldToLocal` while `room.matrixWorld` is one frame old. On the frame straight after `showCity` changes the rig scale, the snap uses the previous city's matrix, then eases to the right yaw within about 0.25 s. Harmless, but `room.updateWorldMatrix(true, false)` before the conversion removes it.

**(d) Changed Q1 rear-view check: not weakened.**
- The colour criteria (warm strip, contrast with the sky at least 60, stable over two frames) and the identity check are unchanged.
- The probe point now moves along the same strip to the first of x = 30, -4, 68, -8, 72 that the panel's screen box (plus 4 px) does not cover. If every candidate is covered, the point stays on the covered base and the check fails, so it fails safe.
- The panel now faces the camera in the rear view, so judging a covered point would have been wrong.

**(e) New defects: none above low.**
- The per-frame catch means a persistent fault is reported every frame and the status line stays on the error message after later good frames. That is acceptable, but a later clearing would be neater.
- Low (#14): the contextLoss region thresholds run against a live preview (sim not held). They could flake on a busy frame if entities move in a region. They passed in the coder's runs, but consider holding the sim and visuals around that comparison.

## Open items (all low)
- #11 Add the stripped names to `checkBuildFiles` in `scripts/quest/smoke.mjs`.
- #12 Optional: log the hidden and nearest values for flake triage. It already prints them in the detail string.
- #13 `src/quest/panel/WorldPanel.ts` `faceToward`: update the room matrix before the world-to-local conversion.
- #14 `smoke.mjs` `contextLossRound`: hold the sim and visuals while comparing.
