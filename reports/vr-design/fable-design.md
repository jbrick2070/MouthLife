# MouthLife VR: inside HYDRA-1 and the toothbrush simulation

Independent design, 5 December 2026. No code and no repository change came with it.
**(guess)** marks my own estimate. Repository paths are relative to the repository root. Outside
facts carry a confidence note; the short source list is at the end.

---

## 1. Summary

**Part 1, inside HYDRA-1: "the Canopy".** You sit in your own chair, in your own room, and
HYDRA-1's cockpit builds round you: a dash, a ring of canopy ribs, a pane of glass ahead.
Toronto is seen through the glass, at a scale where the skyline towers over the gum. Your real
room stays visible outside the glass, so what moves is a window, not your whole world. The cabin
never turns smoothly, tilts or bobs; it glides at two steady speeds, turns in snaps, and blinks
through a Floss Zip. A small live model of the city sits on the dash; lifting it returns you to
the tabletop at any moment. A closed dome (full VR) is an option, never the start.

**Part 2, the toothbrush simulation: "Practice on the Home mouth".** The Home arch (14 + 14
crowns) floats at chest height, about six times life size, facing you like a bathroom mirror.
You take a brush from a cup beside it; the Touch controller is the handle. Plaque comes off
where the bristles really pass, faster with the brush tilted to the gumline and moved in small
strokes. A Two-Minute Rehearsal runs the real pacer (same corners, order, earcons and spoken
numbers) and ends with a twelve-part coverage picture. It is practice, said plainly: it never
fills a brushing slot, pays a brushing reward or writes a health record. Nobody brushes real
teeth in a headset.

**One recommendation.** Build both as two more scales of the one mouth the tabletop already
shows: hand scale (Practice on the Home arch), table scale (the city board, still the default
and the comfortable store listing) and cockpit scale (the Canopy), all in the WebXR mode of
`src/` on the same `WorldSession`, save and finale. Ship the table and Practice first; ship the
Canopy with them only if the trial's comfort test passes (section 6). WebXR-first stands: the
Canopy needs passthrough sessions, which the Quest browser has (fairly sure; `docs/xr-plan.md`
[M19]).

---

## 2. Part 1: inside HYDRA-1

### 2.1 The session, from headset on to the score

1. **Open and Home.** MouthLife opens as a flat panel; one "Enter" button starts the headset
   session (WebXR needs that press; sure). Home is the arch at chest height in passthrough, with
   the brush cup (Part 2), the five cities as small models, and HYDRA-1 parked on a pad.
2. **Choose Toronto.** The board appears on the table: the tabletop view of `docs/xr-plan.md`
   section 3. A player can play the whole city here and never ride.
3. **Board HYDRA-1.** Pick the little HYDRA-1 up from the board, or press Ride on the board's
   edge. One card, once per session: "The city will move past your window. Sit down. Lift the
   little city on the dash to come back." Ride, or Not now.
4. **The cockpit builds.** The session pauses; the board fades; dash, ribs and glass fade in
   round the seated player in about 0.6 s. No fly-in or shrink through the player's eyes: a zoom
   the player did not make is a sickness trigger. The glass switches on: Toronto, with HYDRA-1
   at the spawn (`probeSpawn` 7.5, 16) facing east, the way Toronto runs.
5. **First ride only: the glass check**, about 20 seconds. The glass starts as the Porthole; the
   player glides forward; a card offers "Wider" or "Keep it here". No questions about feeling
   ill. The choice is kept on the device.
6. **Zone 1, Front Teeth Terrace.** Nothing moves until the player pushes the stick. Wide sweeps;
   the two gumline bands (`marginBands` at z 5.8 and 26.2) lie left and right as matte strips.
   The first-city coach (`src/config/firstCityCoach.ts`) puts one thing to try on the goal line.
7. **Zone 2, Premolar Gap Alleys.** The contact wall rises ahead with two narrow gaps. Within
   `ZIP_PROMPT_RADIUS` a bracket lights round the gap mouth. Trigger: the glass blinks, and
   HYDRA-1 is on the far side.
