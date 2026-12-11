# Coding task: graphics sprint G3, "Things in the street" (with generated 3D props)

You are the coder for graphics sprint G3 of MouthLife for Meta Quest, a WebXR app on three.js r174.
Work only in `/private/tmp/mouthlife-quest` (branch `quest`). Start from the head you find there; it
holds G1 (the cab) and G2 (the sky) after review and QA.

**Why:** the owner is away today and asked for iterative graphics sprints: cooler, smoother, more
texture, **more models**. They offered their RTX 5080 PC, where we made game-ready 3D props
(concept picture → TRELLIS.2 → Blender). There is no headset testing, so every check is desk-side.

Read first:
- `…/scratchpad/vr-r3/graphics-sprints-fable.md`:
  - §0 (the rules);
  - **§G3** (G3.1–G3.4, the spec);
  - §4 (budget);
  - **§5** (the GLB slot-in contract);
  - §6 (order: G3.2 placement → G3.2 renderer → G3.1 → G3.4 → G3.3);
- the G1 and G2 briefs (`…/vr-r3/g1-brief.md`, `g2-brief.md`) with their appended Astra changes:
  their conventions carry over;
- the props: `…/scratchpad/comfy3d/README.md` (Batch 2 section) and the vertex-colour GLBs in
  `…/scratchpad/comfy3d/batch2/game/`;
- the contact sheet `…/comfy3d/batch2/previews/threejs_r174_batch2_vc.png`.

(`…` = `/private/tmp/claude-501/-Users-jab-MouthLife/11062a83-a16b-46ec-b95b-96a83a3e219d`)

## Build

1. **G3.2 street props, using the generated GLBs** as the shapes behind `propShapes.ts`'s
   `shapeFor(kind)`, under §5's contract:
   - one geometry per shape;
   - vertex colours shared under one matcap material;
   - one instanced draw per shape;
   - ≤5k triangles each.

   | Kit item | GLB(s) | Notes |
   |---|---|---|
   | Kerb lamps | `kerb_lamp.glb` + `kerb_lamp_bulb.glb` | The bulbs are instances in the shared halo/emissive batch, and they light up district by district on a seal. |
   | District gates | `district_gate.glb` | The banner takes the district colour by tint. Add a five-point star from `fivePointStar()` on the keystone disc at (0, 3.437, 0.316) m, radius 0.24 m, facing +Z, once sealed. |
   | Crumbs | `sugar_cubes.glb`, `wrapped_sweet.glb` | On dirty ground; they pop through `bursts.ts` when cleaned, like mounds. |
   | No-art horizon ring | procedural | The plan's 16 pylons with one gold. Keep it procedural. |
   | Toothpaste blobs and bubbles | — | Optional; cut them first if the budget is tight. |

   - **Shape count:** at most 5 instanced shapes in the kit. The plan's ledger cuts to 4 shapes to
     fit 120 calls.
   - **Instance triangles:** the GLBs are richer than the plan's ≤250-triangle shapes (lamp 394,
     gate 1,484, crumbs about 300 each). Recompute the triangle budget with real counts and cap the
     instances in range so every pose stays ≤250k stereo triangles. If needed, decimate further at
     load or in the conversion script, but keep the shapes readable.
2. **City landmarks (new; the "more models" ask).** One hero landmark per city, single instance,
   ≤5k triangles, real-ish size, placed at a fixed authored spot per city on clean ground near the
   gum wall, visible from the route, never on the driving line or within 3 m of a spawn or colony.
   No collision.
   - Toronto: `toronto_watertower.glb`.
   - Tokyo: `tokyo_vending.glb`.
   - New Orleans: `neworleans_riverboat.glb`.
   - Accra: `accra_canoe.glb` (a better version may replace this file during your sprint; load
     whatever is in `game/` when you copy).
   - Aurora (orbit): `aurora_satellite.glb`.
   - The no-art synthetic city gets none.
   - Cab view only; the table stays as it is.
3. **Asset pipeline:**
   - Copy the GLBs into the repo under `src/quest/assets/props/`. Add a no-dependency Node
     conversion script in `scripts/quest/` that turns each GLB into a compact binary: quantised
     positions and normals, uint8 colours, and an index buffer. Commit only the compact files, plus
     a `LICENSES.md` recording provenance:
     - TRELLIS.2: MIT, Comfy-Org repack of microsoft/TRELLIS.2-4B;
     - Z-Image-Turbo: Apache-2.0;
     - BiRefNet: MIT;
     - the DINOv3 encoder used at generation time: Meta DINOv3 License, no weights shipped.

     Take the details from the comfy3d README.
   - **No new npm dependencies.** `package.json` is shared; don't change it. Load them through the
     Quest build only; the web build must not include them (check `dist/` stays byte-identical).
   - Report the total added bytes.
   - A vitest rejects any shape over 5k triangles or with more than one material, and checks that
     every city with art has its landmark placed per the rules.
