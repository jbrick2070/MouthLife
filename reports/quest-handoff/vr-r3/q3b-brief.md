# Coding task: slice Q3b, street look v1

You are the coder for slice Q3b of MouthLife for Meta Quest. Work only in the git worktree
`/private/tmp/mouthlife-quest` (branch `quest`). Q0–Q3a are done, reviewed and QA'd. Q3a gave us:
- the cab rig: `CAB_METRES_PER_UNIT`, a 1.0 m eye with a 0.8 m floor, cab yaw;
- cab-relative drive, snap turn, the vignette and fade overlay (one clip-space quad);
- Canopy / Porthole, blink, the dash panel and gauges, the reticle;
- `cockpitLook`, and the Y map room on the same live run.

Read first:
- `docs/quest-cockpit.md`, the agreed design. §1 "Three readable distances" and "Street detail",
  §5 and §7 (fill rate, small city, a city with no art) are this slice.
- `docs/quest-plan.md` §3–§4 and `AGENTS.md`.

Only change code in `src/quest/`, `scripts/quest/`, `quest.html` and new or changed
`tests/quest*.test.ts` files. **Shared web code (`src/engine/`, `src/config/`, `src/worlds/`, …)
must not change.** If a shared file truly must change (for example, a helper you need is not
exported), stop and say why before touching it. The web app's output must stay identical.

## Build (cockpit-design §6, row Q3b)

1. **Plaque edge and enamel grain, Quest-side shader patches.**
   - Both `EnamelBiophysicsMaterial` shader materials (the main one and `createUpperJawMaterial`)
     get their `fragmentShader` patched by the Quest presenter. Patch either at construction in
     `QuestStage` or through `onBeforeCompile`; either way the web build never sees it.
   - The patch replaces **marked anchor lines**: exact substrings of the shared shader, held as
     named constants in one Quest module.
   - It adds:
     - a world-space noise edge and a fine normal on the plaque threshold, so plaque under the nose
       has a ragged edge that visibly retreats under the brush;
     - enamel grain;
     - a roughness/specular difference between film and clean enamel.
   - Gate the detail by distance from the eye, so the far field costs nothing extra. Respect
     `uDetail`: at 0, the patch adds nothing costly.
   - **Anchor guard (vitest):** read the shared shader source and fail if any anchor is missing
     or appears more than once. Also assert that the patched source differs from the original
     only at the anchors.
