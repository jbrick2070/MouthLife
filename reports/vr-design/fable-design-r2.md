# MouthLife for Quest: the cockpit, the practice mouth, every city (round 2)

Independent design, revised 5 December 2026 to the owner's five decisions: a standalone Quest
app with one save and no Sync Codes; every city in the first release and new cities without
bespoke VR work; brushing and flossing as practice on a virtual mouth; practice may earn rewards
in the headset's own save; no Windows PC VR app. This document is complete on its own. No code
and no repository change came with it. **(guess)** marks my own estimate; repository paths are
relative to the repository root; outside facts carry a confidence note.

Sections 1 to 3 and 7 to 11 are the first document's eight sections, revised. Sections 4
(flossing), 5 (the reward loop) and 6 (all cities) are new. Section 10 now holds the first-release
scope and the revised trial.

---

## 1. Summary

**Inside HYDRA-1: "the Canopy".** You sit in your own chair in your own room, and the cockpit
builds round you: a dash, canopy ribs, a pane of glass. The city is seen through the glass at a
scale where its skyline towers over the gum; your real room stays visible outside it, so what
moves is a window, not your whole world. The cabin never turns smoothly, tilts or bobs. It
glides at two steady speeds, turns in snaps and blinks through a Floss Zip. A small live model
of the city sits on the dash; lifting it returns you to the tabletop. It works in every city
from the cartridge alone (section 6).

**The practice mouth.** The Home arch floats at chest height, facing you like a bathroom
mirror. With the Touch controller as the handle you brush it, then floss it, then rinse it, in
the coach's own order and timing: 2:00 brushing, the 0:45 floss step, the rinse
(`src/config/brushCoach.ts`). Plaque comes off where bristles and floss really pass. It is named
Practice everywhere. Nobody brushes real teeth in a headset.

**The loop.** In the standalone app Practice takes the place the 2-Min Brush holds in the other
apps: it makes the Home mouth glassy and pays Fluoride Ions, a stamp, a beacon and an Overdrive
run into the headset's own save, with the existing daily caps, and nothing is ever lost by not
practising (section 5).

**One recommendation.** One WebXR app built from `src/` behind a Quest build setting, with
three scales of one mouth: hand (Home and Practice), table (the cities, the default and the
comfortable listing) and cockpit (the Canopy, chosen on purpose). Ship table, Practice and all
cities first; ship the Canopy with them only if the trial's comfort test passes.

---

## 2. Part 1: inside HYDRA-1

### 2.1 The session, from headset on to the score

1. **Home.** The app opens as a flat panel; "Enter" starts the headset session (WebXR needs
   that press; sure). Home is the arch at chest height in passthrough, with the practice cup,
   the cities as small models, and HYDRA-1 parked on a pad.
2. **Choose a city.** Its board appears on the table. Every city can be played here, never
   riding.
3. **Board HYDRA-1.** Pick the little HYDRA-1 up from the board, or press Ride. One card, once
   per session: "The city will move past your window. Sit down. Lift the little city on the dash
   to come back."
4. **The cockpit builds** round the seated player in about 0.6 s, with the game paused: no
   fly-in or shrink through the player's eyes. The glass switches on with HYDRA-1 at the city's
   `probeSpawn`, the cabin facing its `probeSpawnFacingRad`. On a first ride the glass starts
   as the Porthole and a card offers "Wider" or "Keep it here"; no questions about feeling ill.
5. **The zones.** Nothing moves until the player pushes the stick. Near a gap a bracket lights
   round its mouth (`ZIP_PROMPT_RADIUS`) and the trigger blinks HYDRA-1 through. When the Surge
   tube fills, one press sends the turquoise wave out. A sealed zone is a natural rest; the ride
   never stops to ask anything.
6. **The finale.** Sealing the last zone parks HYDRA-1; the glass blinks once and the cabin
   faces north, toward the skyline. The 30-second show plays in front of the parked cockpit,
   with Skip after 1.5 s as everywhere. The score follows as a panel on the dash with Ride
   again, Table and the white Home pill.

### 2.2 Cockpit layout and instruments

Everything is fixed to the cabin, and the cabin to the chair. Sizes are guesses for the trial.

