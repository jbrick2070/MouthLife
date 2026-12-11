# Coding task: slice Q3a, the cockpit core

You are the coder for slice Q3a of MouthLife for Meta Quest. Work only in the git worktree
`/private/tmp/mouthlife-quest` (branch `quest`). Q0–Q2 are done, reviewed and QA'd:
- a separate Quest build with IWER in dev and test only;
- the made world;
- the city at identity under a scaled table rig (`rig.ts`, `fitTable`, `applyRigPose`);
- `QuestStage` with entities and effects;
- a fixed-step loop and `playClock`;
- input (`QuestInput`, `mapping.ts`, `aim.ts`, keyboard);
- the world panel, the Quest save and the completion handler (`run.ts`);
- `scripts/quest/smoke.mjs` with dev / `--dist` / `--dist-test` modes and a hook gated by `TEST_HOOKS`.

**The owner changed the design.** Riding inside HYDRA-1's cockpit is now the main way to play, and
the table becomes the map room. Read `docs/quest-cockpit.md` first; it is the agreed design (Fable
and Astra both signed off), and it overrides `docs/quest-plan.md` §2 wherever they differ. Then read
`docs/quest-plan.md` §3 and §4 and `AGENTS.md`. Only change code in `src/quest/`, `scripts/quest/`,
`quest.html` and new or changed `tests/quest*.test.ts` files. If a shared file must change, stop and
say why.

## Build (cockpit-design §6, row Q3a)

1. **Cab rig** (pure maths in `rig.ts`, unit-tested):
   - One constant, `CAB_METRES_PER_UNIT` (default 1.0; 0.8 and 1.25 must also work); the rig scale is
     1 / that constant.
   - The cab pose follows the *interpolated* probe position in x/z.
   - y is low-passed, with a hard floor: the eye is never less than 0.8 m (converted through the
     scale) above the terrain under the seat. Use the sim's own terrain sampler, never a copy.
   - The cab yaw belongs to the player. There is never roll or pitch.
   - Eye height is 1.0 m above the enamel. Recenter calibrates the current physical eye to the seat.
   - Snap turns pivot about the calibrated seat, once per flick.
2. **Cab-relative drive** (`mapping.ts` / `QuestInput.ts`):
   - The left stick drives through `mapStick` with the cab forward. Sideways movement is at 60%.
   - Speeds: Cruise 4.5, Full 9.2 while the left grip is held, and Gentle 3.5 as an option. All are in
     m/s at the chosen scale, delivered to the sim as stick magnitude (the sim's top speed is 9.2
     units/s).
   - A 0.2 s ramp up, stop within 0.1 s, no coasting.
   - The right stick snap-turns 30°, with 45° as an option. Snaps need a flick and a return to
     neutral.
   - Keep the table's head-to-board latch for table mode.
3. **The boom vs the cab:** the sim's `probeFacingRad` turns the brush boom, and the cab never turns
   by itself. No sim change.
4. **Glass and comfort:**
   - A plain, opaque cab shell (low dash, two slim pillars, roof ring, nose with the boom), drawn first.
     The pilot never sees the exterior hull.
   - Canopy is the default, with a medium vignette while moving (tighter at Full). Porthole (a fixed
     45° glass, with the world outside it still) is an option.
   - Leaning more than 0.4 m out of the seat fades the view.
   - Near clip is 5 cm in the cab.
5. **Zip and knock-back blink:**
   - When a zip or a knock-back of more than 1.5 m resolves, blink: close, move, reopen at the
     resolved position.
   - The cab heading and head tracking are kept.
   - Pressing Y mid-zip arrives once, in the chosen view.
6. **Dash:**
   - The existing `WorldPanel` content goes on a dash panel 0.75 m from the eye, 20° below the horizon.
     The table keeps its yawing panel.
   - Text-free gauges: Surge, floss ready, and the city meter where one exists.
   - Latin cap height at least 14 mm, CJK at least 18 mm; mipmaps and anisotropy on; long strings wrap.
7. **`cockpitLook`** beside `tableLook`: the headlamp as your headlights, and depth cue starting
   about 25 m out.
