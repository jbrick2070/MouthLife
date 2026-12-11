# G1 fix round 2

The re-review verdict was APPROVE WITH FIXES. The full re-review is at
`…/scratchpad/vr-r3/g1-rereview-sonnet.md`; read it. Work on `quest` from 761c676 (wait until my QA
on 761c676 has finished; I'll tell you). Same rules, exit gates and commit style as `g1-brief.md`.
Use small commits.

## Must fix: binnacle strut clearance (`scripts/quest/smoke.mjs` `cabBodyChecks` strut block, `strutClearance`; `binnacleStruts`)

1. **Pin the measurement.**
   - Wrap the block in `freezeFrame`.
   - Take the minimum clearance over the probe's hover bob at rest and at both extremes
     (`pinVisualClock` at t = π/13 and 3π/13; the bob is `sin(motionTime*6.5)*0.08`).
   - Read all five hooks within one pinned state.
2. **Log the closest strut and sample.** Then fix the geometry for a robust margin:
   - anchor at the card frame's top outer corner, not `height/2 - 0.02`;
   - raise `STRUT_PILLAR_Y` (about +0.10 to +0.12 is the suggestion; choose by measurement);
   - keep the cards where they are.
3. **Target, measured worst case over the bob in both eyes:**
   - at least 40 px at lean-left;
   - at least 60 px at the seat and at lean-right;
   - overlap still fails at 0 px.
4. **No vacuous pass.** Require a minimum count of seen samples per strut per eye.
5. **Negative test as a vitest.** `binnacleStruts` is pure: with a fixed fan polygon, show the old
   strut geometry fails and the new one passes.
6. **Fan coverage.** Use the widest fan the player can have: the Bass upgrade (130°/95°) plus
   overdrive 1.25, taken from the real constants, not hard-coded 1.16. If that can't be cleared
   without moving the cards, report it with numbers. Don't settle for the base fan quietly.
7. Re-shoot the dash close-up, parked Toronto and the gloves pair after the geometry change.

## Should fix (all adopted)

1. **Foam contrast gate.**
   - Judge contrast on the central 3×3 around the spark's pixel, as the minimum per-pixel
     contrast there, plus a uniformity requirement on the 9×9.
   - Then pick the highest-contrast clear line among the candidates tried, not the first one at or
     above 120.
2. **Foam energy floor.** Gate on the predicted signal: require `slot.scale ≥ 0.09` at 3 m, or skip
   to another spark. Keep 150 if the calibration still gives at least 2× margin at the gate's
   minimum contrast and scale. Otherwise derive the floor from the worst predicted case and show the
   arithmetic. The control is exactly 0, so there's no noise to clear. Drop the "≥3× control"
   wording or keep it as a sanity line, and don't count it as a gate.
3. **Focus check.**
   - Add the cumulative invariant over the frames back: `sum(steps) ≤ floor(sum(dt)/step) + 1`.
   - Tighten each frame to `ceil(dt/step)` if the loop's carry allows. Prove it from `loop.ts` and
     state the proof in a comment.
   - Extend the unit test with a burst spread over 2–3 frames (+1 each) that must fail.
4. **Mound identity test.** Change the last drawn cell (not `drawn[0]`), and include the failing
   demonstration on the allocating form in the commit message or the test comment.
5. **Star size.** Comment that 26 px against the 24 px gate is analytic and tied to the canvas
   size. If the margin is under 10%, enlarge the star by up to 10%, inside the 4° halo cap.

## Exit

- The same gates:
  - tsc clean; npm test passing;
  - web build with unchanged dist names;
  - both quest builds with 0 warnings and no test-only names;
  - smoke dist-test, dev and dist, 3 consecutive passes each, run sequentially;
  - parity, 3 consecutive passes.
- Report:
  - the strut clearance table: pose × eye × bob phase, before and after;
  - the closest strut and sample;
  - whether the widest fan clears;
  - the foam metric spread and floor arithmetic;
  - the focus check proof.
- Clean up dist folders, temp files and big logs. Leave no servers or browsers running.
