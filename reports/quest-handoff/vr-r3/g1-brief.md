# Coding task: graphics sprint G1, "The cab becomes a place"

You are the coder for graphics sprint G1 of MouthLife for Meta Quest, a WebXR app on three.js r174.
Work only in the git worktree `/private/tmp/mouthlife-quest` (branch `quest`). Start from the head
you find there; it holds Q3b, the street look, which is fully reviewed and QA'd.

**Why:** the owner is away today and asked for iterative improvement sprints. The graphics should
be cooler and smoother, with more texture and more models. There is no headset testing, so every
check is desk-side: vitest, the IWER smoke script and screenshots.

Read first:
- the art lead's plan, `/private/tmp/claude-501/-Users-jab-MouthLife/11062a83-a16b-46ec-b95b-96a83a3e219d/scratchpad/vr-r3/graphics-sprints-fable.md`:
  - **§0**: the seat as it is now, the budget facts, and the rules for every item;
  - **§G1**: items G1.0 to G1.5, each with its technique, cost, files and checks; this is your spec;
  - **§4**: the budget ledger;
  - **§5**: the GLB slot-in contract;
  - **§6**: the order of work;
- `docs/quest-cockpit.md`, `AGENTS.md`;
- the current seat screenshots in `…/scratchpad/q3b/` and `…/scratchpad/q3b/shots-final/`.

## Build

Items G1.0 to G1.5, exactly as the plan's §G1 specifies, in the order its §6 gives, unless the
changes appended below say otherwise:

| Item | What |
|---|---|
| G1.0 | Triangle reclaim, plus a hard budget check: the smoke fails if any pose exceeds 120 calls or 250k triangles per stereo frame |
| G1.1 | Shader and texture prewarm (no first-view hitch), MSAA proven, scratch vectors in CabShell |
| G1.2 | A matcap paint job on the cab |
| G1.3 | Dash binnacle, bezels, rounded shelf edge, livery canvas, and static shell parts merged per material |
| G1.4 | Headlamp pods, a five-point-star antenna lamp, status jewels, and halos as one instanced draw |
| G1.5 | Gloves, a drive stick and a scrub lever that mirror your inputs |

The plan's rules for every item are binding:
- Quest side only. Shared shaders change only through anchor patches on Quest material instances.
- No post-processing pass.
- New cab parts are opaque, at `SHELL_ORDER`.
- Five-point stars only, from one `fivePointStar()` helper, with a 10-vertex test and a guard test
  against any other star.
- Every new visible layer gets a `QuestTestLayer` name, and an on/off picture diff of zero fails.
- Every builder returns `{ group, dispose }` and takes plain data, so a GLB can replace it later.

## Rules

- Change only `src/quest/`, `scripts/quest/`, `quest.html` and `tests/quest*.test.ts`. Shared web
  code (`src/engine/`, `src/config/`, `src/worlds/`, …) must not change, and the web app's output
  must stay identical. `scripts/quest/webParity.mjs` must keep passing.
- Don't change speeds, the Q3a cockpit constants (eye height, dash 0.75 m and 20° down, glyph
  sizes) or the sight line to the bristles.
- Test-only code goes in `if (TEST_HOOKS) { … }` statements, never `TEST_HOOKS && x` inside an
  expression. Add every new test-only name to the smoke script's testOnly list.
- Use deterministic poses: `placeCab` with the sim held, and `pinVisualClock` for picture pairs.
- All-ages wording. Five-point stars only, never a four-point sparkle. Nothing leaves the device.
- Commit on `quest` in small logical commits, one per item or less, each ending with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Don't push or merge.
- Leave no dev servers or browsers running.

## Exit

- `npx tsc --noEmit` clean; `npm test` all passing.
- `npm run build` passes, and the `dist/` names are unchanged apart from the stamped index.
- `npm run build:quest` and `build:quest:test`: 0 warnings, and no test-only names in `dist-quest`.
- Smoke dev, `--dist` and `--dist-test`: **3 consecutive passes each**, run sequentially.
- `node scripts/quest/webParity.mjs`: 3 consecutive passes.
- Screenshots to `/private/tmp/claude-501/-Users-jab-MouthLife/11062a83-a16b-46ec-b95b-96a83a3e219d/scratchpad/g1/`:
  - cab parked in Toronto;
  - the dash close-up;
  - looking up at the antenna lamp;
  - gloves with the stick neutral and pushed;
  - Surge-full jewels;
  - cab in Aurora;
  - the no-art city;
  - Porthole;
  - for each, a before picture from the same pose at the start head.
- Report:
  - each item with its evidence (the measured numbers next to their thresholds);
  - the budget table before and after for all four poses (stereo calls, triangles, programs);
  - the program count after mount against after the tour;
  - any deviation, and what you saw from the seat.

---

## Changes from Astra's pre-code review (binding; they override the plan and the text above)

Astra's full review is at `…/scratchpad/vr-r3/g1-prereview-astra.md`; read it. All of its must-fix
and should-fix items are adopted. My decisions:

1. **G1.0 baseline:**
   - Before editing anything, run the four budget poses at the starting head with the pose and sim
     pinned. Record stereo calls, triangles, programs and the mound instance count.
   - Do the reclaim. Then turn on the hard gate (≤120 calls, ≤250k triangles, all four rows
     required in hook-enabled runs).
   - Report before and after with the same pins. The 15% target is replaced by "report the
     measured saving; mounds at most 60 triangles each".