8. **Zone 3, First Molar Bowl.** The cross-shaped groove, sugar crystals, the first bumping
   germs. The Surge tube fills, the plunger glows, and one press sends the turquoise wave out.
   Each sealed zone is a natural rest (skyline lights to full, a gold segment on the zone bar),
   but the ride never stops to ask anything.
9. **The finale.** Sealing the last zone parks HYDRA-1; the glass blinks once and the cabin
   faces north, toward the skyline. The 30-second show plays in front of the parked cockpit
   (2.5), with Skip after 1.5 s as everywhere.
10. **The score** is a panel on the dash with Ride again, Table and the white Home pill
    (`.btn-home`, the one sign for the main menu).

A ride is about 5 to 8 minutes (guess; par is 270 s and Cruise is slower).

### 2.2 Cockpit layout and instruments

Everything is fixed to the cabin, and the cabin is fixed to the chair. Sizes are guesses for the
trial to tune.

| Where | What | Fed by |
|---|---|---|
| Ahead, 0 to 30 degrees below eye level, the main glass | Toronto. Aperture is the comfort setting (2.4). | The existing city renderer |
| A chin window between the feet | The bristles at work just ahead: matte film turning to wet gloss | `EnamelBiophysicsMaterial.ts`, `OralSurfaceGrid.ts` |
| Dash centre | **The little city**: a 30 x 15 cm live model of the whole field, always turned to match the city outside, HYDRA-1 as an arrow. It is the map and the way out: lift it and you are back at the table. | The board's own state |
| Dash front lip | **The zone bar**, exactly as in every edition | `zoneBarModel` / `zoneIndexAt` in `src/ui/hudHelpers.ts` |
| Above it | **The goal line**: the single next thing; a chevron on the nearest rib points to it | `computeObjectiveBreadcrumb`, prompts from the live binding table |
| Right of centre | **Surge tube** (0 to 100) and the **Surge plunger**, which glows and pulses when full | `surgeMeter`, `surge:ready` |
| Rails | **Scan** with its cooldown ring, two **Turn** buttons for hands, the **Glass** switch, Pause | `DISCLOSE_COOLDOWN_SEC`; device-local settings |
| Ribs at about 35 and 70 degrees each side, and a top rail | The still frame, always in the corner of the eye | New |

How the city reads from the seat:

- **Eye height is high on purpose**: about 3 units above the enamel, like a crane cab on a mast
  over the scrubber, at a constant height. Plaque is seen at a readable angle, and the ground
  slides past more slowly than from a low seat.
- **Plaque** is the same matte yellow-green film against wet white enamel. Scan matters more
  here than on the table, because a grazing view hides thin film.
- **Helper spots** (`commensalSiteSpawns`) get a thin column of light, dim while smothered and
  bright when restored, so they show over the cusp hills. Springs shimmer, crystals glint,
  beacons turn slowly. **Zones** are a faint line of light on the enamel at x 22 and x 42.
- **The skyline** stands north of the gum (`CitySkylineBackdrop.ts`, `src/config/skylines/toronto.txt`),
  on the player's left while travelling east, tall enough that the CN Tower is looked up at
  (guess: 8 to 10 m apparent height). Its lights follow each district's clean ratio as today.

### 2.3 Controls

Prompts and legends come from the binding table (`src/engine/controls/controlBindings.ts`,
`padGlyphs.ts`), which needs a Touch controller family added. Settings stay device-local
(`mouthlife.controls.v1`).

**Touch controllers**

| Action | Control | Becomes |
|---|---|---|
| Glide | Left stick, relative to the cabin. Light push is Cruise, full push is Full. | `moveX`, `moveZ` after rotating by the cabin heading; magnitude 0.6 or 1.0 |
| Turn | Right stick left or right: one snap of 45 degrees (30 and 90 in settings) | Cabin heading only; the sim does not know |
| Scrub | Automatic while moving, as auto-scrub is on other inputs; a setting gives hold-to-scrub on the left trigger | `scrubHeld` |
| Floss | Point the right controller at the enamel (a reticle shows), right trigger | `aimWorldPos` from the ray's hit on the ground plane, `fireFlossRequested` |
| Surge | A, or push the plunger | `fireRinseRequested` |
| Scan | B, or the Scan button | `fireDiscloseRequested` |
| Table | Lift the little city, or hold Y | Leaves the cockpit |
| Pause | Left menu button | The one pause writer |

