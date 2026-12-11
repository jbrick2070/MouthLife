# Q3a fix round re-review (ef790ca..5d73c4d), reviewer: Sonnet. Read only; nothing built or run.

VERDICT: GO. All earlier findings are fixed. No must-fix or should-fix items. Two nits and one watch item.

Checks across the round: every new TEST_HOOKS use is an `if (TEST_HOOKS) {...}` statement. The only non-`if` mentions are the constant and the QuestRun argument that existed before. Nothing outside src/quest, tests/quest* and scripts/quest changed.

## Status of earlier findings
- #1 stray overlays: FIXED, with the tangent maths and draw order below. The three per-camera quads are gone. One 2x2 quad is added to the scene, and its vertex shader outputs `vec4(position.xy, 0, 1)`.
  - Tangent maths: `inverse(projectionMatrix) * vec4(xy, 1, 1)` perspective-divided, then `d.xy / -d.z`, gives the tangents of each clip corner through the view's own projection. three.js sets the projection per XR eye, so each eye's off-centre frustum is handled. The tangents are linear across a perspective view, so varying interpolation is exact. WebGL2 has `inverse()`.
  - Winding and culling: the quad's clip-space winding matches the PlaneGeometry, so it is front-facing in every view. frustumCulled is false, depthTest and depthWrite are off, and z = 0 is inside the clip volume, so it cannot be culled or hidden.
  - Order: renderOrder 1000 is a transparent object, drawn after the dash (900), the reticle (950/949 and the stem and rim) and everything else. The preview camera and both XR eyes each draw it once, relative to their own view.
  - The new smoke checks (60° head turn plus pitch, compared with and without the overlay through hideOverlay, and a preview check for a dark wall) test the right thing.
- #2 reticle in Porthole: FIXED. showReticle hides the mark when the ground point, or the marker plus its own angular size, is more than 22.5° off the window axis. The unit test covers inside, outside, the rim margin and Canopy.
- #3 floor disc: FIXED (removed; test asserts no `cab-floor`).
- #4 reticle/zip skew: FIXED by the latch plus hold (details below).
- #5 shipping bloat: FIXED.
  - arrivals now live only in cabLog, inside `if (TEST_HOOKS)`.
  - glyphMetrics moved to dashGlyphs.ts. main.ts imports it, but the only use is inside the hook, so it is dead code in a shipping build. Nothing else imports it.
  - The dist test-only regex now lists pinVisualClock, hideOverlay, drawnEyes, arrivalCount, arrivals, capMm, cjkMm and inkRows, so a leak would be caught.
- #7 occlusion allowance: FIXED per the report (per-point allowances). The smoke diff is large and I only skimmed it for this.
- #8 eye-floor tests: FIXED. The unit test now sinks probeY 0.5 m under the terrain, asserts the unfloored target would be below floor minus 0.2, and asserts the floor is hit exactly, so it can fail. The clearance is now also measured from the drawn mid-eye of both XR cameras (cabLog.drawn).
- Seal flake (ad16238): the xrFirstHit refresh of InstancedMesh bounding spheres and pinVisualClock are sound and test-only. pinVisualClock sets renderNowSec after the visualsHeld assignment, inside `if (TEST_HOOKS)`.
- Reticle readability (35a883c): fine. The marker is a billboard via lookAt(eye) with a fixed 2° radius. The star has 5 outer points (10 alternating vertices), so it is a five-point star with no four-point sparkle. Draw order is halo 949, then rim, star, stem and ground ring at 950.

## Scrutiny of the latch and hold (16f199e)
- Latch: QuestInput latches {aim, dest} on the press edge and clears it in command() and in releaseAll. Y, pause and view change drop it along with the pending press, so nothing stale survives.
- Held press across frames: the first frame's latch is kept while the press waits, which is the intent.
- At the table `firedFlossDest` is null, so flossStepCommand returns the command unchanged. The table path is untouched.
- Hold stalling: the hold zeroes only that one fixed step's move, and only when the zip is confirmed, which starts the zip anyway. Nothing can stall repeatedly, because the press is consumed by that step.
- Double fire and eaten press: neither is possible. kept=false only nulls the aim, so the press still fires through the sim's smart aim (the same as a no-reticle press). The sim still gates it on cooldown.
- Knock-back: `knockedBack` is true from the bump time to time plus PROBE_KNOCKBACK_SEC (conservative, since the impulse starts on the next step). It drops to smart aim and does not hold, which is right, because HYDRA-1 moves anyway.
- Cooldown and zipping: dropped, so no change from before.
- Hold-step timing: no sim step runs between the reticle computation (start of the frame, with the non-interpolated probePos) and the first step that takes the press, so the pose matches.
- Float equality: the check is `zip.to.x === dest.x`. Both come from the same pure function with the same latched aim and the same probe, so they match exactly, and any ulp mismatch fails safe to the smart aim rather than a wrong zip. Fine.

## New findings
N1 (nit) main.ts, xrFirstHit refresh: it calls computeBoundingSphere/Box on every InstancedMesh each call. That changes the sphere the renderer uses for frustum culling too, in test builds only. Harmless, but note it if culling is later tested (Q3b).
N2 (nit) Reticle marker's `eye` is the calibrated seat eye (cabFrame world position), not the live head, so a leaned head sees the billboard slightly off-axis. Invisible at 2° for lean up to 0.4 m.
N3 (watch, QA) Hold-still plus exact-match means a press at the exact edge of the entry distance can legitimately drop to smart aim after a knock. That is by design; QA should not read it as a bug.
