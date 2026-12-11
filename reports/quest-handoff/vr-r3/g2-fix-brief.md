# G2 fix round

The review verdict was APPROVE WITH FIXES. The full review is at
`…/scratchpad/vr-r3/g2-review-sonnet.md`; read it, and read items 1 and 5 of
`…/scratchpad/vr-r3/neon-graphics-1.md` (the art reviewer's notes). Work on `quest` from 52fc96f
(wait until my QA on 52fc96f has finished; I'll tell you). Same rules, exit gates and commit style
as `g2-brief.md`. Use small commits.

Scratchpad S = /private/tmp/claude-501/-Users-jab-MouthLife/11062a83-a16b-46ec-b95b-96a83a3e219d/scratchpad.

## Must fix

1. **`CabLamps.beaconState()` ships in the store bundle** (`src/quest/cockpit/cabLamps.ts`, used only
   by the `skyLifeState` hook in `src/quest/main.ts`).
   - Delete the method. Expose what the hook needs (for example `beacons` and `beaconCount`) and
     compute the world centres inside the hook getter, inside `if (TEST_HOOKS) { … }`.
   - Change `const testLayers = TEST_HOOKS ? … : null` (main.ts about line 674) to the
     `if (TEST_HOOKS) { … }` statement form.
   - Sweep the whole G2 diff for any other test-only name that a store build keeps (class methods,
     object properties, string keys): `grep` each candidate in `dist-quest/assets/quest-*.js` after
     `build:quest`. Add every test-only name to the `testOnly` regex, including `beaconState`, so it
     can't come back.
2. **The dark horizon band (Neon item 1).** My seat QA confirms it: in `S/g2/g2-toronto-north.png` and
   `g2-sky-up.png` a dark navy band still sits between the teal sky and the orange horizon glow.
   - Find its cause by measurement: the opaque `sky:d` quads (skyZ −18 and the near-black top at
     dial 0.12), and the opaque dark edge strip.
   - Fix it. The review suggests:
     - `HAZE_ROW_ALPHA.foot` from `[1,1,0]` to about `[0.6,0.6,0]`;
     - the edge strip's top row takes the dome's colour, or the district dials are floored at about
       0.5;
     - `edgeAbove` up to about 6°.

     Choose by measurement, keeping the haze area under 8% of an eye and the worst column at or
     under 6°.
   - **Add a luminance-trough gate.** In a vertical profile from the skyline's roofs up to 30°
     above the horizon, at the existing sky poses, the darkest band must not sit more than a set
     amount below both its neighbours. It must fail on 52fc96f (show the number) and pass after the
     fix. Check Toronto, Tokyo and the no-art city.
3. **Beams and beacons (Neon item 5).** The beams are still 1 px wires (one triangle with a zero
   base and `across²` falloff), and the beacons have no hot core.
   - Make each beam a tapered soft quad. The review suggests a base of about 0.35, a tip of
     1.2–3.4, and `pow(across, 1.35)` falloff. Keep the plan's limits: under 2° wide where it meets
     the sky, depth-tested, no new draw call if the existing beam draw can carry it, and the budget
     gate still holds.
   - Give the beacons a hot core with a per-instance attribute (for example `aCore`), so the G1 lamp
     halos look exactly as they do now (prove it with a before/after diff of a lamp halo). Raise
     `BEACON.radius` to about 0.55, or choose by measurement.
   - **Gates that fail on 52fc96f:**
     - a beam cross-section width of 8–24 px at a pinned pose, replacing the max-in-box check that
       passes a wire;
     - a beacon centre pixel of at least about (240, 200, 180) when lit.
   - Revert the beam alpha bump (0.32 to 0.45) if the wider beam reads without it, and state which.
   - Re-check the fill ledger: beams and beacon halos in both ledger views.

## Should fix (all adopted)

1. **No per-frame allocation.** `hazeStrips` re-runs `footColumns` (sort, flatMap, merge) every frame,
   but the foot columns depend only on the faces: cache them on city change and write heights
   straight into the buffers. `searchlights.update` also allocates each frame; use scratch storage.
   Add a test that fails if an update allocates (the identity pattern from the G1 mound test).
2. **Beacon motion threshold of 12 px.** Print the same footprint with the beacons hidden. It must be
   0, so the 12 px gate is shown to fail on a broken variant.
3. **Single gingiva material.** The gum patch covers only `gingivaMaterials[0]`. Assert that there is
   exactly one, so a second material can't silently skip the patch.

## Exit

- The same gates as G2:
  - tsc clean; npm test passing;
  - web build with unchanged dist names apart from the stamped index;
  - both quest builds with 0 warnings and no test-only names (including `beaconState`);
  - smoke dist-test, dev and dist, 3 consecutive passes each, run sequentially;
  - parity, 3 consecutive passes.
- Re-shoot into `S/g2/` from the same poses: `g2-sky-up`, `g2-toronto-north`, `g2-tokyo-landmark`,
  `g2-no-art-city`, and the beam and beacon pictures in `extra/`. Keep the 52fc96f versions in a
  new `S/g2/r1/` folder for comparison.
- Report each item with numbers against thresholds (including the trough gate's value before and
  after, and the beam width and beacon core readings before and after), the budget table, the fill
  ledger, and any deviations.
- Clean up dist folders, temp files and big logs. Leave no servers or browsers running.

## My QA at 52fc96f (for reference)

All gates green: tsc, vitest 4681 passed / 3 skipped, web names unchanged apart from the stamped index,
0 warnings, the 84-name leak scan clean, dist-test 342 ×3, dev 336 ×3, dist 39 ×3, parity 7/7 ×3.
But `grep beaconState dist-quest/assets/quest-*.js` hits 1, confirming must-fix 1 (the leak scan
missed it because the name isn't in the regex). My QA is done; you can start now.