| Where | What |
|---|---|
| Ahead, 0 to 30 degrees below eye level | The glass: the city. Its width is the comfort setting (2.4). |
| A chin window between the feet | The bristles at work: matte film turning to wet gloss |
| Dash centre | **The little city**: a live model of the whole field, always turned to match the city outside, HYDRA-1 as an arrow, and **the zone bar along its skyline edge** (`zoneBarModel` in `src/ui/hudHelpers.ts`). It is the map and the way out: lift it and you are back at the table. |
| Above it | **The goal line**: the single next thing (`computeObjectiveBreadcrumb`); a chevron on the nearest rib points to it |
| Right and rails | **Surge tube** and plunger, glowing when full; **Scan** with its cooldown ring; two **Turn** buttons; the **Glass** switch; Pause |
| Ribs at about 35 and 70 degrees each side, and a top rail | The still frame, always in the corner of the eye |

Changed from round 1: the zone bar now rides on the little city instead of a fixed strip, so it
always lines up with the world whichever way a city runs (section 6).

- **Eye height is high on purpose**: about 3 units above the enamel, like a crane cab over the
  scrubber, at a constant height, so plaque is seen at a readable angle and the ground slides
  past slowly.
- **Helper spots** get a thin column of light, dim while smothered, bright when restored. Zone
  boundaries are a faint line of light. Anything without a cockpit marker of its own gets the
  light column and its tabletop model, so a new kind of thing still shows.
- **The skyline** stands north of the gum (`CitySkylineBackdrop.ts`), tall enough to look up at,
  its lights following each district as today.

### 2.3 Controls

Prompts come from the binding table (`src/engine/controls/controlBindings.ts`, `padGlyphs.ts`),
which needs a Touch controller family. Settings stay device-local (`mouthlife.controls.v1`).

| Action | Touch controllers | Hands | Becomes |
|---|---|---|---|
| Glide | Left stick, relative to the cabin; light push Cruise, full push Full | Pinch and hold; drag from where the pinch began | `moveX`, `moveZ`, rotated by the cabin heading |
| Turn | Right stick: one snap of 45 degrees (30 or 90 in settings) | Poke a Turn button | Cabin heading only |
| Scrub | Automatic while moving; hold-to-scrub is a setting | The same | `scrubHeld` |
| Floss | Point at the enamel, right trigger | Point and pinch with the other hand | `aimWorldPos`, `fireFlossRequested` |
| Surge / Scan | A / B, or the dash buttons | Poke the dash buttons | `fireRinseRequested`, `fireDiscloseRequested` |
| Table | Lift the little city, or hold Y | Lift the little city | Leaves the cockpit |

Haptics: a purr while bristles clean, a snap on Floss, a thud on a bump, a pulse on a seal. Hands
have none, so each has a sound and a dash light. When tracking is lost, held input is released
as `InputManager.releaseAllInput` does on blur, and HYDRA-1 stops. The controller is the better
cockpit input; hands are the better table input.

### 2.4 Comfort design, exactly

1. **The room is the vignette.** The session is passthrough by default. The city is drawn only
   inside the glass; outside it is the player's real, still room, dimmed so the city reads.
   **Porthole** (about 45 degrees wide) is where everyone starts; **Canopy** (about 90 by 60) is
   the intended experience; **Dome** (closed-off VR, with a dark edge vignette while moving) is
   opt-in. A small moving picture in a still surround is a technique from Meta's own comfort
   guidance (`docs/xr-plan.md` [M24]); that a real room beats a black vignette is my expectation
   (guess), and the trial measures it.
2. **A fixed cabin.** No roll, pitch or bob; one height, ignoring the ground's rise and fall.
3. **No smooth turning in the first version.** The cabin holds a heading until the player snaps
   it: the glass closes for 80 ms and opens on the new heading.
4. **Two steady speeds, no easing.** At about 0.35 m to a unit (guess; trial range 0.25 to 0.5)
   a city is about 22 x 11 m, Full (`PROBE_MOVE_SPEED` 9.2) is about 3.2 m/s and Cruise, 0.6 of
   it, about 1.9 m/s. Cruise is a smaller `moveX` / `moveZ`; no rule changes.
5. **Only the player starts motion**, and it stops the instant the stick is released.
6. **Sideways and backward travel, and close quarters** (section 6), narrow the glass one step.
7. **The Floss Zip and knock-back are blinks.** Glass closed in 80 ms, HYDRA-1 arrives, glass
   open in 120 ms: about the sim's own 0.22 s. In passthrough a blink shows the room, not
   blackness. The camera never slides against the player's will.
8. **No camera juice.** The shake, tilt and zoom punch in `SceneManager.ts` exist in no headset
   view.
9. **Frame rate is comfort.** 72 frames a second is the floor; if frames run late the quality
   governor lowers detail, then narrows the glass.
10. **Short, with a way out.** One city per ride. Lifting the little city returns to the table
    with a 200 ms fade, at any moment. Taking the headset off pauses.