4. **G3.1 headlamp light pool** in the existing enamel near-field branch, via the anchor patch:
   a few instructions, behind the cab detail setting.
5. **G3.4 clean glints:** five-point star glints on mound pops and crumb pops, and a ring of glints
   along the kerb lamps on a seal.
6. **G3.3 ambient motes and bubbles:** within the plan's caps, and off under Reduce Motion and at the
   table.

## Rules

Same as G1 and G2:
- Change only `src/quest/`, `scripts/quest/`, `quest.html` and `tests/quest*.test.ts`. New
  `src/quest/assets/` files are fine.
- No shared code changes. `webParity.mjs` must pass with `dist/` byte-identical.
- No post-processing.
- Five-point stars only.
- All-ages wording.
- Nothing leaves the device.
- Every new layer gets an on/off diff check.
- The hard budget gate (≤120 stereo calls, ≤250k stereo triangles) in all poses.
- No first-use program links or texture uploads after prewarm.
- Pinned clocks and poses.
- `if (TEST_HOOKS)` statements only, and add new test-only names to the testOnly list.
- One commit per item, each with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Don't push
  or merge.
- The owner's Mac is short on disk space. Delete your temporary worktrees, build output and large
  logs, and leave no servers or browsers running.

## Exit

- Same gates as G2:
  - tsc clean, and npm test passing;
  - both quest builds with 0 warnings;
  - no test-only names in `dist-quest`;
  - smoke dev, `--dist` and `--dist-test`, 3 consecutive passes each;
  - parity, 3 consecutive passes.
- Screenshots to `…/scratchpad/g3/`, each with a before picture from the same pose:
  - each city's landmark from the route;
  - kerb lamps before and after a seal;
  - a district gate sealed;
  - crumbs and a crumb pop with glints;
  - the headlamp pool;
  - motes;
  - the no-art horizon ring;
  - the table after Y.
- Report:
  - numbers against thresholds;
  - the budget before and after;
  - asset bytes;
  - deviations;
  - what you saw from the seat.

---

## Changes from Astra's pre-code review (binding; they override the plan and the text above)

Astra's full review is at `…/scratchpad/vr-r3/g3-prereview-astra.md`; read it. All of its must-fix
and should-fix items are adopted. My decisions:

1. **Budget from the accepted G2 build:**
   - Before editing, re-run the four budget pins (parked, Full, disclose with foam, skyline) plus
     G2's closest-haze pose at the G2 head, pose and sim pinned. Record calls, triangles, programs.
   - Write a triangle-weighted prop ledger (props × triangles × 2 eyes, plus each new draw) before
     coding, and keep the totals inside ≤120 stereo calls and ≤250k stereo triangles.
   - **The 78-triangle bulb gets its own budgeted draw** (one InstancedMesh for all bulbs). It does
     not share the quad-halo InstancedMesh.
   - Add a fifth gated row: a dense route pose with props in view and seal effects active. The gate
     fails on any missing row as well as any overage.
2. **Convert the real GLB accessors:**
   - Read component type, normalization, byte offset and stride. `COLOR_0` in these files is
     **normalized uint16 VEC4**, not float.
   - Preserve split corner vertices, linear colours and metric bounds through quantization.
   - Lamp and bulb share one transform. Carry the gate's local star anchor (0, 3.437, 0.316) m
     through placement.
   - Banner-only district tint uses a vertex mask; `instanceColor` would tint the whole gate.
   - The converter validates primitive count, indices, bounds and decoded colours against each
     source and fails on a mismatch.
   - The Accra canoe is the replacement: 5,000 triangles, 10 m along X. Use it in the ledger and
     its footprint in placement.
3. **A testable route (Quest-local):**
   - Author a reachable route polyline per city in `src/quest/`; shared `WorldCartridge` code
     doesn't change.
   - Clearance is measured to route **segments** from rotated footprints. The gate's pillars count
     individually, so its opening can span the route.
   - 1.2 m clearance for kit props and 3 m for landmarks, applied to occupied edges. Account for
     colony radii, sample the terrain and the clean/dirty cells, and keep alley mouths open.
   - Deterministic placement tests for every shipped cartridge and the synthetic city: ≥12 props;
     exactly 16 synthetic pylons; one gold north marker; zero synthetic landmarks.
