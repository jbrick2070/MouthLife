# Fable review of merged-design-r4.md

**AGREE WITH CHANGES.** The picks (Cruise 4.5 m/s, eye 1.0 m, Canopy, Quest-side patches first,
skyline depth v1 in Q3b) are all fine. Two rules in §2 break against the cartridge data and must
change before Q3a's acceptance checks are written.

## Must

1. **The height rule (0.5 m/s cap) puts the eye under the enamel.** Terrain is
   `0.25 + h·(1 − d²/r²)²` (`CollisionSystem.ts` `sampleHillsHeight`), so the steepest slope is
   about 1.54·h/r. Station Aurora has a hill of height 2.3, radius 5.5
   (`orbitalBiofilmDomeCartridge.ts` line 114): slope 0.64, so the ground rises 2.9 m/s at Cruise
   and 5.9 m/s at Full. With the eye 1.0 m up and the cab climbing at most 0.5 m/s, the hill passes
   through the pilot's head in under half a second. Aurora starts at (56, 8.5), beside that hill,
   and it is a Q4 city. Change the rule to: low-pass for smoothness, but a hard floor (eye never
   less than about 0.8 m above the terrain under the seat), no fixed rate cap. Add a test over
   every cartridge's hills at Full. Also decide at Q4 whether a 2 m climb at that rate is
   comfortable; if not, slow the cab on steep slopes (computed from the hills, no authoring).

2. **Gentle 2.5 m/s changes the game, not only the comfort.** Germs move at 2.8 units/s
   (`MUTANS_MOVE_SPEED`), so at Gentle you can neither catch nor outrun them. In an acid pool speed
   is multiplied by 0.70 (`ACID_POOL_SLOW_MULT`): 1.75 units/s, just above the 1.5 threshold
   (`PROBE_SWEEP_SPEED_THRESHOLD`) below which scrubbing falls from rate 2.65 to 0.85
   (`WorldSession.ts` line 549). Sliding along a wall at Gentle drops under it. Set Gentle to
   3.5 m/s, and extend the per-city check to all three speeds, including "sweep speed stays above
   1.5 in a pool".

## Should

3. **The reticle cannot read smart aim today.** `findSmartFlossDirection` is private
   (`WorldSession.ts` line 927); only `tryStartCapillaryZip` is exported
   (`CollisionSystem.ts` line 201). Say which: a read-only accessor on `WorldSession` (a small
   shared change, reviewed), or the reticle only for controller-aimed zips in Q3a. Do not copy the
   private logic into `src/quest/`; it would drift.

4. **Name the Quest-side patch mechanism and guard it.** `EnamelBiophysicsMaterial` builds a
   `ShaderMaterial` from a module constant (lines 499–540) and a second one at line 554. The
   Quest presenter should replace marked lines in `material.fragmentShader` on both, and a vitest
   check should fail if any anchor string is missing, so a later web shader edit cannot silently
   drop the street detail.

5. **Cab culling: plan it, do not leave it to "if measured".** `QuestStage.ts` lines 124 and 197
   turn culling off for everything because of the 30–60× rig. At scale 1 that reason is gone, and
   with the skyline boxes and mounds behind the pilot it is free frame time. Make "culling on in
   the cab, off at the table, toggled on the Y switch" part of Q3b, with the table round trip in
   the browser script.

6. **Keep skyline depth v1 from blocking Q4.** It is the one Q3b item with open design questions
   (box depth from flat pieces, the tilted plane `SKYLINE_PLACE.tiltRad`, moving pieces). Give it
   a stated fallback: the existing flat backdrop pushed back and scaled, so Q4 happens on time.

7. **Full is a held grip plus a held trigger plus a stick.** Scrubbing at Full needs left grip,
   left stick and right trigger together, and Disclose on the left trigger with the grip held is
   awkward. Add a "Full toggles on a grip press" option in Q6 for one-handed and small-handed play.

Nothing else needs to change. The cab/boom separation, the map-room round trip and the slice
order are right.
