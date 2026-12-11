# MouthLife Quest, round 4: cockpit first (Fable)

Grounded in `/private/tmp/mouthlife-quest` (branch `quest`). Facts the design rests on:

- A city is **64 × 32 cartridge units** (Pulp Rescue 32 × 32); the plaque grid is 0.25-unit cells,
  so 256 × 128 cells (`src/config/gameConfig.ts` `CELL_SIZE`, `src/worlds/*Cartridge.ts`).
- HYDRA-1 is a circle of radius 0.65, moves at 9.2 units/s with **no inertia**, and faces wherever
  it moves; a Floss Zip runs at 16.6 units/s over about 4 units (`WorldSession.ts` 437–493,
  `PROBE_RADIUS`, `PROBE_MOVE_SPEED`, `FLOSS_LENGTH`).
- The table view is a rig scaled about 58× (`rig.ts` `fitTable`, `DRAWN_ACROSS_M = 1.1`).

## 1. The cockpit experience

**Scale: one cartridge unit is one metre. Rig scale 1.** HYDRA-1 becomes a 1.3 m single-seat pod,
the city a 64 × 32 m town square of enamel, walls pass 0.65 m from your shoulder, the brush sweeps a
1.75 m arc off the nose. Eye height is **1.1 m above the enamel**, set on entry and on recenter by
offsetting the rig (so seated and standing players get the same view). Keep the scale as one
constant, `CAB_UNITS_PER_METRE`; the owner compares 1.0 with 0.75 (bigger city, a third more
flow, coarser cells) on headset day. I expect 1.0 to win.

**What you see.**
- **The cab:** a low dash, two thin front pillars, a roof ring and the nose with the brush boom.
  It fills the lower 35% of the view, never rolls, pitches, bobs or shakes, and is drawn first so it
  hides enamel pixels behind it.
- **The dash:** the existing zone bar and goal line (`panel/WorldPanel.ts`, `panelModel.ts`) on a
  panel 0.75 m from the eye, 20° below the horizon. Beside it, text-free gauges: Surge meter, floss
  ready lamp, the city's own meter (acid clock, gum tenderness) and a small flat map.
- **Headlights:** `headlampFor` in `stage/tableLook.ts` already places the lamp ahead of the probe;
  from inside, it is your own headlamp on the street. Keep it. Add a `cockpitLook` beside
  `tableLook`: depth cue starting about 25 m out so the far side of the city fades into night.
- **The skyline:** `CitySkylineBackdrop` is a flat tilted plane on the north edge. From 30 m it is a
  billboard. Build boxes automatically from each vector piece (`skylinePieceSpanY`), in two depth
  rows pushed back and scaled about 3× so it stands 25–40° high, keeping the per-district light
  steps so windows switch on above you as you clean. Gum ridges (the gingiva material) and the
  starry sky close the other three sides.

**Street detail (the ground must not be a blur).** Bilinear 25 cm texels at 1.1 m look like fog.
1. **Crisp plaque edges:** one gated uniform, `uStreetDetail` (default 0, web output unchanged, as
   `uDetail` already tiers the shader), adds world-space noise to the plaque threshold and a fine
   normal, so plaque has an organic 2–5 cm edge.
2. **Plaque you can hit:** one `InstancedMesh` of low mounds on dirty cells within 12 m of the cab
   (cap 1,500, one draw call), height from the grid value; they pop through `stage/bursts.ts` when
   scrubbed.
3. **Entities at street scale:** germs are beach-ball critters at knee height, colonies are glowing
   rings two metres across, saliva springs are fountains, biofilm domes are greenhouse-size. The
   `EntityBatchRenderer` models need a close-up check, not new systems.
4. Tooth seams (`toothSeams.ts`) and wall ridges give the near parallax that makes speed read.