4. **Checks that fail on the wrong object:**
   - Per landmark: a reachable driving pose, only that landmark toggled, and a minimum visible
     silhouette area in **both eyes**.
   - Seal: same pose, clock and state, each effect isolated. Visible bulbs in both the sealed and a
     control district. A five-tip star on the projected keystone only after sealing. Successive
     glints at distinct lamps in the sealed district. A whole-frame diff is not evidence (the
     existing seal burst alone would pass it).
5. **Crumb pop and light pool causes:**
   - Scrub a visible dirty crumb through the real clean threshold: it disappears, one burst at that
     cell, glints visible at +0.1 s, gone by +0.6 s. Range exit, cap eviction and city replacement
     produce zero pops.
   - Light pool: the control image keeps the existing headlamp and street grain. Toggle only the
     pool on wiped enamel, measure the centre and side boxes, then snap 90° with the boom fixed.
     The pool centre follows the cab seat and heading, not `probeFacingRad`. Check detail-off and
     the table output, and keep the shader anchor-restoration test.
6. **Motion limits in the cab:**
   - At a fixed eye resolution: 40–600 mote-changed pixels per eye, ≥30 moving pixels across two
     pinned phases, measured maximum diameter ≤7 px. Fresh-clean bubbles stay inside the same
     220-point cap.
   - Enter the cab explicitly under Reduce Motion: zero mote pixels and draws at both phases. The
     seal response there is static (bulbs lit, gate star shown, no glint travel); verify both stay
     visible.
   - The table, entered directly and via Y, matches the accepted G2 table images.
7. **Should-fix, adopted:**
   - The converter is a dependency-free Node script that reads an explicit external source dir.
     Commit only the selected compact files, imported with literal `?url` imports from
     `src/quest/`. No Vite or `package.json` changes.
   - Await decoding before XR prewarm, guard stale city loads, and exercise the first bulb, star,
     pop and seal in the fresh transition test. Report compact artifact bytes and emitted Quest
     bytes.
   - `LICENSES.md` per shipped file: compact filename, source GLB hash, concept and seed, converter
     version, upstream model and licence links. Include the Qwen3-4B encoder and the FLUX.1
     autoencoder. Say the payload is generated geometry and colours. For DINOv3, cite the licence
     revision for the weights and keep the release-review flag; don't add "Built with DINOv3"
     wording the reviewed §1(b) doesn't require.

**Owner decision, 2026-12-06:** the owner cleared shipping the TRELLIS.2/DINOv3-made models. Still record the DINOv3 licence revision per file in `LICENSES.md`, but replace the "release-review flag" with a note "cleared by the owner, 2026-12-06".

---

## Changes from Neon's art review (adopted; verify every number against the code before using it)

Neon (agy, gemini-4-neon-high) reviewed the G1 and G2 seat pictures, the props sheet and this brief.
The full notes are at `…/scratchpad/vr-r3/neon-graphics-1.md`; read items 2, 3, 4, 6, 7 and 8. Items
1 and 5 go to the G2 fix round, not here.

Where a number below clashes with an Astra change above, Astra's measured rule wins. Report what you
chose.

1. **Ground the props (Neon 2).**
   - One shared contact-shadow `InstancedMesh`: soft cool-slate ovals under every lamp, under each
     gate pillar, and under crumbs and grounded landmarks. Depth-tested, `depthWrite` false,
     polygon offset. Budget the draw.
   - The shared prop matcap carries a slight city tint, a subtle foot darkening, the cab's
     `uDepthCue` and the near-fade dither.
   - Check: a ring around the base is darker with shadows on, with no z-fighting.