**Meta's ratings.** Comfortable, Moderate, Intense; Meta says it judges the default experience
(sure of the names; medium on how optional modes are policed). The default is the still
tabletop: Comfortable. The ride is smooth first-person travel with snap turns: Moderate if it
were the whole app (guess). Nothing is Intense.

**The comfortable fallback** is a ladder, each step one press: Dome, Canopy, Porthole, then the
**pilot's window** (at the table, a small floating screen showing HYDRA-1's view), then the plain
table. With reduced motion on, Ride opens the pilot's window.

### 2.5 What is reused, and what is new

**Reused as it is:** the rules (`src/engine/sim/WorldSession.ts`, `src/engine/surface/`,
`src/engine/scoring/`, `src/config/gameConfig.ts`); every city in `src/worlds/` through the
renderers in `src/engine/render/`; the HUD's logic (`src/ui/hudHelpers.ts`,
`src/config/firstCityCoach.ts`); audio (`src/engine/audio/`); the finale (`src/config/cityFinale.ts`,
`finale3d.ts`, `stardustSim.ts`, `FinaleStage3D.ts`, `FinaleStardustGpu.ts`); the save and
rewards (`src/engine/persistence/SaveSystem.ts`, `HabitBank.ts`); the words (`src/i18n/`).

**The finale from the seat.** `finale3d.ts` has a camera path; a headset's camera belongs to the
player's head. So the show is staged: its world is placed as a stage about 3 m wide, 4 m ahead
(guess), and the camera path is ignored or applied to the stage as slow, small movement. What
`src/ui/CityFinaleOverlay.ts` draws in 2D goes on a panel beside it. The 30 s and 72 s lengths,
cues, songs and Skip do not change. The table uses the same staging.

**New:** an XR presenter beside `SceneManager.ts` (headset camera and frame loop; no post passes,
since I expect `GlowPass.ts` to cost too much at two eyes; guess); the cockpit and its input
adapter; the blink; in-world panels drawn from canvas text, which gives every shipped language
its glyphs; a Touch controller family in the binding table; the Quest build setting (section 7).

---

## 3. Part 2: the toothbrush simulation

### 3.1 The options, briefly

The owner has decided: practice on a virtual mouth, not real teeth with the headset on. For the
record, real brushing in a headset fails on water and paste near the device, a brush in the
mouth with a narrowed view, and tracking (the hand is at the mouth, out of the cameras' view).
A giant mouth to stand in teaches the names of teeth but not technique, and a model jaw held in
the other hand loses the mirror's left and right; both stay as later ideas.

### 3.2 Brushing practice on the Home mouth

**Setting up.** The arch floats about 60 cm ahead at chest height, about 35 cm across, tipped up
20 degrees, facing the player as a mirror would: the model's left on the player's left
(`AGENTS.md` invariant 2; `BrushQuadrant`). Seated or standing; it raises, lowers and resizes.
The elbow stays near the ribs, as at a sink.

**The brush.** Reach into the cup and squeeze the grip: a brush about 25 cm long grows from the
controller, so the hand stays outside the mouth. With hands, a pen-like grip takes it. One line
with a picture the first time: "This is practice. No real toothbrush, toothpaste or water near
the headset."

**What the bristles do.** Each frame the bristle patch is tested against the nearest crown and
which face it touches, using the crown frames the arch already has (`CompanionToothFrame`).

- **Contact** removes film. A crown that turns glassy sings its glass-harp note.
- **Angle.** The gumline band comes off fastest with the bristles about 45 degrees toward the
  gum (a wide window, 25 to 65 degrees; guess). Flat-on still cleans the face of the tooth.
- **Stroke.** Short strokes clean the gumline band at full rate; long sawing strokes leave it.
- **Depth stands in for pressure.** A controller cannot feel force. Pushing past the surface
  splays the bristles, warms the gum to pink and raises a soft buzz; ease off and it clears.
  It is a picture of "gentle", not a measurement.
- **The teaching is on the brush.** Two marks on the brush neck line up at the right angle, and
  a ghost brush (the motion `PacerPropRig.ts` and `brushCamera.ts` already compute) shows the
  stroke where the pacer is. No sentences: the voice stays "One" to "Four" and one word a stage.

**Ways to play.** *Free Brush* has no clock. *Quick Lap* is four corners at 10 s each (guess).
*The Practice Ritual* is the real thing in rehearsal: `evaluateBrushPhase` runs 4 x 30 s (upper
right, upper left, lower left, lower right; outer, chewing, inner), then the Start Flossing
card, the 45-second floss step (section 4), the Start Rinse card and the rinse. The cards wait
for the player and offer Skip, exactly as the other apps do.

**The rinse step** is brief. A small cup is in the hand; tip it over the model and rock the
wrist to send the turquoise rinse cheek to cheek, between the teeth, then a final swish: the
coach's three rinse steps, driven by the tilt-slosh model the phone feeds from its motion sensor,
fed here from the controller's roll. 30 seconds by default (`BRUSH_ALONG_MOUTHWASH_QUICK_SEC`).

**The result.** The arch in twelve parts (four corners by three faces), each as glassy as the
player left it, with the gaps flossed marked between them. One line names the shiniest part and
at most one to try next time. No grade, no percentage, no red. Then: "That was practice. Your
real brush is at the sink."

**Safety.** The mouth is at arm's length. If a controller comes within about 20 cm of the
headset the tool folds away, so nobody mimes on their own teeth. The camera never moves.

**Privacy and tracking.** Nothing leaves the headset. Controller and hand poses are used for
the current frame and not stored. Ordinary passthrough is drawn by the system behind the app,
which receives no pictures (fairly sure). I would not use Meta's passthrough camera access:
nothing here needs pixels, and it would add a camera prompt to an app that collects nothing.
Controller pose in front of the chest is the controllers' best region (sure); a haptic pulse
from a web page works through the gamepad's actuator (fairly sure); hand joints are available in
the Quest browser (fairly sure) but noisier, with no haptic.

---

## 4. Flossing practice

### 4.1 What a headset can honestly teach about flossing

Four things, and the design is built on them: **ease the floss through the tight spot instead
of snapping it down; hug one tooth in a C; slide just under the gum edge; then do the tooth on
the other side of the same gap.** These are the coach's own three steps for every gap (slide in,
lean on one tooth, lean on the other: `flossStepIndex` 0, 1, 2, and `flossGapMotion` in
`src/engine/render/brushCamera.ts`). What it cannot teach is the feel of real floss tension or
how to wind floss round fingers, and it says nothing about them.