2. **G1.1 prewarm:**
   - Warm the real material and program variants against the real scene and XR target, without
     making mutually exclusive views visible together across an `await`.
   - Use representative warm-up draws for effects whose objects or variants appear later.
   - Initialise generated textures after their first paint.
   - Guard async completion against city replacement and context loss.
   - Proof: in a fresh same-city tour, before any earlier smoke round has warmed an effect, record
     program identities, or program link events, and first-use texture uploads at each transition
     (Y, blink, reticle, Porthole, burst, seal, disclose). Pass only if no new program links and no
     first-use upload happens after prewarm. Equal endpoint counts are not enough.
   - Hitch-free 72 Hz stays a headset item for later.
3. **G1.1 MSAA:** record the layer path, the requested AA, the draw-framebuffer identity and
   `SAMPLES` during the XR draw. Report them honestly. If IWER can't show samples, say "MSAA
   configured, effective samples unverified under IWER" rather than passing it.
4. **G1.3 merge:**
   - Bake each part into cab-local coordinates, use vertex colours to keep hull, pod and spool
     colours, and use a shared livery atlas with neutral UVs, or a separately budgeted mapped draw.
   - Keep separate: the boom and collar, the Porthole pod and rim, the dash, the reticle, the
     overlay.
   - Keep the shell order and culling flags.
   - Keep a triangle-range → source-part lookup, so `xrFirstHit` still reports `cab-pillar`,
     `cab-sill` and the rest. The hill and occlusion tests must keep their per-part meaning.
   - Dispose source geometry, merged geometry and owned textures exactly once.
5. **G1.2 / G1.3 checks:**
   - **Paint:** a pinned paint-on/off pair inside an eroded, visible hull mask (no trim or glyph
     pixels), using a percentile spread. Calibrate it against the old Lambert picture and a
     deliberately flat matcap, which must fail.
   - **Bezel:** project the real inner and outer rim polygons per eye, and require a bezel-on/off
     change along each visible edge.
   - Scope the matcap assertion to the painted parts only.
6. **G1.5 controls:**
   - The lever follows the **boolean scrub action**, eased over about 80 ms, and returns to rest on
     release and on input-source loss.
   - The stick follows the left stick.
   - **No glove squeeze deformation:** the gloves are static on their controls.
   - With the cab held still and the visual clock pinned, let the control filter settle, then check
     in **both eyes**. The bristle silhouettes, the contact patch and both card polygons must stay
     clear at:
     - neutral;
     - full stick travel on both axes;
     - full trigger;
     - grip;
     - a lean;
     - the steep-climb pose.
   - The input picture pair is taken with the cab pose fixed, so a disconnected stick can't pass.
7. **Should-fix, adopted:**
   - Count meshes and projected fill, with halos at 4° diameter and the sum of the six halo areas
     per eye at the closest lean reported.
   - Star tests check ten unique outline vertices, alternating radii and five tips before
     extrusion; check that the reticle and the antenna both use the helper; give the antenna and the
     halos separate visual checks; check the seal flash and the frozen pulse under Reduce Motion. No
     grep-by-vertex-count guard.
   - Mutate `reticleState.marker` in place.
   - Raw part builders return geometry by material. Assembled features return
     `{ group, dispose }`. Shared textures have one owner.

---

## Carry-over from the Q3b re-review: do these first, one commit

The Q3b re-review approved, with small follow-ups that land in G1. The full re-review is at
`…/scratchpad/vr-r3/q3b-rereview-sonnet.md`.

- `mounds.ts` `update`:
  - `moundSize` and `moundLook` allocate a new object per call (up to about 512 per frame). Use
    out-parameters or inline them, and drop the second `hypot`.
  - Return a shared empty array at the table.
  - Make the "no allocation" comment true, and add a unit test that counts allocations or object
    identity.
- `smoke.mjs` `fadeBatchesAt5m`:
  - Require `siteInst` and a minimum number of batches actually checked (at least 4 in Toronto).
  - An acid-pool wait timeout must fail, not pass silently.
  - Raise the ring placement floor in the culled-vs-unculled sweep from 1 to a meaningful number,
    for example 6.
- The `sparkNearFade` hook must restore the fade in `try/finally`.
- In `QuestStage.unmount()`, null the reused `entityFrame`, `closeUpFrame` and `moundFrame`, so the
  old city's session, grid and cartridge can be freed.
- Fix the "0 by construction" comment in the raggedness check: grain and colour still contribute.
- **Two Q3b smoke flakes from my QA at 23337a8 (must fix first).** Logs are in
  `…/scratchpad/q3bqa2/run-dist-test-2.log` and `run-dev-2.log`. Find the real cause in each; don't
  widen thresholds.
  1. dist-test run 2: "from the seat the bristles are tufts … and drawn". 21/21 were tall, with
     height/width 1.6–2.3, but only 20 changed the picture in their silhouette box when hidden. One
     tuft's box was probably covered, by the handle, another tuft or a spark, or it was off-screen.
     Make the "drawn" test robust: exclude tufts whose box is covered by another drawn object, using
     `xrFirstHit`, and require a minimum count, or solo-hide each tuft against a pinned frame.
  2. dev run 2: "foam: a clear line to one spark from 3 m on some side" failed. The picked spark at
     (22.39, 0.86, 5.18) had no clear side. Pick a spark that has one, place a clean scene for the
     check, or try more sides. It must not fail just because the chosen spark happens to be boxed in.
- **Disk:** the owner's Mac is short on disk space. Delete temporary worktrees and build output you
  create, keep only the final screenshots, and don't keep large logs or videos.
