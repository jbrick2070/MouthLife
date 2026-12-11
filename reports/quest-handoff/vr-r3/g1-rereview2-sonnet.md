# G1 fix round 2 re-review (Sonnet): `git diff 761c676..cdf8c81` on `quest`

Read-only. I read the brief, my first re-review, the full diff (src, smoke, frameBurst, tests), `src/quest/loop.ts`, the renderer's fan lines, and the coder's evidence (struts-before/after, SPARKCAL lines, qa/summary.log). I ran nothing.

## Verdict: APPROVE WITH FIXES (no must-fix)

Gates in `qa/summary.log`: tsc 0; vitest 4633 passed; web build with only the stamped index renamed; both quest builds 0 warnings and 0 test-only names; dist-test 3/3 (290), dev 3/3 (284), dist 3/3 (39), parity 3/3.

## Must fix

None.

## Should fix

1. **`SPARK_ANYWHERE_MIN = 60` was not re-derived with the same worst-case arithmetic as the energy floor** (`scripts/quest/smoke.mjs:3304`).
   - The calibration runs give anywhere / mean contrast of about 0.67 to 0.75 (e.g. 374/518, 419/623, 410/549) at scale 0.117 to 0.128.
   - The gate lets through contrast 120 at scale 0.09. The peak pixel scales with the dot's size, linearly at best, so about 0.67 x 120 x (0.09/0.12) = 60. If it is sub-pixel area (scale squared), it is about 45.
   - So at the gate's own corner the "anywhere" floor has about 1x margin or less, while the energy floor was given 2.1x. Real runs sit at 374+ (contrast 518+), so this only bites on a weak but legal backdrop.
   - Fix: derive it the same way (k_anywhere x 120 x 0.09^p, halved), or just lower it to about 30. The control is exactly 0, so nothing needs clearing. Alternatively raise `SPARK_BACKDROP_CONTRAST`, since every real run was at least 518.
2. **The foam model's scale exponent is extrapolated from a narrow range.** All 7 SPARKCAL runs have scale 0.117 to 0.128 (+/-4%) and contrast 518 to 623, and the gate lets through 0.09 and 120. The k = 164.5 constant is only tight inside that window. The linear-in-contrast part is safe (`pxChange`/`sumChange` have no threshold). The scale-squared part is unverified. The earlier 8-run calibration (scale 0.108 to 0.362) could be used to check it. Say so in the comment, or add that cross-check.
3. **The 40 px strut gate sits 3 px under the measured worst (43 px, lean right, bobbed up, left eye).** It is deterministic (analytic projection under pinned clock and pose, identical in 6 runs), and conservative (hull of the seen fan points is at least the real sector). It is not flaky, but any later change to the fan, the cards or the FOV trips it. That is acceptable, but the gate was set after the measurement, so say so in the comment ("gate = floor of observed minimum 43, rounded down").
4. **Carry the widest-fan overlap into the G1 report and the headset-day checklist** (see Verified OK 2). It is printed as a `NOTE` only, which nobody reads on a pass.

## Nits

1. `main.ts` / `cabParts.ts`: `SWEEP_FAN_REACH` is imported by main.ts only for the hook. The 0 count in the quest builds shows it is tree-shaken. Fine, but it is also not in the `testOnly` regex, so a future shipping use would not be flagged. That is correct, since it is not test-only.
2. `tests/questCabParts.test.ts` strut frames: the vitest covers the left eye in the two lean poses and the right eye at the seat only. It is the worst frame per pose, so it is adequate; say "worst frame per pose" in the test title.
3. The "spread" frameBurst test with three 33.3 ms frames is caught by the per-frame check too (owed 2, took 3). Only the 27 ms test is a pure run-only catch. Fine; the second test is the real demonstration.
4. The slot-scale gate (`slot.scale < SPARK_MIN_SCALE`) reads the slot before the head moves and the shots are taken, so a shrinking spark could age under the gate between the read and the shot. The scale logged in `at3.scale` is read at the shot, so the log shows it. Minor.
5. The vitest relaxes "struts stay beyond 16 degrees off the nose" to "inside the column, no lower than the goal frame's top edge". That is justified (the goal strut now starts 0.15 m in from the corner at the top edge), but it is a real relaxation of the sight-line guarantee. Mention it in the report.

## Verified OK

1. **Strut block and the 60 px target.**
   - Pinned: the block runs under `freezeFrame`; bob phases are `bobBase + {0, pi/13, 3pi/13}` with bobBase on a multiple of 2pi/6.5, so sin(6.5 t) = 0, +1, -1. The log shows fan y 1.182 / 1.262 / 1.102 = rest +/- 0.08, as designed. All five hooks are read inside one pinned state.
   - The closest strut and sample are logged per row, and min seen samples are required (`minSeen`: 8/8 at the seat, 0/8 and 8/0 at the leans) with a `fieldSeen < 3` fail. No vacuous pass.
   - **The coder's argument holds.**
     - At the seat the goal card's top edge is at pixel y = 301, and the fan's far edge runs behind the cards at y of about 357 to 365, so the gap at the strut's root is about 56 to 64 px (59 observed). The closest sample in nearly every row is sample 0 or 1, at the root.
     - Any strut or post attached to a card has to cross that card's top silhouette, because everything behind the card is hidden until it clears the top edge, and `underCard` samples are not counted. So the gap at the crossing is the vertical card-top-to-fan distance, which moves with the bob (51 at the seat bobbed up, 43 to 44 at the leans). Raising `STRUT_PILLAR_Y` cannot change it, and moving the root higher needs a riser the check does not model.
     - A fixed 60 px at every bob phase would need the cards moved, or a free-standing visor. I find no cheap geometry that does it. The 60 px target is correctly dropped.
   - The Q3a constants are untouched.