### 4.2 The two tools

The apps already have both styles (`FlossToolStyle`: `flossPick`, `stringFloss`).

- **Floss pick (default; one hand).** A Y-shaped bow with a taut strand, the shape
  `PacerPropRig.ts` already draws, grown from the controller like the brush. A pick is rigid, so
  one tracked pose says everything: where the strand is, how it is turned, how deep it is, which
  tooth it leans on. This is the tool controllers do well, and the one-handed option.
- **String floss (two hands).** Pinch with each hand, or hold each trigger: the strand runs
  between the two pinch points. Pinching is the steadiest gesture hand tracking has (fairly
  sure), so this is the natural hands tool. The strand is kept at least 15 cm long so the hands
  do not hide each other from the cameras (guess).

### 4.3 The mouth makes room

At brushing size a gap is under a centimetre wide. When a floss tool is taken, the arch grows to
about twice the size and turns so the gap in play faces the player; for upper teeth it tips, for
back teeth it opens wide. The model moves, slowly, between gaps; the player's view never does.
Under reduced motion it steps.

### 4.4 One gap, step by step

Each of the 13 contacts in an arch (`flossContactTeeth`) has its own small state: the tight
contact point, two side faces with film on them, and a shallow pocket under the gum beside each.

1. **Line up.** Hold the strand across the gap, cheek side to tongue side. Within about a
   centimetre it settles gently into the gap's plane (an assist; it can be turned off). The
   tolerance is wide, about 30 degrees either way (guess), wider for hands.
2. **Ease through.** The contact point resists. A small back-and-forth along the strand, the
   gentle saw the coach's own animation shows, lets it slip through with a soft click and a
   haptic tick. Pushing straight down fast "snaps" it: the gum flinches pink with a soft thump,
   and it clears in a second. Nothing is lost.
3. **Hug in a C.** Move the strand toward one tooth. The virtual strand bends round that tooth's
   side into a C; with the pick, whose strand cannot really wrap, the lean does the same job and
   the picture shows the wrap. Two or three strokes up and down clear that side face.
4. **Under the gum edge.** Still hugging, slide down until the strand dips just under the gum:
   the collar glows softly and a thin band of film there clears. Too deep or too fast and the
   gum blushes and the buzz rises; ease off.
5. **The other tooth.** Lean the other way: the same C, strokes and dip on the neighbour.
6. **Lift out** with the same gentle saw. The gap chimes, one note of a rising scale per gap, and
   keeps a small glint.

The marks of "right" are on the tool, as with the brush: the strand turns from white to
turquoise while it is hugging a tooth, and a ghost pick shows the next move at the next gap.

### 4.5 Following the coach's order and clock