Haptics: a purr while bristles clean, a snap on Floss, a thud on a bump, a pulse on a seal.

**Hands.** Glide: pinch and hold with one hand; a small ball appears where the pinch began, and
dragging away from it is the stick (inside the first ring Cruise, past it Full; let go and
HYDRA-1 stops at once). Floss: point with the other hand and pinch. Turn, Surge and Scan: poke
their buttons on the dash. Table: lift the little city.

Hands have no haptics, so every haptic has a sound and a dash light. When tracking is lost,
held input is released as `InputManager.releaseAllInput` does on blur: HYDRA-1 stops. The
controller is the better cockpit input; hands are the better table input. Whether both can be
tracked at once in the Quest browser is not verified (Meta documents it for native apps only),
so the design never needs both.

### 2.4 Comfort design, exactly

1. **The room is the vignette.** By default the session is passthrough. The city is drawn only
   inside the glass; outside it the player sees their real, still room, dimmed by a translucent
   shell so the city reads (guess: 40 to 60% dimming). Three settings:
   - **Porthole**: about 45 degrees wide. Where every player starts.
   - **Canopy**: about 90 by 60 degrees. The intended experience.
   - **Dome**: closed-off VR, the city all round. Opt-in, with a dark edge vignette while moving,
     on by default.

   A small moving picture in a still surround is a technique from Meta's own comfort guidance
   (`docs/xr-plan.md` [M24]). That a real room beats a black vignette is my expectation (guess);
   the trial measures it.
2. **A fixed cabin.** Dash, ribs and rails never move relative to the player: no roll, pitch or
   bob. The cabin rides at one height and ignores the ground's rise and fall
   (`sampleTerrainHeight`).
3. **No smooth turning at all in the first version.** The sim steers along world axes and
   "the camera never turns" (`AGENTS.md` invariant 9). The cabin holds a heading until the
   player snaps it: the glass closes for 80 ms and opens on the new heading. The scrubber head
   under the cabin turns freely, seen in the chin window, not as a turning world.
4. **Two steady speeds, no easing.** At about 0.35 m to a unit (guess; trial range 0.25 to 0.5)
   the city is about 22 x 11 m, Full speed (`PROBE_MOVE_SPEED` 9.2) is about 3.2 m/s and Cruise,
   0.6 of it, about 1.9 m/s. The sim already changes speed in one step, the comfortable way
   (`docs/xr-plan.md` [C1]). Cruise is a smaller `moveX` / `moveZ`; no rule changes.
5. **Only the player starts motion**, and it stops the instant the stick is released.
6. **Sideways and backward travel** narrow the glass one step while they last.
7. **The Floss Zip is a blink.** The glass closes in 80 ms, HYDRA-1 arrives, the glass opens in
   120 ms: about the sim's own 0.22 s. Sound, a haptic snap and a streak on the little city
   carry the speed. In passthrough the blink shows the room, not blackness.
8. **Knock-back** (about one unit in 0.25 s) is the same blink with the boing and a thud; the
   camera never slides against the player's will. If frequent blinks irritate, the trial tries
   showing the slide at Porthole width only.
9. **No camera juice.** The shake, tilt and zoom punch in `SceneManager.ts` exist in no headset
   view; their energy goes to dash lights, sound and haptics.
10. **Frame rate is comfort.** 72 frames a second is the floor. If frames run late, the quality
    governor lowers detail, then narrows the glass a step (a narrower glass draws less; guess).
11. **Short, with a way out.** One city per ride. Lifting the little city or holding Y returns
    to the table with a 200 ms fade, at any moment. Taking the headset off pauses.

**What Meta's ratings would call it.** Meta has three: Comfortable, Moderate, Intense, and says
it judges the default experience (sure of the names; medium on how optional modes are policed).
The app's default is the still tabletop: Comfortable. The Canopy and the Dome are smooth
first-person travel with snap turns: Moderate if they were the whole app (guess). Nothing here
is Intense: no smooth turning, no acceleration, no forced movement. If Meta rated the app by the
ride, the listing would say Moderate (section 8).