2. **Widest fan.** Bass arc (130/95 = 1.368) x overdrive 1.25 x scrub peak 1.16 gives width 1.98x the base, and length 1.25. The vitest reads `EntityBatchRenderer.ts` for `overdriveActive ? 1.25`, the Bass ratio, the 1.08 + 0.08 wobble, and the `bristleArcMesh.scale.set(overdriveScale / zipStretch, 1, overdriveScale * arcScale * ...)` form. Those are the real constants. The length scale ignores zipStretch (1.0 when not zipping, and the fan is hidden while zipping), correct.
   - 12 of 18 rows are over the fan, at 0 px, with the strut ends beside both cards (e.g. 704,341, past the gauges card's right edge at 665). Round 1 was also 0 px, so there is no regression. The same argument as above applies: the wide fan reaches past both cards' outer corners. It is acceptable as a documented deviation: it needs Bass and overdrive together (transient), the fan is translucent (0.62 while scrubbing, 0.22 idle), and the rod is 1.4 cm. It is not a must-fix, but it goes in the headset-day list (Should fix 4).
3. **The strut vitest can fail.** It replays the three worst recorded frames (cards and fan polygons are independent of the struts). New struts must give at least 40 px with at least 8 seen samples on the near strut. The round-1 geometry (its exact formulas: `height/2 - 0.02`, pillar y -0.02) must give under 10 px at lean-left (smoke before: 8 px left eye, 7 px right, bobbed up), so the test fails on the old geometry. A rod laid across the fan reads 0. A regression in `STRUT_ROOT_IN` or `STRUT_PILLAR_Y` shows up as a lower gap. The recorded values match the smoke (59/49 seat, 43 lean right, 44 lean left).
4. **Focus check proof.** I checked it against `loop.ts:37-53`.
   - `a` at the start of a frame is below one step (the while exits on that, or the 8-step cap zeroes it; `restart`/`resume` zero it; `pause` returns early and keeps it). `dt' = min(dt, 100 ms) <= dt` (0 on the first frame after a restart).
   - So steps x step <= a + dt' < step + dt, which gives steps <= ceil(dt/step). For a run, nothing but `dt'` adds to the accumulator, so sum(steps) x step < step + sum(dt), which gives sum(steps) <= ceil(sum(dt)/step). The run's bound runs from `timeMs[i-1]`, which is what the loop's `lastMs` holds.
   - `owedSteps` = floor(dt/step + 1 - 1e-6) equals ceil for non-integers and dt/step for integers; the 1e-6 step (16 ns) only absorbs float rounding. The proof's weakest assumption is that the log's `timeMs` is the timestamp passed to `loop.frame`, as I confirmed earlier.
   - Tests include a random replay of the real loop (20 runs with clamp and cap, including 5% frames of 90 to 290 ms) that must be clean, and bursts that must fail: 3 x +1 over 33 ms frames, and +1 over three 27 ms frames, which passes every per-frame and per-pair bound but fails the run.
   - The `burstRun` loop is O(n^2) over the frames back. That is fine for a few thousand frames.
5. **Foam arithmetic.** 164.5 x 120 x 0.09^2 = 164.5 x 0.972 = 159.9, and 159.9 / 75 = 2.13, so "2.1x" is right. The scale gate (0.09) and the per-pixel 3 x 3 minimum (at least 120) plus 90% evenness on the 9 x 9 are as stated. The best-contrast line is chosen among the clear lines of a candidate. A missing spark gives exactly 0 in the box and anywhere (the control is also 0 in all runs), so 75 cannot pass a missing spark. The control is printed as a sanity line, and the "3x control" gate wording is gone. See Should fix 1 and 2 for the corner case.
6. **Mounds test.** It changes the last drawn cell's density (0.8 to 0.35), asserts `last.cell === lastCell`, asserts the new radius differs from the 0.8 radius, then asserts the scratch objects are the same objects and hold the last mound's values. An allocating form leaves the scratch at its construction zeros, so it fails. The comment records the demonstration ("expected +0 to be 0.1419999992847"); I could not re-run it.
7. **Star.** 0.037/0.034 = +8.8%; inner 0.0174/0.037 = 0.470 (same ratio as 0.016/0.034). 26 px x 1.088 = 28.3 px, a 17% margin over the 24 px gate (the smoke comment ties it to the 960 px canvas). The halo stays 3.9 degrees, at most 4 degrees (the halo radius is a separate constant); the star is about 5.5 degrees across. The shape is still the `fivePointStar` outline.
8. **Rules.** Only `src/quest/**`, `scripts/quest/**` and `tests/quest*.test.ts` changed (8 files); no shared web code. The `bristleFieldPoints(fan)` change is inside `if (TEST_HOOKS)`; no new hook name was added (so the `testOnly` regex needs nothing), and the build log shows 0 hits, including `SWEEP_FAN_REACH`. No new per-frame allocations in shipping code (module constants and build-time geometry only). The only star shape is the five-point one.
