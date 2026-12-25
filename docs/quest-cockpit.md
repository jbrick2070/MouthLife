# MouthLife Quest: cockpit first (merged round 4)

Merged from `fable-design-r4.md` and `astra-design-r4.md`. This replaces the "table by default,
Ride inside optional" choice in `docs/quest-plan.md` §1–§2. On 2026-12-06 the owner decided that
riding inside HYDRA-1 is the main way to play, and the table becomes the map room. Everything else
in plan §1 still stands.

## 1. Scale and the view from the seat

- **Scale.** One cartridge unit is one metre. The cab rig has scale 1, set by one constant,
  `CAB_METRES_PER_UNIT`. On the first headset day (Q4), compare 0.8, 1.0 and 1.25 (0.8 is the comfort direction, slower flow; 1.25 is the bigger-city direction, 80 × 40 m). With 1.0, HYDRA-1 is a
  1.3 m single-seat pod and the city is 64 × 32 m. The plaque grid stays 256 × 128 cells of 0.25 m.
- **Eye height.** Eye 1.3 m above the enamel and 0.28 m behind HYDRA-1's centre (tunable; raised from 1.0 m on 2026-12-17). Recenter calibrates the current eye to the
  seat, so seated and standing players get the same view. Keep the brush tips low enough in view
  that you can see the patch you are about to clean.
- **The cab.** A low dash, two slim front pillars, a roof ring, and the nose with the brush boom.
  The cab never rolls, pitches, bobs or shakes. It is opaque and drawn first, so it hides enamel
  pixels. Its colours carry over the exterior's deep-blue hull, side pods and floss spools. The
  pilot never sees the exterior hull.
- **The dash.**
  - The zone bar and the goal line (the existing `WorldPanel` / `panelModel`) sit on a panel
    0.83 m from the eye, 19.7° below the horizon, turned to face the eye.
  - Beside it are gauges with no text: Surge, floss ready, the city's own meter (acid clock,
    countdown) and a small flat map.
  - Text appears only on the dash. Latin cap height is at least 14 mm and CJK at least 18 mm as seen from 0.75 m, with
    mipmaps and anisotropy on, and long strings wrap to two lines.
- **Lighting.** The existing headlamp from the probe acts as your own headlights. A `cockpitLook`
  sits beside `tableLook`, with depth cue starting about 25 m out.
- **Three readable distances.**
  - Under the nose, plaque has a ragged edge that visibly retreats under the brush.
  - A few metres ahead, colonies are glowing rings about 2 m across, germs are knee-high critters
    with readable silhouettes, and domes are greenhouse-size shells that open along the floss cut.
  - At the horizon, the skyline is built out from each vector piece into boxes in two depth rows,
    about 3× scale, standing 25–40° high. Landmarks stay on their authored side, and the
    per-district window lights still come on as you clean. Toronto's tower lets you find north.
- **Street detail.**
  - A world-space noise edge and a fine normal on the plaque threshold.
  - Enamel grain, and a roughness difference between film and clean enamel.
  - One `InstancedMesh` of low plaque mounds on dirty cells within 12 m (capped, one draw call),
    which pop through `bursts.ts` when scrubbed.
  - All of it is done **Quest-side first**: the presenter replaces marked anchor lines in
    `fragmentShader` on both `EnamelBiophysicsMaterial` shader materials, and a vitest check fails if
    any anchor is missing, so a later web shader edit cannot silently drop the street detail. An edit to the shared shader is a last resort, and only
    with a stop-and-explain and a rendered proof that the web output is unchanged.

## 2. Movement and comfort

The owner asked for the most immersive experience, so the defaults lean immersive. Every comfort
option is one setting away and can be tried while parked.