8. **Map room (Y):**
   - A 150 ms fade, then the table pose on the **same live run**.
   - Every control (stick, triggers, grip, snap) must return to neutral before it acts in the new
     view, in both directions.
   - Y again returns to the cab at HYDRA-1's position with the saved heading.
   - The sim keeps running; pause stays separate.
9. **Start:** a city starts parked in the cab at the cartridge start.
10. **Floss reticle:**
    - For controller-aimed zips only, built on the exported `tryStartCapillaryZip`, from the first
      visible street hit within 6 m (not the table's infinite plane).
    - With no deliberate aim, A uses smart aim (`aimWorldPos = null`), with no reticle yet.
    - Pressing A must do what the marker showed.
11. **Preview:** the desktop preview gets a cockpit camera and keys for snap turn, Full speed and map
    (say which keys).
12. **Hook:** extend the dev/test hook with the cab pose, mode (cab or table), glass mode, speed tier,
    blink state and neutral-wait state.

## Tests (vitest)

- **Rig:**
  - the cab pose at all three scales;
  - no roll or pitch, ever;
  - snap pivots about an off-origin seat and keeps a lean;
  - the interpolated probe position gives no sim-rate steps;
  - the eye floor over **every cartridge's hills at Full** (Station Aurora's 2.3-high, 5.5-radius hill
    at its start is the hard case).
- **Input:**
  - cab-relative steering while the head looks sideways;
  - speed tiers and the ramp;
  - the 60% strafe;
  - a snap needs a flick, and a held stick snaps once;
  - the neutral-wait across the map switch, in both directions.
- **Speeds against the game:** at Gentle, Cruise and Full, sweep speed stays above the sim's 1.5
  threshold on open enamel, in an acid pool (×0.70) and sliding along a wall. Use the real constants.
  If a speed fails, report it; don't change the speed.
- **Blink:**
  - a zip resolves to one arrival;
  - Y mid-zip arrives once;
  - the heading is kept.
- **Run:** the table round trip keeps the same session, clock, save and awards (no double completion).

## Browser script

Extend `smoke.mjs`, keeping every earlier check. Dev and `--dist-test` run with IWER.

- **Parked in the Toronto cab:**
  - frames render in stereo;
  - the cab shell and dash are in view;
  - project known board points through the eye and check the brush tips and the patch ahead are
    visible.
