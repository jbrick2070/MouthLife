# Coding task: graphics sprint G2, "A sky and a horizon worth looking at"

You are the coder for graphics sprint G2 of MouthLife for Meta Quest, a WebXR app on three.js r174.
Work only in `/private/tmp/mouthlife-quest` (branch `quest`). Start from the head you find there;
it holds G1 (the cab) after review and QA.

**Why:** the owner is away today and asked for iterative graphics sprints: cooler, smoother, more
texture, more models. There is no headset testing, so every check is desk-side.

**Read first:**
- `/private/tmp/claude-501/-Users-jab-MouthLife/11062a83-a16b-46ec-b95b-96a83a3e219d/scratchpad/vr-r3/graphics-sprints-fable.md`:
  - §0 (the rules for every item);
  - **§G2** (G2.1–G2.4, your spec);
  - §4 (the budget ledger);
  - §6 (the order of work: G2.4 → G2.1 → G2.2 → G2.3);
- `…/vr-r3/g1-brief.md`, including its appended Astra changes. The conventions G1 settled carry over:
  - prewarm and the program proof;
  - the hard budget gate;
  - per-part identity;
  - check calibration against a deliberately broken variant;
  - `{ group, dispose }` builders;
- `docs/quest-cockpit.md` and `AGENTS.md`;
- the G1 seat screenshots in `…/scratchpad/g1/`.

## Build