| Item | Default | Options |
| --- | --- | --- |
| Movement | Smooth; the cab frame is the rest frame | Table drive (no view motion) |
| Speed | **Gentle 3.5 m/s** until the player picks Cruise 4.5 m/s in Settings (the default since 2026-12-17; it was Cruise); hold left grip for **Full 9.2 m/s** (the sim's speed) | Gentle 3.5 m/s (germs move 2.8, and scrub needs >1.5 even in an acid pool at ×0.70); Always Full; Full toggles on a grip press (Q6, one-handed and small-handed play) |
| Start / stop | 0.2 s ramp up (scales the stick magnitude), stop within 0.1 s, no coasting | Instant |
| Turning | **Snap 30°** on the right stick; the cab never turns by itself | 45° snap; smooth 60°/s |
| Glass | **Canopy** (full view past the cab), medium vignette while moving, tighter at Full | Porthole (fixed 45° glass, still world outside); vignette off/strong |
| Height | Low-passed for smoothness with a **hard floor**: the eye is never less than 0.8 m above the terrain under the seat (no fixed rate cap; Aurora's hills rise ~3–6 m/s). Never pitches. Tested over every cartridge's hills at Full. Q4 decides whether steep climbs need an automatic slow-down computed from the hills. | none |
| Floss Zip | 0.25 s tunnel with the view closed to a porthole; same cab heading after | Blink (Reduce Motion uses this) |
| Knock-back | The cab slides with a vignette pulse; blink if over 1.5 m | Always blink |
| Tight spaces | Full is capped to Cruise in narrow passages, with separate enter and exit distances (no pulsing) | none |
| Lean-out | Leaning more than 0.4 m out of the seat fades the view | none |
| Passthrough | In the cab, Porthole only (the real room is the rest frame) | none |

Notes:
- Reduce Motion opens at the table.
- An automatic per-city check runs each city's timed mechanics at Gentle, Cruise and Full (including
  "sweep speed stays above 1.5 in an acid pool and along walls"), with the real strafe and
  narrow-passage caps (Tokyo's acid clock, Pulp Rescue's 90 s). A failure names the route or
  encounter for review. Full speed stays the player's explicit choice (grip or Always Full); no
  city silently changes its starting speed.
- Expect a Moderate comfort rating. Re-check Meta's current guidance and rating rules at Q10.
- If testers fail at Cruise, Gentle becomes the default before the cockpit loses its place.

**Seat pivot and units.** Rig scale = 1 / `CAB_METRES_PER_UNIT` (1.25 at 0.8). Physical speeds,
reach and clearance convert through it. Snap turns pivot around the calibrated seat, once per flick.
Cab travel follows the *interpolated* probe position, so the view never steps at the sim rate. A
seated player who recenters off-origin, leans, looks sideways and snaps keeps the lean and does not
orbit the room origin.

## 3. Controls

The cab's yaw belongs to the player, and the sim's `probeFacingRad` belongs to the brush boom. The
boom swings toward the sim's working direction while the cab stays where you turned it. This needs
no sim change.

| Control | Action |
| --- | --- |
| Left stick | Drive relative to the cab heading (`mapStick` with the cab forward); sideways at 60% |
| Right stick | Snap turn |
| Left grip (held) | Full speed |
| Right trigger (held) | Scrub; bristle motion, contact sound, haptics scaled by plaque removed |
| A | Floss Zip: smart aim by default (`aimWorldPos = null`). In Q3a the reticle shows only for controller-aimed zips, built on the exported `tryStartCapillaryZip`. A smart-aim reticle needs the sim's full decision (travel-heading fallback, crystal and bridge priority), which is private (`findSmartFlossDirection`); it comes in Q6 through a small reviewed read-only accessor on `WorldSession`, never a copy in `src/quest/`. Either way, pressing A does what the marker showed. Deliberate pointing within 6 m uses the first visible street hit, not the table's infinite plane, so it never aims through a crown or wall. At rest, the same ray turns the boom. |
| B | Rinse; Surge when full |
| X or left trigger | Disclose |
| Y | Map room (the table), also during a zip |
| Menu | Pause |

- **Hands:** plain buttons do the work. Drawn gloves on a dash stick and lever mirror your inputs,
  and nothing has to be grabbed. An optional overhead hatch handle that opens the map comes at Q6.
- **Controllers only:** the session does not ask for `hand-tracking` (hands get play at Q7). If the
  player puts the controllers down and the headset switches to hands, the run pauses at once with
  held input let go; after about 1 s the dash or table panel says "Pick up your controllers". A
  controller's return (`inputsourceschange`) resumes once every held control is back at rest.

## 4. The table is the map room

- A city starts **parked in the cab** at the cartridge start, with the first colony visible through
  the glass.
- Pressing Y (or later the hatch handle) does three things:
  - fades for 150 ms;
  - clears held input and requires every control (stick, triggers, grip, snap) to return to
    neutral before it acts in the new view, both into the table and back into the cab;
  - moves the rig to the built table pose (`fitTable`, `applyRigPose`), on the **same live run**
    (same session, rescue clock, zip in progress, awards and save).
- The table stays a full way to play, with the Q2 head-to-board steering.
- Pressing Y again restores the saved cab heading at HYDRA-1's current position, and driving waits
  for a neutral stick.
- The sim keeps running in both views. Pause is separate.
- The flat dash map (the grid drawn small at 4 Hz, with a heading arrow and zone outlines) answers
  "where is the dirt" without leaving the seat.

## 5. What survives and what changes

- **Survives:** `QuestStage` (city at identity), `loop.ts`, `run.ts`, `save.ts`, press latching and
  pause, `aim.ts`, `mapStick`, the panel drawing, `fitTable` and the table, the made world, IWER
  and the smoke script.
- **Changes:**
  - `rig.ts` gains a cab pose: scale 1, follows the probe in x/z, smoothed y, player yaw.
  - Input gains the cab forward, snap turn, grip, Y and the speed ramp.
  - The panel moves to the dash (the table keeps its yawing panel).
  - `cockpitLook` is added.
  - Near clip is 5 cm in the cab.
  - Culling is **on in the cab, off at the table**, toggled on the Y switch (Q3b, with the table
    round trip in the browser script).

## 6. Slice order (replaces Q3–Q10 in plan §4)

| # | Slice | Where |
| --- | --- | --- |
| Q3a | **Cockpit core:** cab pose, cab-relative drive, Cruise/Full and ramp, snap turn, vignette, Canopy and Porthole, **zip and knock-back blink** (cab heading and head tracking kept, reopen at the resolved position; Y mid-zip arrives once in the chosen view), plain cab shell, dash panel and gauges, `cockpitLook`, Y to the table and back on the same run. Tests: rig maths, no roll/pitch, steering while looking sideways, the latch, the neutral-stick return, the table round trip mid-zip, driving Toronto to a seal from inside under IWER. | desk |
| Q3b | **Street look v1:** plaque edge, grain, mounds, entity close-up pass, skyline depth v1 (two rows of boxes; fallback if it stalls: the flat backdrop pushed back and scaled, so Q4 is not blocked), cab culling on / table off, foveation and resolution settings. A rendered check that the web output is unchanged. A no-art city still reads. | desk |
| Q3c | **Session life, minimal:** pause on XR visibility change (no time jump, held input cleared), recenter resets eye height, exit and re-enter keeping the run. | desk |
| Q4 | **Owner's first headset day:** start seated in the Toronto cab; check fit and text while parked; **first, parked: from a natural seated posture you see the bristles touch a dirty patch, hear contact, watch that patch clear, and tell it from an already-clean pass**; drive, snap, zip, seal, go to the table and back; Canopy against Porthole; scale 0.8 / 1.0 / 1.25; Cruise against Full; standing recenter; frame times at street level; storage. Repeat in Tokyo and Aurora. Record comfort after each step. | headset |
| Q5 | **Engine comparison** from the cab seat on a warmed Quest 3S: the same Toronto route, a close-up scrub, a seal and a short flight, in WebXR and Unity URP. Budget 13.9 ms at 72 Hz, about 120 draw calls and 250k triangles. The owner chooses by eye, with the timings shown. | headset |
| Q6 | **Cockpit complete:** zip tunnel (blink is already in Q3a), knock-back, tight-space cap, full skyline extrusion, dash map, hand props and hatch, haptics, every comfort setting, passthrough Porthole, every city. Comfort ladder with 4–6 testers of different ages. | desk + headset |
| Q7 | Practice (brush and floss pick on big teeth). | as planned |
| Q8 | Finale flight and Lookouts (simpler: the cab rig is already at scale 1). | as planned |
| Q9 | All cities, languages (a production language setting), Home, accessibility, VR ↔ passthrough switching, Quest erase. | as planned |
| Q10 | Store package and 10+ listing. | as planned |

If Unity wins at Q5, a reviewed Unity plan replaces Q6–Q10, as before. The review protocol is
unchanged: acceptance checks first, pre-code review, a separate coder, review of the exact diff,
independent QA, then merge to `quest`.

## 7. Risks

- **Motion sickness** is now on the default path. Defences: Cruise with a ramp, snap turn,
  vignette, a fixed cab, no pitch, the table one button away, Porthole, and the Q6 tester ladder.
- **Fill rate on the 3S.** At street level the enamel shader (with its 12-step loop) covers half of
  each eye. Defences: the cab drawn first and opaque, fixed foveation, `uDetail` 0 if needed,
  framebuffer scale 0.9, distance-limited detail, and batched entities. Profile the worst case: a
  disclose with foam and a dome filling both eyes.
- **Small city.** At Full, 64 m is crossed in seven seconds. The skyline and near detail must carry
  the sense of place, hence the 1.25 scale test at Q4.
- **A city with no art.** Gum ridges, the sky, the palette, walls, district markers, colony rings
  and the dash map must be enough to navigate and seal it. The synthetic city is part of every
  cockpit QA.