- **Free Floss** has no clock: any gap, in any order, at the player's pace. This is where the
  full six steps are learned.
- **In the Practice Ritual** the floss step is the coach's own: 45 seconds, upper arch then
  lower, 13 contacts each, counted from the player's right as the mirror shows it
  (`evaluateBrushPhase` with stage `flossBonus`). That is about 1.7 seconds a gap, which is the
  pace of a guide, not of careful hands at this scale. So in the ritual the ghost pick leads and
  a gap counts when the strand has passed the contact and touched either side. Nobody is marked
  down for not finishing the C at speed. The spoken word is only "Floss", then "Rinse".
- A player who wants to floss every gap fully inside the ritual can turn on **Take your time**:
  the floss step then waits at each gap for the player, and the 45 seconds is shown as a guide
  only. Rewards are the same either way (section 5).

### 4.6 What controllers and hands can really do

| | Touch controller | Hands |
|---|---|---|
| Pick: position, turn, depth, lean | Good; millimetres and a few degrees (sure) | Usable; orientation jitters, so tolerances widen and the settle-in assist matters |
| Sensing the gentle saw | Good, from the pose's small reversals | Fair (guess) |
| String floss between two points | Works with two controllers | The natural fit; fails when one hand hides the other |
| Feeling the contact give | A haptic tick | None; sound and the strand's colour carry it |
| Real floss tension, finger winding | Cannot be sensed | Cannot be sensed |

If the trial shows hands cannot hold the pick steadily enough, hands get string floss only.

---

## 5. The practice reward loop in the standalone save

**The principle.** The headset has one save and no link to anything else, so the question is
only what is fair and pleasant inside this app. In the other apps the 2-Min Brush is the heart
of the economy ("Brushing is the main way to earn Fluoride Ions", `gameConfig.ts`). In the Quest
app **the Practice Ritual sits in that seat**, with the same sums and the same caps, and is
called Practice in every word the player sees.

**What a finished Practice Ritual earns** (the existing `HabitBank` rules, unchanged):