**The comfortable fallback** is a ladder, each step one press: Dome, Canopy, Porthole, then the
**pilot's window** (back at the table, with a small floating screen above the board showing
HYDRA-1's view; the idea in `docs/xr-plan.md` section 4), then the plain table. With reduced
motion on, "Ride" opens the pilot's window, and the Porthole is the widest glass offered.

### 2.5 What is reused, and what is new

**Reused as it is**

- The rules: `src/engine/sim/WorldSession.ts` (`step(dt, input)`), `src/engine/surface/`,
  `src/engine/scoring/ScoringEngine.ts`, `src/engine/physics/CollisionSystem.ts`,
  `src/config/gameConfig.ts`. A cockpit run is an ordinary run: same score, save and `ML2:` code.
- The city and skyline: `src/worlds/plaqueCityCartridge.ts`; in `src/engine/render/`,
  `CartridgeMeshBuilder.ts`, `EnamelBiophysicsMaterial.ts`, `EntityBatchRenderer.ts`,
  `OralLighting.ts`, `CitySkylineBackdrop.ts`; `src/config/citySkylineGeometry.ts`.
- The HUD's logic and words: `src/ui/hudHelpers.ts`, `src/config/firstCityCoach.ts`,
  `src/i18n/uiTranslator.ts`.
- Audio: `src/engine/audio/SoundEngine.ts`, `MusicTrackDeck.ts`, `scrubGate.ts` (stereo today;
  it works unchanged in a headset).
- The finale's timeline and maths: `src/config/cityFinale.ts`, `finale3d.ts`, `stardustSim.ts`;
  the renderers `FinaleStage3D.ts` and `FinaleStardustGpu.ts`.
- `src/engine/render/qualityGovernor.ts`, with 72 Hz numbers.

**The finale from the seat.** `finale3d.ts` has a camera path; a headset's camera belongs to the
player's head. So the show is staged, not filmed: the finale's world is placed as a stage about
3 m wide, 4 m ahead, above the skyline (guess), and the camera path is ignored or applied to the
stage as slow, small movement. The host, the face and the fades that `src/ui/CityFinaleOverlay.ts`
draws in 2D go on a panel beside the stage. The 30 s and 72 s lengths, the cues, the songs and
Skip do not change. At liftoff the cockpit does not rise; liftoff is seen on the stage. The
table view needs the same staging, so the work is shared.

**New**

- An XR presenter beside `SceneManager.ts`: the headset's camera and frame loop, and no post
  passes (I expect `GlowPass.ts` and `SunShadowPass.ts` to cost too much at two eyes; glow
  becomes additive sprites) (guess).
- The cockpit itself: dash, ribs, glass aperture, chin window, the little city, the dimming
  shell, light columns, zone lines, the chevron.
- A cockpit input adapter: cabin heading, snap turns, two-speed stick, ray to `aimWorldPos`,
  pinch stick, pokeable buttons, tracking-loss release; and the blink.
- In-world panels for goal line, score and pause. DOM is not shown in a headset session, so
  text is drawn to a canvas and shown as a texture or a WebXR quad layer (fairly sure the Quest
  browser supports layers). Canvas text gives every shipped language its glyphs for free.
- A Touch controller family in the binding table and prompts.

---

## 3. Part 2: the toothbrush simulation

### 3.1 The options weighed

| | A. Practice on a big model mouth | B. Brush your real teeth, headset on | C. A giant mouth you stand in | D. A model jaw held in the other hand |
|---|---|---|---|---|
| **Fun** | Good: plaque really comes off; notes; a shine to chase | Poor: a timer you wear | Wonder, for a minute | Good, a little fiddly |
| **Honest teaching** | Angle, stroke size, coverage, order, how long two minutes is. Not real pressure. | None it can back up: it cannot see the brush | Naming teeth: good. Technique: poor | Good for inner faces; loses the mirror's left and right |
| **Comfort** | Still camera; arm low, as at a sink | Still, but a headset bent over a basin | Reaching overhead tires the arm | Still; needs two hands |
| **Hygiene and safety** | Dry, away from the sink, nothing near the face | Paste, water and spit under a headset both makers say to keep dry; a brush in the mouth with a narrowed view | Needs clear floor | As A |
| **Tracking** | Controller pose at arm's length: what Quest does best | The hand at the mouth, under and behind the cameras; Meta advises against gestures within 10 cm of the headset (`docs/xr-plan.md` [M24]) | Easy | One tracked thing hides the other |
| **Privacy** | Poses only | Would want camera pictures of a face in a bathroom | Poses only | Poses only |
| **Apart from real brushing records** | Easy: plainly a model | Hard: it looks like the real brush | Easy | Easy |
| **Verdict** | **Chosen**, on the Home arch | **No** | Later, a tour for naming teeth | Later, inside A |