2. **Scale and readability (Neon 3).**
   - Crumbs about 2.2–2.5× (they're smaller than the mounds today), tilted to the terrain normal
     with varied yaw.
   - Kerb lamps about 1.45× (about 2.3 m), so the bulbs clear the gum line. Unlit bulbs are a dim
     slate blue; sealed bulbs are a warm golden cream with small halos.
   - District gate about 1.35×. Its opening must still satisfy the measured route clearance with
     individual pillars.
   - The keystone star shows from both sides: one extruded `fivePointStar()` that reads from +Z and
     −Z.
   - Check that crumbs are at least 14 px tall at 6 m.
3. **Landmark staging per city (Neon 4).** Authored `{pos, yaw, pitch, hoverY}` per city, inside the
   measured route and clearance rules:
   - Aurora's satellite hovers about 2.5–3.5 m up with a slow bob (static under Reduce Motion).
   - The front of Tokyo's vending machine faces the route.
   - Accra's canoe is angled 25–35° to the route.
   - Toronto's water tower is staggered from the CN Tower's bearing.
   - The New Orleans riverboat is three-quarters broadside.

   An optional 1-byte `aEmissive` vertex mask can lift windows and bays slightly at night, with no
   extra draws.
4. **Light pool (Neon 6.1).** Two forward headlight lobes at about ±0.45 m across the cab's right
   axis, driven from the cab seat and heading (as in Astra 5). Outside the pool, the cab near-field
   is about 10% cooler and dimmer, and there's a soft specular kick inside it on clean enamel.
   - Try moving `COCKPIT_DEPTH_CUE_START_M` from 25 to 18 m, and keep it only if the no-art city
     and the table still pass.
5. **Mound variety (Neon 6.2).** Per-instance squash 0.75–1.35 and height 0.65–1.35, plus a dark
   contact collar in `MOUND_FRAG`. No new draws, and mounds stay at ≤60 triangles each.
6. **Glints are billboarded five-point stars (Neon 7).**
   - Camera-facing, lifted 0.15–0.45 m, so they never foreshorten into slivers.
   - Mint-white for mound pops, sugar gold for crumb pops, fluoride gold for seal lamp-to-lamp.
   - Motes brighten inside the headlamp lobes.
   - Check: the glint's aspect ratio is 0.85–1.15 with 5 tips at +0.1 s.
7. **Skyline depth and the no-art ring (Neon 8).**
   - Bake a vertical facade gradient and a 22% back-row lerp toward the horizon glow into the cab
     skyline's vertex colours. Quest-only, and keep the borrowed materials.
   - The no-art ring has tapered pylons with a collar, deterministic heights of 4–9 m, and a gold
     five-point star finial on the north marker.

## Carry-over from G2's final re-review (`g2-rereview2-sonnet.md`; do these first, small commits)

G2 landed at 6319cff. The budget at that head is: parked 88/139,842, driving 90/139,846, disclose
96/147,282, skyline 102/147,522, closest haze 94/141,186; 42 programs. Use those as the G2 rows. The
district skies are now one additive glow (`skyGlow.ts`), and the haze is a foot band only.

1. **Glow-edge margin.** The bright step at the glow's trimmed top edge reads 5 against a limit of 6
   (`GLOW_EDGE_STEP`, about smoke.mjs:4910), up from 3 before the trim.
   - Find out why a cut that adds under 1 level per channel reads 5 on the summed step.
   - Then either set `GLOW_TRIM_LEVEL` to 0.5 and re-measure, or explain the cause in a comment
     at the gate.
   - Don't raise the limit without a measured reason.
2. **Picture-diff number.** Record the maximum per-pixel before/after difference from the G2 glow
   trim in `…/scratchpad/g2/fill.log`; 1–2 levels are expected.
3. **Nits:** add a comment that the trim loop's 0.01-step allocation runs once per city build. Make
   the CabShell reason in the smoothstep test's `UNDECIDED` list assert something real, or say why it
   can't.

## Changes from Astra's and Neon's look at the accepted G2 pictures (adopted; verify every number against the code)

Their full notes: `…/scratchpad/vr-r3/g2-graphics-astra.md` and `g2-graphics-neon.md`. Only the items
that touch G3's own scope are here. The rest is queued for a later seat-polish sprint, so don't do
them now.

1. **Draw calls (Neon 8).** G2's worst row is 102 stereo calls. Neon tallies G3 as specified at about
   +20 stereo calls, which gives 122 on the dense skyline + props + seal pose and breaks the gate.
   - Before coding, write the projected call ledger per new draw.
   - Then cut it:
     - **one instanced five-point star draw** shared by the clean glints, the gate keystone stars
       and the no-art pylon finial (a per-instance billboard flag, isolatable per group for the
       seal and glint checks);
     - **merge the static grounded props** (kerb lamps and gate, and the grounded landmark if it
       fits) into one per-city geometry under the shared matcap, baking the tint and emissive into
       vertex attributes. Keep a triangle-range part lookup (like `CabBody.partOf`) so the
       per-object visibility toggles still work. Crumbs stay instanced for their pops.
   - Target: the worst pose at or under 116 calls.
2. **The headlamp pool (Neon 9).**
   - Apply the "about 10% cooler outside the pool" across the whole cab street, not inside the
     5–12 m `qsNear` band. Otherwise the street darkens at 4–8 m and brightens again at 12–18 m.
   - Suppress the old boom-locked `headlamp()` lift in the cab street, so it doesn't fight the
     cab-locked twin-lobe pool after a snap turn. Keep the anchor line byte-exact for the
     restoration vitest.
   - Gate: luminance doesn't increase with distance at 4, 13 and 20 m in off-axis boxes, on both
     wiped and dirty enamel.
3. **Quieter dense plaque (Astra 4, Neon 9).** In the street shader's `grain` anchor, lower full-plaque
   luminance by about 12–18%, weighted by `qsGround` and `smoothstep(0.35, 0.85, rawPlaque)`, and add
   one low-frequency world-space variation on dirty cells. It must be independent of the headlamp.
   - Gate: colony-rim contrast against its surround improves in Toronto and Aurora.
   - The wiped-enamel control is unchanged, and the change fades smoothly through the 5–12 m band.
4. **Far mounds sink instead of dithering (Neon 5).** G3 already changes `MOUND_FRAG`, so also:
   - replace the far-fade `discard` dither with a height and radius sink over the fade distance,
     the way near mounds already sink;
   - remove that `discard`, which also helps early depth rejection on the Quest GPU.
   - Gate: the screen-door checker energy in a far kerb band drops by over 80%, and the mound
     counts and budget are unchanged.

## Changes from Astra's second pre-code review (binding; they override the two sections above)

Full text: `…/scratchpad/vr-r3/g3-prereview2-astra.md`; read it. All of its must-fix and should-fix
items are adopted.

1. **Ledger and six budget rows.**
   - Neon's +20 is right for the ten draws listed. Sharing the gate stars with the glints, plus
     merging the lamp bodies and gates, gives about 118. Adding the grounded landmark gives 116.
   - Count separately: pylon bodies, any new cone or kerb-halo draw, and active seal effects.
   - Verify that the shared star draw submits once per eye.
   - 116 is the target and 120 the hard limit.
   - Dense route plus active seal is the **sixth** gated row, alongside G2's five.
2. **Merging is conditional on real isolation and real submitted triangles.** Use Astra's wording:
   - Keep each placed object's stable ID, district, transform and index span.
   - Use one active index buffer for the selected objects, or charge the whole submitted batch to
     the triangle cap. Zero-scaled or masked vertices still cost triangles.
   - A test hook must be able to omit exactly one placed object while everything else stays fixed.
     Each landmark's own silhouette is measured in both eyes.
   - Budget the actual submitted indices and instances for both eyes.
   - If this can't be met, don't merge: keep separate draws and accept 118.
3. **Gate and seal checks survive batching.**
   - The banner-masked tint applies only to the banner vertices. Bulbs are addressable by district.
   - The gate star keeps its local (0, 3.437, 0.316) m anchor, 0.24 m radius and +Z face through
     placement, and reads as five tips from both approaches (add a rear-facing surface if needed).
   - Star instances carry owner IDs as well as the billboard flag.
   - A pinned seal shows that only the earned gate gains a star, that a control district's bulbs
     stay dim, and that glints land on distinct lamps in the sealed district.
   - Reduce Motion keeps the static star and bulbs.
4. **Headlamp controls: three pinned renders.**
   - **A:** the accepted G2 lighting.
   - **B:** the ambient change with the boom lift suppressed and the twin lobes off.
   - **C:** B with the twin lobes on.
   - C against B proves the pool follows the seat through a 90° snap with the boom fixed. A against
     B checks the suppression.
   - The table and detail-off keep their existing path.
   - The rebound check compares the ambient change against matched control samples on the same
     material and slope, not absolute luminance. The depth cue starts at 25 m.
5. **Should-fix:**
   - Record both full-frame glow-picture diffs (trough max 1; glow-edge max 80, 115 px over 2) and
     measure the trim band separately before attributing them. Keep the 5-against-6 gate.
   - Dense plaque: apply the reduction once to `plaqueLit` in the `grain` anchor, keep the
     variation inside that branch, and compare wiped enamel with only the plaque change toggled.
   - Far mound sink: multiply the instance radius and height by the existing far fade (which follows
     the farthest selected mound under the 256 cap). Check at an ordinary edge and a cap-limited
     edge. For the 80% gate, isolate identified far mounds with measurable checker energy in G2.
