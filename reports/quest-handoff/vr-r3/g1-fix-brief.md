# G1 fix round

The review verdict was APPROVE WITH FIXES. The full review is at
`…/scratchpad/vr-r3/g1-review-sonnet.md`; read it. Same rules, exit gates and commit style as
`g1-brief.md`. Work on `quest` from ae9d1d7. Use small commits.

## Must fix

1. **Rounded shelf edge on the wrong half of the cylinder** (`src/quest/cockpit/cabParts.ts`
   `buildShelf`, about lines 88–90).
   - `thetaStart = Math.PI` with the Z π/2 turn keeps the lower half. As a result the top-front
     corner stays square, 3 cm of shelf top is lost, and `cab-dash-trim` floats loose in front.
   - Fix the half (the review suggests `thetaStart = 0`; check it), so the round meets the shelf
     top and front and the trim sits on it.
   - Add a vitest that fails today: the round's bounding box max y equals topY, and its min z
     equals frontZ (within 1 mm). Also check that the trim touches the round.

## From the seat (my QA of the screenshots)

2. **Binnacle struts clutter the bristle view.**
   - In `g1-dash-closeup.png` and `g1-cab-parked-toronto.png`, the two long diagonal struts run
     from the sill up to the card frame, across the glowing bristle field and close to the outer
     tufts.
   - Keep the cards where they are (the Q3a placement doesn't change). Re-route the support so
     that nothing crosses the bristle-field box in either eye from the seat. Options:
     - struts that drop from the card frame's outer corners to outside the bristle field;
     - one short post behind the cards.
   - Extend the clearance check to require the support to stay outside the bristle-field polygon
     (not only the tuft silhouettes) in both eyes at neutral and at a lean.
3. **The antenna star is very small from the seat** (`g1-antenna-up.png`: a few pixels).
   - Make it read as a star when you glance up, within the 4° halo cap. For example: a taller
     mast so it sits lower in view, or a larger star with the halo resized to suit.
   - Also fix review nit 2: the star halo is almost entirely hidden behind the star, so give it a
     visible ring or tail.
   - Report its projected size in pixels per eye from the seat looking straight up.

## Should fix (all adopted)

4. **MSAA wording.** The smoke label and the report must say "MSAA configured; effective headset
   samples unverified under IWER (default framebuffer)". Not "SAMPLES 4 seen".
5. **Halo guard.** `haloFootprint` reports the constant radii, so the ≤4° guard checks real sizes
   even for unlit jewels.
6. **Mound "no allocation" test.** Make it able to fail: required `out` parameters, or assert the
   scratch objects' identity after `update()`. Show that it fails if `update()` goes back to
   `const size = moundSize(...)`, then revert.
7. **Foam floor.**
   - Replace the peak-pixel metric with a phase-invariant one: the summed channel change in a box
     around the projected spark (for example 9×9 px).
   - Calibrate the floor from logged readings: at least 6 runs, with the spark both on and soloed
     off as a control.
   - Report the spread of the new metric and the margin to its floor. The worst run must sit at
     least 2× above the floor.
8. **`prewarmRound`:** wait for `prewarmState.state === 'done'` with `waitFor` and a timeout that
   fails. Don't read it once.
9. **Budget gate with `--only cab` / `--only street`:** evaluate the gate for the rows those runs
   produce, and require the rows they're expected to produce.
10. **Tuft "open to the eye":** the `xrFirstHit` hit must be that tuft's own bristle object, not
    any hit within 1.8 radii.

## Nits (do them; they're small)

- Nit 1: no per-frame array or object in `cabLamps.update` (`jewelLooks` call) or
  `cabControls.stickTilt`. Use scratch storage and out-params.
- Nit 3: keep the `new Shape(` tripwire, and add a comment that the outline tests are the real
  guard.
- Nit 4: list the dropped under-dash glow strip as a deviation in the report.
- Nit 5: on pause, the stick and lever return to rest (or say why they hold).
- Nit 6: `controlPoints()` samples every vertex.
- Nits 7–9: leave as they are.

## Exit

- The same gates as G1:
  - tsc clean; npm test passing;
  - web build with unchanged dist names;
  - both quest builds with 0 warnings and no test-only names;
  - smoke dist-test, dev and dist, 3 consecutive passes each, run sequentially;
  - parity, 3 consecutive passes.
- Re-shoot into `…/scratchpad/g1/`: parked Toronto, the dash close-up, the gloves pair, the antenna
  looking up, and Porthole. Keep the existing before pictures.
- Report each item with its evidence and numbers, and the budget table after the fixes.
- Clean up dist folders, temp files and logs larger than a few MB. Leave no servers or browsers
  running.

---

## Added after my QA at ae9d1d7 (must fix, both)

My QA logs are in `…/scratchpad/g1qa/`. Results:
- dist-test passed 3 of 3 (287/287).
- dist passed 3 of 3, and parity passed 3 of 3.
- Dev passed 1 of 3, with two different single failures.

11. **The foam spark failed again, in dev run 3** (`g1qa/run-dev-3.log`). The full line reads:
    `max change at its pixel: 3 m 21, 1 m 154, 0.5 m 21, 0.5 m with no near fade 190 (anywhere: 21, 154, 21, 190); spark size 0.70, 14 sparks live, candidate 1 of 6, looked at from 0.00,0.00,1.00 (1 lines tried)`.
    - The "anywhere" maximum at 3 m is also 21. Nothing in the whole picture changed by more than
      21 when the spark was toggled, so at 3 m the spark wasn't drawn at all. This is not a
      sub-pixel blending effect. 21 is the noise floor, and so is the 21 at 0.5 m with the fade
      on.
    - The 3 m picture is the **first** picture in the sequence. A likely cause is that the solo or
      toggle state, the pose or the spark buffer isn't applied until a frame later than the
      picture. Two other possible causes to rule out:
      - an object that `xrFirstHit` skips (non-depth-writing or transparent) covers the spark;
      - the spark is outside the eye frustum.
    - Find the cause, using a saved image pair on failure if needed. Fix it at the cause, for
      example by rendering a frame and confirming the state before the first picture.
    - Then apply item 7's metric. The check must also require that the "anywhere" change at 3 m is
      well above the noise floor, so a missing spark can never pass.
12. **The focus check failed in dev run 2:** `IWER VR play: back in focus … most in a frame since 4 (30 frames)`.
    In every other run the value is 3.
    - The check uses a fixed cap on steps per frame. A single slow host frame of about 33 ms
      legitimately needs 4 fixed steps, and that isn't a catch-up burst.
    - Measure the real property instead. Log each frame's real dt and steps, and require each
      frame's steps ≤ ceil(dt / step) + 1. Keep the first-frame-back = 0 check and the overall
      rate check. A real burst after refocus must still fail; show this with a quick negative test.
    - Confirm the cause from the logged dt before changing anything. If a frame had 4 steps with a
      short dt, that's a real bug: fix it.