**Thrill.** Foam off the brush on your nose with controller haptics scaled by plaque removed; germs
scatter and pop against the glass; the Surge wave rolls away down the streets lighting them; the
Floss Zip fires you through a gap between two teeth; a seal sweeps a shining floor under you while
the district's windows come on overhead.

## 2. Comfort

Meta's guidance, as I know it (re-check the current pages at Q10): the player starts all motion,
constant speed beats acceleration, no rotation the player did not ask for, a stable frame helps,
frame rate must hold, and options for snap turn and vignette are expected. A cockpit with smooth
driving will most likely carry a **Moderate** comfort rating; the table alone would be Comfortable.

| Item | Default | Options |
| --- | --- | --- |
| Movement | Smooth, cab frame as the rest frame | Table drive (no view motion) |
| Speed | **Cruise 6 m/s**; hold left grip for **Full 9.2 m/s** | Always Full; Gentle 4.5 m/s |
| Start and stop | 0.2 s ramp up, stop within 0.1 s (ramp the stick magnitude; the sim has no inertia) | Instant |
| Turning | **Snap 30°** on the right stick; the cab never turns by itself | 45° snap; smooth 60°/s |
| Vignette | On while moving, medium; tighter at Full | Off, strong, Porthole (fixed narrow glass) |
| Height | Follows terrain through a low-pass, at most 0.5 m/s; never pitches | none |
| Floss Zip | 0.25 s tunnel with the view closed to a porthole | Blink (Reduce Motion uses this) |
| Knock-back | Cab slides with it, vignette pulse; blink if over 1.5 m | Always blink |
| Posture | Seated; standing works (same eye height) | none |

A test checks every cartridge's timed mechanics (Tokyo's acid clock) at Cruise; a city that fails
defaults to Full. Leaning more than 0.4 m out of the seat
fades the view, so no one puts their head through a tooth. Passthrough in the cockpit is Porthole
only: the windscreen is a window into the city and the real room is the rest frame.

## 3. Controls in the cockpit

The key separation: **the cab's yaw belongs to the player; HYDRA-1's sim facing belongs to the
brush boom.** The sim turns `probeFacingRad` to the movement direction, so the boom swings round the
hull while the cab stays where you turned it. No sim change.

- **Left stick:** forward and back along the cab's heading, left and right slide sideways at 60%.
  `mapStick(stick, forward)` in `input/mapping.ts` already takes any forward; pass the cab heading
  instead of the head-to-board bearing. `StickSteer`'s latch stays for the table.
- **Right stick:** snap turn. **Left grip:** Full speed.
- **Right trigger:** scrub (held). **B:** rinse, Surge when full. **X or left trigger:** Disclose.
- **A:** Floss Zip. Default is the sim's smart aim (no aim point, as `QuestInput.ts` says), with
  the gap it would take lit by a reticle before you press. Pointing the right controller at the
  street within 6 m overrides it through the existing `aimOnBoard` (`input/aim.ts` works at any rig
  scale). At rest, the same ray turns the boom.
- **Y:** the map. **Menu:** pause.
- **Hands:** plain buttons do the work. The hands are drawn as gloves on a stick and a lever that
  move with your inputs. Do not make players grab a virtual joystick: with nothing to hold, aim
  drifts. One real grab: an overhead hatch handle that also opens the map.

## 4. Where the table fits

The table is the **map room**, and stays a full way to play. Press Y or pull the hatch handle: a
150 ms fade, the rig takes the built table pose (`applyRigPose`, `fitTable`), and you are standing
over the same live run with a marker on HYDRA-1. The Q2 table controls work as built. Press Y again,
or pick up HYDRA-1, to drop back into the cab at its position. The sim keeps running in both; pause
is separate. A city starts in the cab after a three-second look at the table so you know the layout.
The "city grows around you" scale animation waits for the Q6 comfort tests. The dash's flat map (the grid drawn small on a canvas at 4 Hz, with heading
arrow and zone outlines) answers "where is the dirt" without leaving the seat.