- **Drive from inside:**
  - drive Toronto to its first seal from the cab with emulated gamepad input;
  - the goal and zone segment change on the **dash** panel (pixel checks as strong as Q2's);
  - the district lights change.
- **Steering independence:** look sideways and push forward; HYDRA-1 moves along the cab heading, not
  the gaze. Then snap and push again.
- **Zip:** an aimed zip shows the reticle, then zips, blinks and arrives once. Also press Y mid-zip.
- **Map room:** Y to the table and back, with a held stick ignored until neutral in both
  directions, on the same run (sim time continuous, same session id).
- **Eye floor:** drive across Aurora's start hill at Full; the eye never goes below the terrain.
- **`--dist`:** a visible cockpit check with no hook. The view from the seat differs clearly from the
  table view, and a keyboard drive changes the view.
- No console, page or WebGL errors. No off-device requests.
- Screenshots to `/private/tmp/claude-501/-Users-jab-MouthLife/11062a83-a16b-46ec-b95b-96a83a3e219d/scratchpad/q3a/`:
  parked, driving, dash close-up, Porthole, the table after Y, and a no-art city from the cab.

## Exit

- `npx tsc --noEmit` clean; `npm test` all pass (Q2 ended at 4,436 passed, 1 skipped) plus yours.
- `npm run build`: `dist/` names unchanged. `build:quest` and `build:quest:test`: no warnings, and
  dist-quest has none of the test-only names.
- Smoke dev, `--dist` and `--dist-test`: **3 consecutive passes each**. Make start poses
  deterministic, so no check depends on how far a drive overshot.

## Rules

All-ages wording; no four-point sparkle shapes (five-point stars); nothing leaves the device; small
readable code with brief comments where intent is not obvious. Commit on `quest` in small logical
commits, each ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Don't push or
merge. Headless browsers only, no simulators.

Report:
- files changed;
- commands with trimmed output;
- screenshot paths;
- honestly, how the cockpit reads from the seat (scale, what you can see, whether the ground is a
  blur; street detail is Q3b);
- anything you could not do;
- every deviation from this brief.

## Changes from Astra's pre-code review (these override the brief above where they differ)

Decisions on the open points:
- **Speed tiers are physical m/s, capped at the sim's top speed.** The cap is 9.2 units/s, which is 7.36 m/s at 0.8 m/unit, so there Full saturates at 7.36. Publish the expected displacement per tier at all three scales. If Gentle with sideways movement in acid falls below the 1.5 sweep threshold (3.5 × 0.6 × 0.7 = 1.47 at scale 1), record it as a finding for the owner. Do not change the speeds.
- **Startup by mode.** Normal starts parked in the cab. Reduce Motion starts at the table. Keep every existing Reduce-Motion/table smoke round as it is, and add normal-motion cockpit rounds. Keep the hook's existing XR `mode` field, and add a separate `view: "cab" | "table"` field. Passthrough stays table-only until Q6.
- **Boundary.** Q3a does the initial seat calibration on entry. The runtime recenter button is Q3c; comfort judgement is Q4; the dash map and the zip tunnel are Q6. Keep committing on `quest`; review and QA happen before the next slice starts.

### Must fix

1. **Resolve Full speed at 0.8 m/unit.** The sim clamps stick magnitude to one. Its 9.2 units/s ceiling therefore gives **7.36 m/s** at that scale. The brief also asks for 9.2 m/s at every scale. Specify saturation or make the tiers cartridge speeds, and publish expected displacement at all three scales. Exercise actual `probeSpeed` after ramp-up, including a defined wall-slide angle and lateral Gentle in acid. At scale 1, `3.5 × 0.60 × 0.70 = 1.47`, already below the 1.5 sweep threshold. Record that failure as requested. [Brief:33](</private/tmp/claude-501/-Users-jab-MouthLife/11062a83-a16b-46ec-b95b-96a83a3e219d/scratchpad/vr-r3/q3a-brief.md:33>) · [WorldSession.ts:454](/private/tmp/mouthlife-quest/src/engine/sim/WorldSession.ts:454) · [WorldSession.ts:482](/private/tmp/mouthlife-quest/src/engine/sim/WorldSession.ts:482)

2. **Specify startup by mode.** Reduce Motion opens at the table. Existing IWER smoke rounds explicitly enable Reduce Motion, and earlier checks assume a seated, downward table view. Keep those rounds; add normal-motion cockpit rounds. Specify table-only passthrough until Q6, and preserve the hook’s existing XR `mode` field by adding a separate cab/table field. [Design:63](</Users/jab/MouthLife/reports/vr-design/merged-design-r4.md:63>) · [Design:142](</Users/jab/MouthLife/reports/vr-design/merged-design-r4.md:142>) · [smoke.mjs:131](/private/tmp/mouthlife-quest/scripts/quest/smoke.mjs:131) · [smoke.mjs:1754](/private/tmp/mouthlife-quest/scripts/quest/smoke.mjs:1754) · [main.ts:45](/private/tmp/mouthlife-quest/src/quest/main.ts:45)

3. **Make the blink observable.** `floss:sliced` fires when the zip is created. Arrival occurs on a later step when `probeZip` clears. Require a rendered closed frame before cab translation, continued head tracking, and reopening at the recorded destination with the saved yaw. Inject Y while `probeZip` is live and assert one arrival in the selected view. Knock-back is a decaying 8.5 units/s impulse over 0.25 s, mixed with drive and collision slide. Define what displacement counts, exercise both sides of 1.5 m with a fixture, and verify an ordinary bump or Full drive cannot spuriously blink. [WorldSession.ts:437](/private/tmp/mouthlife-quest/src/engine/sim/WorldSession.ts:437) · [WorldSession.ts:917](/private/tmp/mouthlife-quest/src/engine/sim/WorldSession.ts:917) · [WorldSession.ts:465](/private/tmp/mouthlife-quest/src/engine/sim/WorldSession.ts:465) · [gameConfig.ts:105](/private/tmp/mouthlife-quest/src/config/gameConfig.ts:105) · [WorldSession.ts:1205](/private/tmp/mouthlife-quest/src/engine/sim/WorldSession.ts:1205)

4. **Bind the reticle to a specific destination.** Define deliberate aim and suppress the marker on cooldown, obstruction, out-of-range hits and direct-candidate misses. Compare the last displayed destination with the actual zip endpoint. A test that sees *some* zip can pass through the sim’s travel-heading or nearest-mouth fallback. Include a crown or wall blocking an otherwise valid hit and a no-aim A press. [aim.ts:72](/private/tmp/mouthlife-quest/src/quest/input/aim.ts:72) · [WorldSession.ts:624](/private/tmp/mouthlife-quest/src/engine/sim/WorldSession.ts:624) · [WorldSession.ts:718](/private/tmp/mouthlife-quest/src/engine/sim/WorldSession.ts:718) · [WorldSession.ts:917](/private/tmp/mouthlife-quest/src/engine/sim/WorldSession.ts:917)

5. **Test the rendered seat and real hill route.** Aurora spawns at `(56, 8.5)` facing west. The specified hill is at `(58, 16)`, outside its radius at spawn. Drive a verified uphill crossing and assert **≥0.8 physical metres** of clearance at each rendered seat position, including frames between sim steps. For Toronto, test both eyes for occlusion of the bristles, dirty patch and first colony. Projection alone passes behind an opaque dash. [Aurora spawn:33](/private/tmp/mouthlife-quest/src/worlds/orbitalBiofilmDomeCartridge.ts:33) · [Aurora hill:114](/private/tmp/mouthlife-quest/src/worlds/orbitalBiofilmDomeCartridge.ts:114) · [main.ts:616](/private/tmp/mouthlife-quest/src/quest/main.ts:616) · [existing left-eye occlusion hook:80](/private/tmp/mouthlife-quest/src/quest/main.ts:80) · [Design:104](</Users/jab/MouthLife/reports/vr-design/merged-design-r4.md:104>)

6. **Exercise the whole map transition.** Hold scrub, grip, snap and an action press across Y in both directions. Check actual commands through release and fresh input. `releaseAll()` clears state, but the next sample immediately rereads held levels. Switch after a snap and verify table orientation is restored. Use session object identity, advance the rescue timer through the fade, then complete once and inspect the persisted award. An unchanged save before completion proves little. [QuestInput.ts:117](/private/tmp/mouthlife-quest/src/quest/input/QuestInput.ts:117) · [rig.ts:117](/private/tmp/mouthlife-quest/src/quest/rig.ts:117) · [run.ts:128](/private/tmp/mouthlife-quest/src/quest/run.ts:128)

### Should fix

- **Give comfort and dash checks measurable outcomes.** At fixed head pose, compare stationary, Cruise and Full vignette coverage, the unchanged exterior of the 45° Porthole while driving, and lean fade just below and above 0.4 m. Measure rendered Latin and CJK glyph height on a wrapped goal. The existing fitter can return minimum-size lines that still overflow. [Design:25](</Users/jab/MouthLife/reports/vr-design/merged-design-r4.md:25>) · [Design:57](</Users/jab/MouthLife/reports/vr-design/merged-design-r4.md:57>) · [panelModel.ts:78](/private/tmp/mouthlife-quest/src/quest/panel/panelModel.ts:78)

- **Keep the slice and review boundary explicit.** Q3a needs initial seat calibration. Runtime recenter belongs to Q3c, headset comfort judgment to Q4, and the dash map and zip tunnel to Q6. The brief also directs the coder to commit on `quest`, while the agreed protocol puts exact-diff review and independent QA before merge. Use an isolated coding branch based on the landed Q2 fixes. [Brief:139](</private/tmp/claude-501/-Users-jab-MouthLife/11062a83-a16b-46ec-b95b-96a83a3e219d/scratchpad/vr-r3/q3a-brief.md:139>) · [Design:139](</Users/jab/MouthLife/reports/vr-design/merged-design-r4.md:139>) · [Design:148](</Users/jab/MouthLife/reports/vr-design/merged-design-r4.md:148>)