2. **Low plaque mounds.**
   - One `InstancedMesh`, one draw call, capped (say 256), of low mounds on dirty cells within
     12 m of the eye in the cab. They sit on the terrain (the sim's sampler, never a copy).
   - When a cell is scrubbed clean, its mound pops through the existing `bursts.ts` and goes.
   - Hidden at the table.
   - Bounding volume:
     - It must be correct for culling: recompute the bounding sphere when the instances change,
       or set `frustumCulled = false` with a reason.
     - The test-only `xrFirstHit` refreshes instanced bounds before casting. Make sure culling in
       the shipping build does not depend on that refresh.
3. **Entity close-up pass**, so things read at cab range a few metres ahead. Use the design's
   targets:
   - colonies are glowing rings about 2 m across;
   - germs are knee-high critters with readable silhouettes;
   - domes are greenhouse-size shells that open along the floss cut.

   Also fix what Q3a's cab screenshots showed:
   - **Scrub foam:** large, blocky polygons right in front of the eye while driving. Make them
     smaller, rounder and softer at cab range, and fade foam within ~1 m of the eye.
   - **Cyan hexagon motes:** too large at cab range.
   - **Dark ring round the brush head:** a wake or contact shadow that reads like a hull rim.
     Lighten it or remove it in the cab.
   - **Bristles:** in some poses they read as low stubs rather than tufts. They must read as
     tufts from the seat.
   - **Domes:** the eye can drive into a translucent colony dome. A dome must either open, or
     fade as the eye enters, never draw half-inside.
   - **Germs and other entities entering the cab:** a large purple shape (a germ) cut into the
     lower right of the cab in `scratchpad/q3a/cab-reticle.png`. Anything within the cab's radius
     (about 0.9 m of the seat) must fade out or be hidden, not clip through the shell. Consider a
     near-fade in the entity materials keyed on distance to the eye.

   Only the presentation changes: no change to the sim's entity positions, radii or rules. The
   web look must not change. Make these Quest-side, for example by overriding materials, scales
   or instance attributes in `QuestStage`, or by adding Quest meshes.
4. **Skyline depth v1.**
   - Build each vector piece of the city's skyline art out into boxes in two depth rows, about 3×
     scale, standing 25–40° high from the seat. Landmarks stay on their authored side, and
     Toronto's tower lets you find north.
   - Per-district window lights must still come on as each district is cleaned. Read the light
     level the existing `CitySkylineBackdrop` already computes, through a public accessor if it
     has one. If it doesn't, stop and say what you need; don't duplicate its logic.
   - Build it Quest-side, from the same art data and exported helpers (`cityArtForHost`,
     `skylinePoint` and friends).
   - Use the extruded skyline in the cab; the table keeps the flat backdrop it has now.
   - **Fallback, if extrusion stalls:** the flat backdrop pushed back and scaled up for the cab, so
     Q4 is not blocked. Say which one you shipped.
   - A city with no art (Future City / the synthetic test city) keeps working.
5. **Cab culling on, table off.**
   - Frustum culling is on in the cab and off at the table, toggled on the Y switch, both ways.
     That includes the start view (Reduce Motion starts at the table).
   - Check that nothing pops or vanishes wrongly at the cab's 5 cm near plane and the far plane,
     including large merged meshes (skyline lights up to 26 units wide), instanced meshes that
     move (germs, tufts, mounds), and the head-locked overlay, dash and reticle.
6. **Foveation and resolution settings.**
   - Fixed foveation via `renderer.xr.setFoveation` (default 1, i.e. high, on Quest). Framebuffer
     scale is an option: 1.0 by default, with 0.9 available.
   - `uDetail` stays a setting.
   - All are set before or at session start, as WebXR requires; apply changes on the next session.
   - Settings live in the existing Quest comfort and settings state, not a new store. No visible
     settings menu is needed yet; a test hook and a keyboard preview are enough.
7. **Draw budget report.**
   - From the Toronto cab, report draw calls, triangles and programs (`renderer.info`, per eye)
     in four poses:
     - parked at spawn;
     - driving at Full;
     - a disclose with foam;
     - facing the skyline.
   - The Q5 budget is about 120 draw calls and 250k triangles. Report the numbers; don't chase
     them at the cost of the look, but flag anything over budget.

## Checks

**Unit tests** (vitest, `tests/quest*.test.ts`):
- the anchor guard;
- the patch only touching anchors;
- mound placement: the cap, the 12 m radius, dirty cells only, removal on clean;
- the skyline extrusion: rows, the height angle range, landmarks on their authored side, and
  district light levels following the backdrop;
- entity near-fade maths;
- the culling toggle on view switch;
- the foveation and framebuffer settings reaching the XR manager at session start (mock).

**Smoke** (`scripts/quest/smoke.mjs`): keep every earlier check. Dev and `--dist-test` run with IWER.
Use deterministic poses (`placeCab` with the sim held, and `pinVisualClock` for picture pairs).
Add:
- **Plaque edge from the seat:** in Toronto, parked over a dirty patch's edge, the edge's pixel
  boundary is ragged (measurably more boundary length than a straight threshold). After the
  brush scrubs, the edge visibly moves back: the boundary shifts at least N px toward the dirty
  side.
- **Grain:** clean enamel near the nose shows fine texture variance well above a patch with
  `uDetail` 0, and the far field is unchanged by the patch.
- **Mounds:**
  - visible on dirty cells near the nose in the cab, and none at the table;
  - scrubbing a mounded cell pops it through bursts, and that instance is gone;
  - the instance count never goes over the cap.
- **Close-up entities:**
  - a colony reads as a ring of the right size on screen;
  - a germ near the cab fades rather than clips: with a germ placed 0.5 m from the seat, no
    germ pixels land on the cab shell region;
  - foam within 1 m of the eye is faded;
  - the eye entering a dome sees no half-drawn shell;
  - from the seat, the bristles read as tufts (a silhouette taller than wide on screen).
- **Skyline v1 from the cab:**
  - the boxes are on screen at 25–40° high;
  - Toronto's tower is north;
  - zone 1's lights brighten after the Q3a Full-sweep seal while zone 2's don't. Use the same
    covered-point method Q3a's check uses, adapted to the new geometry.
- **Culling:**
  - on in the cab, and off after Y to the table and back again;
  - a driven Full sweep shows no wrongly culled object: compare culled and unculled pictures of
    the same frozen frame.
- **Web output unchanged:**
  - build the web app at d9c7b17 (temporary worktree, removed after) and at your head;
  - load both in Playwright at the same deterministic state, using a fixed seed and the app's
    own test path if it has one;
  - the pixels must match (allow ≤1 grey level of noise; report the max difference);
  - also, the `dist/` file list matches apart from the commit-stamped `index-*.js`.
- **No-art city** (Future City / synthetic) from the cab: still readable. Gum ridges, sky, colony
  rings and the dash are in view, with no errors.
- **Shipping build:** `--dist` keeps passing, with no test-only names in `dist-quest`. Add any new
  hook names to the testOnly list.

**Screenshots** to `/private/tmp/claude-501/-Users-jab-MouthLife/11062a83-a16b-46ec-b95b-96a83a3e219d/scratchpad/q3b/`:
- cab parked, Toronto;
- the plaque edge before and after a scrub;
- mounds;
- a colony ring close up;
- a germ beside the cab;
- foam while scrubbing at Full;
- the skyline from the cab, facing north (Toronto) and facing Tokyo's landmark;
- Aurora from the cab;
- the no-art city from the cab;
- the table after Y.

## Exit

- `npx tsc --noEmit` clean, and `npm test` all passing.
- `npm run build` passes, with `dist/` names unchanged apart from the stamped index.
- `npm run build:quest` and `build:quest:test` pass with 0 warnings, and no test-only names in
  `dist-quest`.
- Smoke dev, `--dist` and `--dist-test`: **3 consecutive passes each**, run sequentially.
- Write readable code, with brief comments where the intent is not obvious.
- Commit on `quest` in small logical commits, each ending with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Don't push or merge.
- All-ages wording. Five-point stars only, never a four-point sparkle. Nothing leaves the device.
- Report, with evidence:
  - each item done;
  - the draw budget table;
  - any deviation;
  - what you saw from the seat;
  - whether the skyline is v1 extrusion or the fallback.

Out of scope:
- Q3c session life (visibility pause, recenter, exit/re-enter);
- the Q6 tight-space cap, full skyline extrusion, dash map, zip tunnel and haptics;
- speeds;
- the Gentle-in-acid sweep threshold (an owner decision at Q4).

---

## Changes from Astra's pre-code review (binding; they override the text above where they differ)

Astra's full review is at `scratchpad/vr-r3/q3b-prereview-astra.md`; read it too. My decisions:

1. **Enamel patch target.**
   - Quest mounts only `enamel.material`. Patch that mounted instance by direct `fragmentShader`
     source replacement before `renderer.compile`; there is no `onBeforeCompile` closure variant.
   - Keep its shared uniform objects intact.
   - A unit test also applies the same patch to a factory `createUpperJawMaterial()`, so the guard
     covers both.
   - Check anchor uniqueness on each material's own shader string.
2. **Skyline.**
   - `CitySkylineBackdrop` has no public light-level getter, and the shared file must not change.
     So the cab skyline geometry **reuses the backdrop's own materials** (district smooth and
     stepped dial materials, base, sky, moving groups), and the existing `update()` keeps driving
     lights, easing and twinkle.
   - Reach those materials without editing the shared file, for example by traversing
     `skyline.group` and mapping meshes to their materials. Map each new extruded mesh to its
     authored district ID.
   - If that can't be done cleanly, stop and explain.
   - Smoke samples the **visible cab geometry** through a test hook that reports the authored
     district IDs; no inferring districts from bounding-box centres.
   - **Flat fallback acceptance:** pushed back and scaled so it stands 25–40° high from the seat,
     with landmarks on their authored side, Toronto's tower north, and the zone 1 vs zone 2 light
     check passing on the scaled geometry with its district IDs.