## 5. What survives, what changes, slice order

**Unchanged:** `stage/QuestStage.ts` (the city at identity is exactly right), `loop.ts`,
`playClock.ts`, `run.ts`, `save.ts`, `QuestInput`'s press latching and pause, `aim.ts`, `mapStick`,
the panel drawing, `fitTable` and the table, `madeWorld.ts` sky, IWER and the browser script.

**Changes:** `rig.ts` gains a cab pose (scale 1, follows the probe in x and z, smoothed y, player
yaw); input gains cab-relative forward, snap turn, grip and Y; the panel moves to the dash
(`panelYawToward` is table only); `cockpitLook` joins `tableLook`; the near clip plane is set for
scale 1 (5 cm); the never-culled workaround for the scaled rig is not needed in the cab. Plan §1
"City game" and §2 flip: cockpit default, table option.

| # | Slice | Where |
| --- | --- | --- |
| Q3a | **Cockpit core:** cab pose, cab-relative drive, Cruise and Full, snap turn, vignette, plain cab shell, dash panel, `cockpitLook`, Y to the table and back. Tests: no roll or pitch in code, rig maths, steering, drive Toronto to a seal from inside under IWER. | desk |
| Q3b | **Street look v1:** `uStreetDetail`, plaque mounds, entity close-up pass, foveation and resolution settings. Rendered check that web output is unchanged. | desk |
| Q3c | **Session life, minimal:** pause on `visibilitychange`, recenter resets eye height, exit and re-enter. | desk |
| Q4 | **Headset day:** cockpit and table on the Quest 3; scale 1.0 against 0.75; comfort defaults; frame times at street level; storage. | headset |
| Q5 | **Engine comparison** from the cab seat: a Toronto street corner and a short flight, WebXR against Unity URP, on a 3S. | headset |
| Q6 | **Cockpit complete:** zip tunnel and blink, knock-back, tight-space narrowing, extruded skyline, dash map, hand props, haptics, all comfort settings, passthrough Porthole, grow transition, every city; the comfort ladder with testers. | desk + headset |
| Q7–Q10 | Practice, finale flight (simpler now: the rig is already at scale 1 in the cab), all cities and languages, store package. VR and passthrough switching moves to Q9. | as planned |

Review protocol unchanged: acceptance checks first, pre-code review, a separate coder, review of
the exact diff, independent QA, merge.

## 6. Risks

- **Motion sickness.** The largest risk, and now on the default path. Defences: Cruise default,
  snap turn, vignette, fixed cab, no pitch, a table that is always one button away, and the Q6
  ladder with four to six testers of different ages. If testers fail at Cruise, Gentle becomes
  the default before the cockpit loses its place.
- **Fill rate on the 3S.** At street level the enamel shader covers half of each eye and has a
  12-step loop (`EnamelBiophysicsMaterial.ts` line 353). Defences: cab drawn first, fixed
  foveation, `uDetail` 0 if needed, framebuffer scale 0.9. Budget: 120 draw calls, 250k
  triangles, 13.9 ms, measured at Q4.
- **Shared shader edit.** `uStreetDetail` touches shipping web code. It is gated, default off,
  and proven by a rendered comparison; if reviewers refuse, the Quest presenter patches its own
  copy of the material.
- **Text.** Only on the dash, never on the glass. Latin cap height at least 14 mm at 0.75 m,
  Japanese and Chinese at least 18 mm; mipmaps and anisotropy on the canvas texture; gauges carry
  no text.
- **A city with no art.** The skyline builder returns nothing; gum ridges and the starry sky still
  enclose the city, the dash, the map and street detail all come from the grid and the cartridge.
  The automatic per-city check gains the Cruise test and the share of the map that is tight.
- **A small city.** 64 × 32 m is crossed in seven seconds at Full; the skyline and near detail
  must carry the sense of place. Hence the 0.75 test at Q4.