Why B stays out: `docs/xr-plan.md` section 3 gives the reasons (water, attention, close-range
distortion, the hand out of view, a mirror that shows a headset) and I agree with each. I add
one: B could only coach by reading camera pictures, the one thing this app should never ask
for.

### 3.2 The chosen design: Practice on the Home mouth

**The idea.** The mouth you practise on is the Home arch, the same companion mouth the phone
shows, at hand scale. One object is Home, the practice model and the place the cities hang from.

**Setting up.** The arch floats about 60 cm ahead at chest height, about 35 cm across, tipped up
20 degrees, facing the player as a mirror would: the model's left side is on the player's left
(`AGENTS.md` invariant 2, never flipped; `BrushQuadrant` in `src/config/brushCoach.ts`). Seated
or standing; it can be raised, lowered and resized. The elbow stays near the ribs, as at a sink.

**The brush.** Reach into the cup and squeeze the grip: a brush about 25 cm long grows from the
controller, so the hand stays outside the mouth and the bristles are easy to see. With hands, a
pen-like grip near the cup takes the brush.
One line, with a picture, the first time: "This is practice. No real toothbrush, toothpaste or
water near the headset."

**What the bristles do.** Each frame the bristle patch is tested against the nearest crown and
which of its faces it touches (outer, chewing, inner), using the crown frames the Home arch
already has (`CompanionToothFrame` in `CartridgeMeshBuilder.ts`).

- **Contact** removes film where the bristles are. A crown that turns glassy sings its
  glass-harp note.
- **Angle.** On outer and inner faces the gumline band comes off fastest with the bristles
  about 45 degrees toward the gum (a wide window, 25 to 65 degrees; guess). Flat-on still cleans
  the face of the tooth. On chewing faces, flat is right.
- **Stroke.** Short strokes clean the gumline band at full rate; long sawing strokes leave it.
- **Depth as a stand-in for pressure.** A controller cannot feel force. Pushing the bristles
  past the surface splays them, warms the gum to pink and raises a soft buzz; ease off and it
  clears in a second. Nothing is lost or scored against the player. It echoes the game's own
  gumline rule (`SULCUS_*` in `gameConfig.ts`) and is a picture of "gentle", not a measurement.
- **The teaching is on the brush.** Two small marks on the brush neck line up when the angle is
  right, and a ghost brush shows the stroke at the place the pacer names. No sentences, spoken
  or written: the voice stays minimal (`AGENTS.md` invariant 1).

**Three ways to play**

1. **Free Brush.** No clock. The mouth starts with morning film; brush it glassy.
2. **Quick Lap.** Four corners, 10 s each (guess): a first taste of the order.
3. **Two-Minute Rehearsal.** The real pacer: `evaluateBrushPhase` from `brushCoach.ts`, 4 x 30 s,
   upper right, upper left, lower left, lower right, outer then chewing then inner. The current
   corner glows; the ghost brush (the motion `PacerPropRig.ts` and `brushCamera.ts` already
   compute) leads; the voice says only "One" to "Four" and "Done", with the same earcons as the
   phone and the watch. For inner faces the model opens wider and tips toward the player; the
   model moves, the player's view does not. The honest point of the full two minutes: most
   people have never felt how long 30 seconds in one corner is.

**The result.** A picture of the arch in twelve parts (four corners by three faces), each as
glassy as the player left it. One line names the shiniest part and, at most, one part to try
next time. No grade, no percentage, no red. Then the hand-over card: "That was practice. Your
real brush is at the sink, with your phone or watch." Floss-pick practice (the 13 contacts per
arch the pacer already steps through) is the natural second step, not in version one.