3. **Entities.**
   - Apply cab overrides after `EntityBatchRenderer.update()` each frame, or use dedicated
     Quest geometry and materials. Restore the exact table look at the table; a smoke check
     compares the table picture before Y and after Y→cab→Y.
   - A colony halo is not Aurora's EPS dome, which the enamel shader draws today. For the dome:
     - a Quest shell mesh, greenhouse-size, visibly intact before the cut;
     - it opens along the **real** floss cut, aligned to the sim's segment;
     - an entry check: the eye inside the dome footprint sees no half-drawn shell.
   - **Germ check:** first show the germ visible in an unobstructed window region at a normal
     range (say 4–6 m), with pixels present. Then move it to 0.5 m from the seat: its pixels fade
     and none land on the cab shell. Then move it back out: it is visible again.
   - Each changed entity must also be proven visible at normal range, not just faded close in.
4. **Culling.**
   - On for static world meshes in the cab.
   - For every moving or instanced batch, either a conservative bound refreshed after matrix or
     count changes, or culling kept off, with a comment.
   - The clip-space overlay stays unculled.
   - Test cab→table→cab as on→off→on, plus the Reduce Motion table start.
   - Compare culled against unculled pictures in both eyes, at several poses, after batches have
     moved or grown from zero, **before any `xrFirstHit` call** (it repairs bounds). No hook may
     recompute bounds before these comparisons.