| Earned | Amount | What it does in the city game |
|---|---|---|
| Fluoride Ions | 50 for brushing; x1.5 with floss or rinse; x2 with both (`brushAlongIons`) | Buys upgrades |
| A Practice Stamp | One (the save's `totalBrushStamps`) | Upgrades unlock at 3, 6, 10 and 15 |
| A supply beacon | One, up to `MAX_SUPPLY_BEACONS` | Waits in the next city; collecting it adds half a Surge |
| An Overdrive run | One, up to `MAX_OVERDRIVE_RUNS` | The next city starts with a full Surge tube |
| A glassy Home mouth | Smoothness and shields to full | The mouth then banks idle ions while it stays glassy, as today |

- **Daily caps, as today:** the first two a day pay in full; the third to fifth pay a 5-ion
  tip; after that Practice is still there to play and pays nothing. Nothing grows by grinding.
- **Free Brush, Free Floss and Quick Lap** pay nothing. They are toys, and the way to learn.
- **What counts as finished.** The stage ran to its end (the existing 2-second grace) and the
  tool touched teeth in most of it (guess: 8 of the 12 brushing parts; half the gaps for the
  floss bonus). A ritual left early, or run with the brush idle, is the existing "good try":
  the small tip, no stamp, and the day's full rewards still free for later.
- **Technique never changes the pay.** Angle, stroke, the C and the gum edge change only what
  the player sees and hears: a glassier finish, the notes, and up to three five-point stars on
  the result. Paying for technique would turn a gentle tutor into a judge.

**How it connects to the cities.**

- The upgrades are the practice, in game form. "45° Angled Bristles" is the tilt just practised;
  "Wide C-Shape Ribbon Floss" is the C; "Spit Buffer + Fluoride Boost" is the rinse
  (`src/config/upgrades.ts`). When one unlocks, its card shows on the practice mouth with the
  tool in hand.
- The loop in one line on Home: practise, and HYDRA-1 leaves with a full Surge tube.
- A city pays its own ions by score (`DIVE_MIN_IONS` to `DIVE_MAX_IONS`), and every upgrade also
  unlocks by clearing a city or by ions. So a player who never practises can finish the whole
  game; Practice is the quick lane, never a gate.

**Why it does not become a chore.**

- No streaks, no counters of missed days, no reminders or notifications from the Quest app.
- The Home mouth cools to matte morning film over hours and stops at the existing floor
  (`STASIS_FLOOR_SMOOTHNESS`, with no shield loss while away). It invites; it never scolds.
- The full ritual is under four minutes, twice a day at most for full pay.

**Honest naming.** The row on Home reads "Practice: Brush, Floss, Rinse". The stamp is a
Practice Stamp. No card says "you brushed". The app makes no health claim and writes no health
record; there is none on the headset to write.

---

## 6. All cities, and adding new ones

### 6.1 The rule: everything comes from the cartridge

A city gives the tabletop and the cockpit all they need through what `AGENTS.md` invariant 9
already requires. Nothing is authored for VR.

| VR needs | Taken from |
|---|---|
| Where the ride starts and which way the cabin faces | `probeSpawn`, `probeSpawnFacingRad` (default east) |
| Which way a gap runs, and where a zip lands | Each alley's two endpoints; the sim's own zip |
| Where the view is tight | `wallBoxes`, measured once at load |
| Zones, the zone bar, skyline lights | `districts`, listed west to east |
| The skyline, sign and finale | `src/config/skylines/<hostId>.txt` with its `@emblem` and `@finale` |
| The board on the table | `worldWidth` x `worldDepth`; the player sits at the south edge, as today's camera does |

### 6.2 What the cockpit does in tight or unusual layouts

- **Facing.** The cabin starts on the city's heading and after that turns only when the player
  snaps it. Because the little city and its zone bar turn with the world, a city that runs west
  or north reads correctly without a special case.
- **Gaps across the heading.** A zip is a blink, so its direction never moves the view. When a
  gap's axis is more than 45 degrees off the cabin heading, the chevron on the nearest rib
  points at it; one snap faces it. The cabin never turns by itself.
- **Close quarters.** At load, every walkable spot gets an openness number from the distance to
  the nearest walls. Where walls are close on two sides, the glass narrows one step and (a
  setting, on by default) the stick gives Cruise only. Near walls fade to an outline within two
  units of the cab so nothing fills the glass at arm's length.
- **Timed stages.** The 90-second Pulp Rescue is offered at the table only in the first release:
  a countdown pushes players to rush, and rushing is the wrong thing to invite in a moving cab
  (my choice; a setting could open it later).

### 6.3 The current cities

| City | Layout | Tabletop | Cockpit |
|---|---|---|---|
| **Toronto** (`plaqueCityCartridge.ts`) | Runs west to east; east-west gaps through one contact wall | As designed; the teaching city, first-city coach | Starts facing east; gaps lie ahead; skyline on the left |
| **New Orleans** (`crescentSulcusCartridge.ts`) | Starts in the east facing west; three rooms through staggered walls; tender gumline | The same board, started from the right | Starts facing west; skyline on the right. Scrub is automatic only while moving, which is also the gentle way this city asks for; gum soreness shows as a warm glow in the chin window |
| **Tokyo** (`neonAcidClockCartridge.ts`) | One east-west wall with three north-south gaps; starts mid-field facing north; the acid clock | The wall runs across the board; the acid clock shows on the board's edge panel | Starts facing north at the centre gap, skyline dead ahead: the best first view of any city. Zips go straight ahead. The acid clock is a dash light |
| **Accra** (`fluorapatiteCoastCartridge.ts`) | A shore wall with a lagoon behind, a jetty, three gaps joined in a loop; acid basins | Whole loop visible at once | Starts facing east, south of the shore wall; the two shore gaps are to the left, so the chevron and one snap are used here; basins read as tinted pools |
| **Station Aurora** (`orbitalBiofilmDomeCartridge.ts`) | A ring round a walled core entered by two north-south gaps; slime domes | The ring and core read at a glance | Starts facing west on the north side. The core is close quarters: narrower glass, Cruise. Domes stand tall beside the cab |
| **Pulp Rescue** (`pulpRescueCartridge.ts`) | One 32 x 32 molar, 90 seconds | A half-width board | Table only in the first release |

The finale is the same 30-second show in every city, staged the same way; the fifth city's
72-second ending uses the same stage.

### 6.4 Adding a new city

A new city that passes today's rules works in VR as it is: the 64 x 32 world, zones west to
east, everything reachable (`tests/multiCityCartridges.test.ts`), a skyline file. I would add
one automatic check, in the spirit of `scripts/stage-map.ts`, and no new authoring:

- the start has a few clear units ahead along its heading, so a ride does not open on a wall;
- the share of the field that is close quarters is printed, so the owner sees a cramped city
  before building it;
- every kind of thing in the city has a tabletop model (the cockpit falls back to it).

A city that brings a new mechanic needs its rule in both sims, as today; in VR it needs nothing
until someone wants a nicer cockpit marker.

---

## 7. How the parts fit, and the standalone app

**Three scales of one mouth.** Hand: the Home arch, Home and Practice, still camera. Table: a
city on your table, the default for play, still camera. Cockpit: the same city through HYDRA-1's
glass, chosen on purpose.

- **Home** is the arch, with the practice cup, the cities as small models, the upgrade shelf and
  the Starlight Sparkle above with its stardust.
- **Table to cockpit and back** is a pause, a fade and a resume of the same `WorldSession`. A
  first-ever session starts at the table.
- **One app, one save.** The Quest app is the web code built with a Quest setting, at its own
  address, so its save is its own even on a headset that has also opened the web edition. The
  setting removes Sync Codes, the watch link, reminders and the sink-side 2-Min Brush, and puts
  Practice in the brush's place. The rules, cities, finale, upgrades and words are the shared
  code, so fixes arrive in every edition together.
- **Kept from the other apps:** the cities and rescue, Home's companion mouth and treats,
  upgrades, history notes, the Starlight Sparkle and ending, every shipped language.
  **Left out:** Sync Codes, Apple Health, widgets, watches, reminders, and (decision 5) any
  Windows PC VR build.
- **Vision Pro later** stays native, with the same three scales and its own save unless the
  owner decides otherwise then.

---

## 8. Accessibility

- **Seated** is the designed posture everywhere; the arch and the board raise, tilt and resize.
- **One hand.** Cockpit: a one-hand layout (stick glides; trigger flosses with the sim's own
  auto-aim; Surge fires itself when full through `surgeAutoFireReady`). Brushing and the floss
  pick are one-handed; string floss is the only two-handed thing and is never required. Left or
  right hand is a setting.
- **Low vision.** A high-contrast theme and large text; plaque told apart by matte against
  gloss as well as colour; the floss's "hugging" state is a change of thickness as well as
  colour; a sound cue with every chevron.
- **Hearing.** Every earcon has a light or a mark; the spoken numbers and stage words show as
  large text on the mouth; haptics carry scrub, the floss tick and seals.
- **Reduced motion.** Ride opens the pilot's window; the practice mouth steps instead of
  turning; the finale fades as on every edition; stardust holds still.
- **Languages.** Every language the app ships, from the first build.
- **Ages.** One design for everyone; the gentle comfort defaults apply to every player. Meta's
  age category is asked for because a Mixed Ages app must ask; nothing else is done with it.

---

## 9. Risks and unknowns, and how the trial tests each

| # | Risk or unknown | How the trial tests it |
|---|---|---|
| 1 | The Canopy still makes people queasy | Comfort ladder: each tester rides about 4 minutes at Porthole, Canopy and Dome, giving a 0 to 10 discomfort number each minute. **Pass:** at Canopy most end at 2 or under and none above 4 (guess). |
| 2 | The real-room surround is no better than a dark one; blinks annoy | Same session: both surrounds; count blinks and ask. |
| 3 | The cockpit rules fail in an unusual city | Ride Tokyo (start facing north, gaps ahead) and Station Aurora's core (close quarters) as well as Toronto. |
| 4 | 72 frames a second, in the heaviest city, from the seat | Profile every city on the board and the heaviest in all three glass widths, on both headsets, after a 15-minute warm-up. |
| 5 | Controller-as-brush reads angle and stroke too poorly | One quadrant with the rules on: the gumline band should clear when, and only when, testers tilt. |
| 6 | Flossing is too fine for the tracking | Three gaps (front, premolar, back molar) with the pick on a controller, the pick in a hand, and string floss with two hands. Count snaps, misses and tracking drop-outs; ask which tool each tester would keep. |
| 7 | 45 seconds for 26 gaps feels like failing | Run the timed floss step with the ghost leading, then with Take your time; ask which should be the default. |
| 8 | Practice becomes a chore, or is taken for a real brush | After two days with the reward loop on, ask testers why they practised, and "did that count as brushing your teeth?" Everyone should say no. |
| 9 | The save is lost on an update or a browser clean-up | Install, play, update the package, restart with Wi-Fi off; check the save each time. Find out what an uninstall removes. |
| 10 | The staged finale loses force | Ten seconds of the show from table and cockpit, frame rate measured. |
| 11 | Meta lists the app Moderate because of the ride; or queries rewards for "practice" as a health claim | Not testable on a device. Read the submission form and ask Meta's developer support in writing. |
| 12 | Tracking loss leaves HYDRA-1 gliding or a tool stuck in a gap | Cover the controller, hide a hand, take the headset off: everything lets go at once. |
| 13 | Quest 3S differences | Repeat rows 1, 4 and 6 briefly on the 3S. |

---

## 10. First-release scope, and the revised two-week trial

### 10.1 First release

In:

- A standalone Horizon Store app from `src/`, with one on-headset save. Quest 3 and 3S, 72
  frames a second, starts offline after the first run.
- Home: the companion arch, treats, upgrades, history notes, the Starlight Sparkle.
- All five cities and Pulp Rescue on the tabletop, by controller and by hand; the 30-second
  finale in each and the 72-second ending.
- Practice: Free Brush, Quick Lap, Free Floss (pick; string floss if the trial likes it) and the
  Practice Ritual with its rinse; the reward loop of section 5.
- The pilot's window.
- The Canopy in every city, **if** risk 1 passes; otherwise in the next release.
- Every shipped language; the accessibility settings of section 8.

Out: Sync Codes and any link to other apps; the sink-side 2-Min Brush; Health, watches, widgets,
reminders; the Dome if only it misses frame rate; the Pulp Rescue in the cockpit; a giant
walk-in mouth; playing together; Windows PC VR.

### 10.2 The two-week trial, revised

| When | Build | Measure |
|---|---|---|
| Day 0 | Unbox; developer mode (needs the owner's Meta developer account; fairly sure); browser inspection over USB; a performance overlay | It runs |
| Days 1 to 2 | The Quest build setting at its own address; passthrough; a placed board; recentre and exit; one text panel in Japanese, Korean and Chinese | Enter, place, exit, re-enter; the save is separate from the web edition's; text is sharp |
| Days 3 to 5 | Controller, then hand, on `WorldSession` at the table. Load **all five cities and the rescue**. The pilot's window | Precision, reach, fatigue; frame rate in each city (risk 4). **Gate at the end of day 5:** 72 frames a second on the 3S in the heaviest city after one tuning pass, with a fifth of the frame time spare (guess) |
| Day 6 | **Gate passed:** the Canopy in Toronto, Tokyo and Station Aurora, and the comfort ladder | Risks 1 to 3 |
| Day 7 | The practice mouth: one brushing quadrant; three floss gaps with all three tool set-ups; the rinse cup | Risks 5 to 7 |
| Day 8 | The reward loop end to end (a ritual, then a city starting in Overdrive); ten seconds of staged finale; 3S repeats | Risks 8, 10, 12, 13 |
| Days 9 to 10 | Package as a store PWA on a test channel; cold start with Wi-Fi off; update over an existing save; the age-category call; the comfort-rating step of the form | Risks 9 and 11 |

If the day-5 gate fails, days 6 to 8 are the Godot comparison of
`docs/xr-implementation-plan.md` as written, and the cockpit and practice probes wait.

Test comfort and practice with four to six people, at least one who gets car-sick, and the same
one-number question every time.

---

## 11. Questions for the owner (still open)

1. **Is "inside HYDRA-1" met by a cockpit whose glass is a window in your real room by default,
   with the closed dome as a setting?** My answer: yes; decide on day 6 with the headset on.
2. **If Meta would list the app as Moderate because of the ride, does the ride stay in the store
   build?** It matters more now that this is its own listing. My answer: hold the ride back one
   release in that case.
3. **May the trial skip the Godot comparison if the web build passes the day-5 gate?** My
   answer: yes.
4. **Should Practice pay exactly what the 2-Min Brush pays in the other apps** (50 ions, x1.5,
   x2, a stamp, a beacon, an Overdrive run, two full a day)? My answer: yes, the same sums, so
   the game's balance needs no second tuning.
5. **The stamp's name on the headset:** "Practice Stamp"? And is the closing line "Your real
   brush is at the sink" wanted, now that the app stands alone? My answer: yes to both.
6. **In the ritual, is the floss step timed with the ghost leading (the default I propose), or
   Take your time?** My answer: timed by default, decided after risk 7.
7. **Is a save that can be lost with an uninstall acceptable,** given no Sync Codes? If not,
   should the app offer a backup file kept on the headset? My answer: find out on day 9 what is
   lost, then decide.
8. **Pulp Rescue at the table only** in the first release? My answer: yes.
9. **Who tests?** Will you arrange four to six people of different ages, with their or their
   family's agreement, and a Quest 3S to borrow or buy?

---

## Outside sources

Meta's comfort ratings (https://www.meta.com/help/quest/331713305046406/) and passthrough camera
pages were checked on 5 December 2026 for round 1. Tags such as [M24] are the repository's own
research in `docs/xr-plan.md`, whose source list is missing; I repeat them unchecked. No new web
research was done for round 2: that pinching is hand tracking's steadiest gesture, and how a
store PWA keeps its save, are from general knowledge and are trial items.