**Rewards, and the wall between practice and real brushing.**

- Practice pays **no Fluoride Ions**, Habit Stamp, daily slot, beacons or Overdrive, and writes
  nothing to any health store. It gives what a toy gives: the shine, the notes, and up to three
  five-point stars on the brush cup, one per way played (kept device-local with the one-time
  hints, outside the save, so Sync Codes are unchanged).
- In code the wall is structural: the practice module does not import
  `src/engine/persistence/HabitBank.ts`, `pendingBrush.ts` or the brush parts of `SaveSystem.ts`,
  and a test asserts that a finished practice changes no byte of the save.
- The 2-Min Brush cannot be started inside a headset session at all. Where Home would offer it,
  the headset shows "2-Min Brush: on your phone or watch".
- The link that does exist runs the honest way round: real brushing on the phone or watch earns
  beacons and Overdrive (`MAX_SUPPLY_BEACONS`, `MAX_OVERDRIVE_RUNS`), which reach the headset by
  Sync Code as a full Surge tube and beacons in the cockpit. Real brushing powers the game; the
  game never stands in for brushing.
- Words: "practice" and "learn", never "improves your brushing" (`docs/xr-plan.md` section 3;
  Meta's rule against health claims, as cited there).

**Safety.**

- The practice mouth is at arm's length; there is no reason for the brush to come near the face.
  If the controller comes within about 20 cm of the headset the bristles fold away and the mouth
  pulses once, which also stops a player miming on their own teeth and knocking the headset.
- Stationary play; the system's own boundary applies. Wrist strap on.
- The camera never moves: Comfortable.

**Privacy.** Nothing leaves the device, and there is nothing to send. Practice uses controller
and hand poses for the current frame only; none is stored. Ordinary passthrough is drawn by the
system behind the app; the app does not receive the pictures (fairly sure). **I would not use
Meta's passthrough camera access.** Nothing here needs pixels; it would add a camera permission
prompt to an app that promises to collect nothing and put pictures of a home in the page's
memory; and its state in the Quest browser is unsettled (Meta's help pages describe a
headset-camera permission for websites; a February 2026 developer report says WebXR
`camera-access` was refused; low confidence either way). No room scan is needed: the mouth is
placed relative to the player and adjusted by hand.

### 3.3 What tracking it needs

- Controller position and orientation in front of the chest: the controllers' best region (sure).
- A haptic pulse from a web page, through the gamepad's haptic actuator (fairly sure).
- Hand joints (25 a hand) for the hands path: available in the Quest browser (fairly sure), but
  grip orientation is noisier and there is no haptic. Whether a hand alone can be judged within a
  40-degree window is unknown; the trial decides (section 6).
- Not needed: hands and controllers at once, the cameras, a room scan. Holding a real dry brush
  or a pen for feel is not in version one: Quest has no general object tracking
  (`docs/xr-plan.md` [P2]) and a held object degrades hand tracking.

---

## 4. How the parts fit

**Three scales of one mouth.** The design has one object and three distances from it:

- **Hand:** the Home arch. Home, and Practice. Still camera.
- **Table:** a city on your table. The arcade game, the default for play. Still camera.
- **Cockpit:** the same city through HYDRA-1's glass, chosen on purpose. Moves, in a window.

- **Home** is the arch, with the cities beside it as small models, the brush cup, and the
  Starlight Sparkle above with its stardust, finished from the save as today.
- **Table to cockpit and back** is a pause, a fade and a resume of the same `WorldSession`. A
  player can ride zone 1, lift the little city, finish zone 2 on the table and board again.
  Once a player has ridden, Toronto's model on Home offers Table and Ride and remembers the
  last used. A first-ever session starts at the table. One staged finale serves both views.
- **The existing apps.** The save and `ML2:` Sync Codes are unchanged; a city cleared in the
  cockpit is cleared on the phone. Controls and comfort settings are device-local. Brushing
  records, reminders, Health, widgets and the watch stay on the phone and watch and are never
  written from the headset.
- **Both editions alike.** On Vision Pro later, the same three scales: arch and table as
  volumes, the Canopy as a portal in a mixed space, Practice by hand first (that headset ships
  without controllers), which is why the hands path is designed now.

---

## 5. Accessibility

- **Seated** is the designed posture for all three scales. Standing works at the hand and table
  scales. The arch and the board raise, lower, tilt and resize.
- **One hand.** Cockpit: one controller does everything with a one-hand layout (stick glides;
  trigger flosses with the sim's own auto-aim at the nearest gap or crystal when no aim is
  given; Surge fires itself when full, using the existing `surgeAutoFireReady`; snap turn on the
  face buttons). Hands: pinch-drag to glide, a quick pinch to floss, poke for the rest. Practice
  is one-handed by nature. Left or right hand is a setting, and the dash mirrors.
- **Low vision.** A high-contrast theme and large text for dash and panels; plaque told apart
  by matte against gloss as well as colour, with a pattern on the Scan dye in high contrast; a
  sound cue with the goal chevron; adjustable dimming.
- **Hearing.** Every earcon has a light or a mark; the spoken corner numbers show as large
  numerals on the mouth; finale songs show their title; haptics carry scrub, floss, bump and
  seal on controllers.
- **Reduced motion.** A Comfort setting, seeded from the browser's reduced-motion preference
  if the headset reports one (not verified). With it on: Ride opens the pilot's window, the
  widest glass is the Porthole, the finale fades instead of flying as on every edition, stardust
  holds still, and the practice ghost brush steps.
- **Languages.** Every language the app ships, from the first build (`src/i18n/uiTranslator.ts`,
  the coach tables in `brushCoach.ts`). Cockpit and practice add about a dozen strings (guess).
- **Ages.** One design for everyone: the gentle comfort defaults apply to every player, so
  nothing behaves differently by age. Meta's age category is asked for because a Mixed Ages app
  must ask (`docs/xr-implementation-plan.md` section 4); nothing else is done with it.

---

## 6. Risks and unknowns, and how the trial tests each

| # | Risk or unknown | How the two-week trial tests it |
|---|---|---|
| 1 | The Canopy still makes people queasy | Day 6 comfort ladder: each tester rides zones 1 and 2 (about 4 minutes) at Porthole, Canopy and Dome, in varied order, giving a 0 to 10 discomfort number each minute. Anyone may stop. **Pass:** at Canopy most end at 2 or under and none above 4 (guess). If only the Porthole passes, the ride ships as Porthole plus pilot's window. |
| 2 | A real room round the window is no better than a dark surround | Same session, both surrounds; keep the better as default. |
| 3 | Blinks for zip and knock-back disorient or annoy | Zones 2 and 3: count blinks a minute and ask; try the Porthole slide for knock-back. |
| 4 | Scale and speed are wrong | Three scales (0.25, 0.35, 0.5 m a unit) and two cruise ratios; the owner's judgement first. |
| 5 | 72 frames a second from the seat, where the whole field is in view | Profile all three glass settings after a 15-minute warm-up on both headsets, glow off. The Dome may ship later if only it misses. |
| 6 | Controller-as-brush reads angle and stroke too poorly to teach | Day 7, half a day: one quadrant of the Home arch with the angle and stroke rules. Check the gumline band clears when, and only when, testers tilt. |
| 7 | Hand-as-brush is too noisy | The same with hands. If the angle cannot be judged, hands get Free Brush without the angle rule. |
| 8 | Two minutes of practice tires the arm or bores | One full Rehearsal per tester; ask at 1:00 and 2:00. |
| 9 | Text panels are blurry or miss glyphs | One panel in Japanese, Korean and Chinese, as a texture and as a quad layer. |
| 10 | The staged finale loses force, or its stage movement feels like self-motion | Ten seconds of the show (blaze, sign, Starlight Sparkle with stardust) on the stage, from table and cockpit, frame rate measured. |
| 11 | Store rating: Meta rates by the ride and lists the app Moderate | Cannot be tested on a device. Read the submission form on day 9 and ask Meta's developer support in writing. |
| 12 | Players take practice for a real brush | Wording check with testers: after a Rehearsal, ask "did that count as brushing today?" Everyone should say no. |
| 13 | Tracking loss leaves HYDRA-1 gliding | Cover the controller, hide a hand, take the headset off mid-glide: it must stop at once. |
| 14 | Quest 3S differences (no depth sensor, other lenses, same chip; fairly sure) | Repeat rows 1, 5 and 6 briefly on the 3S. |

---

## 7. Changes I would make to the two-week trial plan

`docs/xr-implementation-plan.md` section 3 tests the table and web against native. It has no
cockpit, practice, finale staging or in-world text. I would change it like this:

| When | Now | Proposed |
|---|---|---|
| Day 0 (new) | Not listed | Unbox; developer mode (needs the owner's Meta developer account; fairly sure); browser inspection over USB; a performance overlay. |
| Days 1 to 2 | Passthrough, a placed Toronto board, recentre, exit | Unchanged, plus one text panel in three scripts (risk 9). |
| Days 3 to 5 | Controller then pointing hand on `WorldSession`; scrub a district; profile | Unchanged, plus the pilot's window (a second low-resolution view) since the cockpit camera is needed on day 6 anyway. End of day 5 is a **gate**: does the table hold 72 frames a second on the 3S after one tuning pass, with at least a fifth of the frame time spare (guess)? |
| Days 6 to 8 | A Godot APK of the same scene | **If the gate passed:** day 6 the Canopy and its comfort ladder (risks 1 to 5), day 7 the practice probe and finale staging (6 to 8, 10), day 8 the 3S repeats and one-hand layouts. **If it failed:** the Godot comparison as written; cockpit and practice wait. The native build answers "should we leave the web?"; if the web passes, three days go to the two things the owner asked for. |
| Days 9 to 10 | PWA packaging, offline start, age-category call | Unchanged, plus reading the comfort-rating step of the submission form (risk 11). |

Also:

- Test comfort with four to six people, at least one who gets car-sick, and the same one-number
  question every time. A developer alone habituates and cannot judge it.
- Add Practice to "First City" (section 4 of that plan), and the Canopy if risk 1 passes.
  Extend its check that arcade play leaves brushing records and rewards alone to practice.

---

## 8. Questions for the owner

1. **Is "inside HYDRA-1" met by a cockpit whose glass is a window in your real room by default,
   with the closed dome as a setting?** My answer: yes; try both on day 6 and decide with the
   headset on.
2. **If Meta would list the whole app as Moderate because of the ride, do you keep the ride in
   the store build?** My answer: keep it out of the first store build in that case, and keep it
   in the browser link.
3. **Should practice pay any Fluoride Ions?** My answer: none. A dive pays 5 to 25; even that
   much for practice blurs the line between practice and brushing.
4. **May the trial drop the Godot comparison if the web build passes the day-5 gate?** The
   current plan says to compare before committing. My answer: yes, drop it then.
5. **Should the headset hide the 2-Min Brush entirely, including in the flat panel before
   "Enter"?** My answer: show it as "on your phone or watch", with no start, everywhere on a
   headset.
6. **Do cockpit runs count for the same grade and Starlight Sparkle finish as any other run,
   although the default cruise is slower and par time is harder to make?** My answer: yes, one
   game and one save; Full speed is one push away.
7. **Who tests comfort?** Will you arrange four to six people of different ages, with their (or
   their family's) agreement, and a Quest 3S to borrow or buy?
8. **Release order.** Table and Practice first, the Canopy when it passes; or hold the release
   until all three are ready? My answer: the first.

---

## Outside sources checked on 5 December 2026

- Meta comfort ratings (three levels; the default experience is judged):
  https://www.meta.com/help/quest/331713305046406/ , https://developer.oculus.com/policy/store-policies
- Meta passthrough camera access (native; browser state unclear):
  https://developers.meta.com/horizon/documentation/native/android/pca-native-overview ,
  https://www.meta.com/en-gb/help/quest/1406582186767703/ ,
  https://communityforums.atmeta.com/discussions/Questions_Discussions/request-webxr-raw-camera-access-camera-access-feature-in-quest-browser/1367463
- Meta simultaneous hands and controllers (native documentation only):
  https://developers.meta.com/horizon/documentation/native/android/native-multimodal/
- Tags such as [M24] are the repository's own research in `docs/xr-plan.md`. That file's source
  list is missing (it stops after section 5), so I repeat them at its confidence, unchecked.