5. **Pixel checks.**
   - The shader already has plaque relief, noise, detail sheen and clean/film specular. Compare
     **patch on vs off at the same `uDetail`**, eye pose, grid and pinned visual clock; add a
     test-only toggle for the patch.
   - Use a known boundary; set concrete thresholds in place of "N", and justify them from
     measured on/off runs.
   - Verify a real scrub changes the edge, and keep an untouched control region.
   - **Web parity:**
     - Use a recognisable gameplay frame, the same browser and backend, viewport, save, seeded
       randomness and a fixed clock/RAF stepping.
     - First prove baseline-vs-baseline repeatability; report its max difference.
     - Then compare d9c7b17 against your head using matched test builds, or drive production
       through its UI.
     - Compare production assets separately, normalising the embedded revision stamp.
6. **XR settings.**
   - Framebuffer scale is set explicitly **before `renderer.xr.setSession(session)`**. Foveation
     is set at setup; live changes are allowed where the layer supports them, otherwise they
     apply next session.
   - The test checks call **order** and a non-default 0.9 through the real entry path.
   - `uDetail` becomes a real setting applied on mount, in place of the fixed `TABLE_DETAIL = 1`
     where the cab is concerned. Keep the table at its current look.
7. **Should-fix, all adopted:**
   - **Mound bursts:** track displayed cell IDs, so one dirty→clean transition gives one burst at
     that cell. Controls: moving beyond 12 m, or eviction at the cap, gives no burst.
   - **Budget:** report stereo-frame calls and triangles, plus the renderer-wide program count.
     Label any halved numbers as per-eye averages.
   - **No-art city:** drive toward Future City's colony at (34, 20). Verify the ring, terrain and
     dash in view, plus a cleaning or seal response.