| Item | What |
|---|---|
| G2.4 | Gum walls: texture, and calm at distance. This is the Quest-side anchor patch that removes the far-kerb sparkle shimmer, measured by a head-shift diff. |
| G2.1 | Sky v2: a gradient, a moon built from the shared `fivePointStar()` helper, a glow band, and soft twinkle (frozen under Reduce Motion). Stars are sized in degrees, not pixels. |
| G2.2 | Horizon haze and skyline grounding. One blended band, no taller than 6°. |
| G2.3 | Skyline life: beacons and searchlights. **Drop the far flyer** (the plan's own first cut, to stay in the call budget). |

## Rules

- Same as G1. Change only `src/quest/`, `scripts/quest/`, `quest.html` and `tests/quest*.test.ts`.
- No shared web code changes. Shared shaders change only through anchor patches on Quest material
  instances, with the vitest anchor guard. `webParity.mjs` must keep passing.
- No post-processing pass.
- Five-point stars only. All-ages wording. Nothing leaves the device.
- Every new visible layer gets a `QuestTestLayer` name, and its on/off diff must be greater than zero.
- Keep the hard budget gate (≤120 stereo calls, ≤250k stereo triangles) in every pose.
- No new first-use program links after prewarm.
- Use deterministic poses and pinned visual clocks.
- `if (TEST_HOOKS)` statements only, and add new test-only names to the testOnly list.
- One commit per item, each with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Don't push
  or merge.
- The owner's Mac is short on disk space. Clean up the temporary worktrees, builds and large logs you
  create. Leave no servers or browsers running.

## Exit

- `npx tsc --noEmit` clean, and `npm test` passing.
- `npm run build` passes, with `dist/` names unchanged apart from the stamped index.
- Both quest builds have 0 warnings, and `dist-quest` contains no test-only names.
- Smoke dev, `--dist` and `--dist-test`: 3 consecutive passes each, run sequentially.
- `webParity.mjs`: 3 consecutive passes.
- Screenshots to `…/scratchpad/g2/`, each with a before picture from the same pose:
  - looking up at the sky;
  - facing north in Toronto with the horizon;
  - the gum wall at a distance;
  - Tokyo facing its landmark;
  - Aurora;
  - the no-art city;
  - the table after Y.
- Report:
  - each item's numbers against its thresholds;
  - the budget before and after;
  - deviations;
  - what you saw from the seat.

---

## Changes from Astra's pre-code review (binding; they override the plan and the text above)

Astra's full review is at `…/scratchpad/vr-r3/g2-prereview-astra.md`; read it. All must-fix and
should-fix items are adopted. My decisions:

1. **G2.4 shimmer.**
   - Before patching, find which surface actually shimmers: gingiva (the scalloped bed) or enamel
     (the raised contact ridges). Confirm visible gingiva pixels at both test distances.
   - Patch `stage.gingivaMaterials` Quest-side, before prewarm. Share the cab switch and keep the
     original table branch.
   - Guard the noise inputs, the perturbed normal and the glint, and actually skip the far-field
     work. Multiplying the result by zero doesn't save cost.
   - **Calibrate the head-shift test:**
     - hold orientation, sim, lights and visual time fixed, and verify the eye moved 2 mm;
     - compare identical pose pairs with only the patch toggled, inside an eroded visible gum mask;
     - report the sample count, a high percentile and the changed-pixel fraction;
     - unpatched far gum must show measurable shimmer, and patched near gum must keep visible detail.
   - If enamel ridges are the shimmer source, say so, and patch them through the existing enamel
     anchor mechanism instead.
2. **G2.1 sky.**
   - Use the plan's cratered moon plus five-point feature stars. The moon itself isn't a star shape.
   - Anchor the moon and the feature stars to **city north**, so they keep their bearing to Toronto's
     tower through a snap turn.
   - Measure star size in each XR eye's real viewport and projection, on an identifiable unclamped
     star, at two framebuffer scales (1.0 and 0.9). Check the clamp separately.
   - Sample the mid-stop hue and the city horizon colour, using the old dome as a control that must
     fail.
   - Give the moon and a large star separate silhouette checks.
3. **G2.2 haze.**
   - Use the real front-face depths of the extruded blocks, not `frontRowZ` / `backRowZ`, which are
     the backs. Keep the borrowed district-light materials.
   - Handle the opaque district-sky depth, so the old seam doesn't show through.
   - Test in both eyes:
     - several visible tower feet, and the sky's upper edge, at dark and bright district levels;
     - at the closest north pose and on high terrain: the worst per-column angular span (≤6°) and
       the summed projected strip area, including overlap.
4. **G2.3 beacons and searchlights.**
   - Separate pixel checks for the beacons and **each** beam: a visible footprint above the skyline,
     correct tower occlusion, and movement between two chosen phases.
   - A roof beacon stays attached through a snap and a drive.
   - Deterministic anchors for the no-art city.
   - **Reduce Motion:** enter the cab explicitly, advance the visual clock, and require visible,
     identical footprints for the ribbon, twinkle, beacons and beams. With motion on, each must
     change.
5. **Map room.**
   - Before starting, capture the accepted G1 table at a fixed clock and pose, including an upward
     view that shows the stars.
   - G2 must match those pictures, both on direct table entry and after Y. Keep passthrough's sky
     suppression, and keep cab-only art out of table draws.
6. **Cost.**
   - Rebaseline all four budget poses, plus the closest haze pose, on the finished G1 head first.
     Every pose must stay ≤120 stereo calls and ≤250k stereo triangles.
   - Include the atlas's first upload and every G2 program in G1's fresh XR transition proof.
   - The fill ledger counts all point sprites (1,200 enlarged), the atlas quads, the halo quads and
     the beam triangles per eye, at the worst upward and north-facing views.

---

## Carry-over from the G1 second re-review: do these first, one commit

G1 was accepted at cdf8c81 with no must-fix items. The re-review is at
`…/scratchpad/vr-r3/g1-rereview2-sonnet.md`. These small smoke items land first in G2:
- **`SPARK_ANYWHERE_MIN` (`smoke.mjs` about :3304).** Re-derive it the same way as the energy
  floor, from the worst legal corner (contrast 120, scale 0.09), with at least 2× margin. That is
  roughly 30, unless the derivation says otherwise. Show the arithmetic in a comment.
  - Cross-check the scale² model against the earlier 8-run data (scale 0.108–0.362) in
    `…/scratchpad/g1fix/evidence/`.
- **Strut gate comment.** Say that the 40 px gate was set from the deterministic measured worst
  case (43 px) and that the fan hull is conservative.
- **Report note.** The relaxed sight-line test (struts no lower than the goal frame's top edge
  inside the brush column) and the widest-fan overlap are documented deviations; they're on the
  headset-day list. Don't try to fix the overlap.
