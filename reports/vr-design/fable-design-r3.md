# MouthLife for Quest: the best game (independent design, round 3)

Written from a blank page on 5 December 2026. I read `AGENTS.md`, `docs/GDD_AND_ARCHITECTURE.md`,
`docs/xr-plan.md`, `docs/xr-implementation-plan.md`, `src/engine/sim/WorldSession.ts`, the
cartridges in `src/worlds/` and `src/config/brushCoach.ts`. I did not read earlier VR designs.
**(guess)** marks my own estimate. Outside facts carry a confidence note; section 9 lists them.

## 1. Summary and recommendation

**Recommended game: "Giant, then tiny."** You play each city as a giant, and you are rewarded by
becoming tiny.

- **Play (giant):** the city sits in front of you like a glowing model, about 80 cm wide, at desk
  height. There is no vehicle to steer. Your own hand holds the tool: a brush on one end and a
  floss pick on the other. Where your hand sweeps, dull plaque turns to wet, shining enamel, and
  the skyline behind the teeth lights up district by district. Nothing in the world moves unless
  your hand moves it, so it is as comfortable as VR gets.
- **Reward (tiny):** when the last district seals, the model grows around you until it is a real
  city, you are sitting in HYDRA-1's cockpit, and you **fly through the finale**: down the street
  you just cleaned as the wave of light passes under you, through the city's sign as it forms in
  sparks, up to the Starlight Sparkle, and up the mountain. That flight is the payoff of every
  city, and it can be flown again from Home.

**What is the coolest experience, in plain words (owner's question).** Not the tabletop alone and
not the cockpit alone. A tabletop that you steer with a stick is the phone game seen from a nicer
seat. A cockpit for the whole game is a ride: you cannot see how much of the city is clean, your
hands have nothing to do, and ten minutes of gliding makes some people queasy. The coolest thing a
headset can do is **change your size**. Picture cleaning a model city with a toothbrush, leaning in
close enough to see tiny windows come on. Then the last tooth seals, the room goes quiet, the
model swells until its towers are overhead, and you are flying down the very street you polished
with your fingertip a minute ago, with fireworks at arm's length. A phone cannot do either half,
and the first half makes the second one land: you know every corner of this city because you
cleaned it by hand.

**Why hands instead of steering.** Brushing is a hand skill. In VR the player can feel the
difference between a light sweep and a hard press, tilt the bristles towards the gum, and thread a
pick into a gap. Those are the brushing values, taught by the body and not by text. It is also the
same tool the player uses in Practice on the big teeth, so the two halves of the app teach one
skill at two sizes.

**Engine (owner's question, section 7).** A rich look on Quest 3 and 3S does **not** need Unreal.
Unreal's headline features (Lumen lighting, Nanite geometry) do not run on a standalone Quest
(fairly sure), and it is the worst fit for this team. I recommend **Unity 6** as the engine to
beat, with **Godot 4** as the runner-up and WebXR kept as the fast prototype for the gameplay
question. I am moderately sure, not certain; the trial in section 8 is built to settle it by eye
and by frame time on a 3S.

## 2. The concepts compared

Scores are my judgement, 1 (poor) to 5 (excellent).

| # | Concept | Fun in headset | Teaching by play | Comfort | Reuse | 3S at 72 | Verdict |
|---|---|---|---|---|---|---|---|
| A | Tabletop, steer HYDRA-1 by stick or pointing | 3 | 3 | 5 | 5 | 5 | Safe second choice |
| B | Cockpit for the whole game | 3 | 2 | 2 | 4 | 4 | Use as the reward only |
| C | **Giant hands: you hold the brush and pick over the city** | 5 | 5 | 5 | 4 | 5 | **Recommended play** |
| D | Shrunk, on foot with a sprayer | 4 | 3 | 2 | 1 | 2 | Too costly, too sickening |
| E | Rhythm game: "the two-minute song" | 4 | 2 | 4 | 2 | 5 | A later mode, not the game |
| F | Defence against sugar and acid waves | 3 | 4 | 5 | 3 | 5 | Fold its best idea into C |
| G | Your room is the mouth | 4 | 3 | 3 | 1 | 4 | Needs space; excludes many |
| H | Enamel builder puzzle | 2 | 3 | 5 | 1 | 5 | Weak |
| C+B | **Giant play, tiny finale flight** | 5 | 5 | 4 to 5 | 4 | 4 | **Recommended** |

**A. Tabletop, steered.** The existing game on a table. `WorldSession.step` takes a plain command,
so a stick or a pointing finger can drive it with no rule changes. Every city works at once. But
the headset adds only depth; the player's hands are a remote control. It teaches what the phone
game teaches, no more. It is the fallback if hand play proves tiring.

**B. Cockpit throughout.** Wonderful scale: teeth as hills, a skyline that towers. But the camera
moves all the time under stick control, which is where VR sickness comes from; Meta would likely
rate it Moderate or Intense (guess). From ground level you cannot read which cells are clean, so
the core "see dull turn to shine" pleasure is weaker. Its strength, awe, is exactly what a reward
wants, so I use it for the finale.

**C. Giant hands.** No avatar and no camera motion. The hand is the brush. Controllers buzz
gritty over plaque and go smooth and silent over clean enamel, which is MouthLife's "joy of
clean" delivered to the palm. Gentle against hard, the angle at the gumline and the pick in the
gap all become real gestures. The cost: city walls stop being a maze (a hand can lift over them),
and arms tire if the board is badly placed. Both are answered in section 3.

**D. Shrunk on foot.** A washing game at street level is a proven pleasure on flat screens. In a
headset it needs walking or teleporting, the cities would need real 3D streets (they are 64 x 32
grids with a height field today), and every new city would need VR art. It breaks the "no
VR-specific work per city" rule.

**E. Rhythm.** VR's stickiest genre (Beat Saber is the proof; confident). A two-minute song with
strokes on the beat would teach "two minutes" memorably. But rhythm games reward big, fast arm
swings, the opposite of gentle brushing, and they need note charts. I keep one piece: the optional
Two-Minute Run (section 3.7).

**F. Defence.** Sugar arrives, acid spreads, you place fluoride and floss before it sets. Teaches
"acid after snacks" and "plaque hardens" very well. As a whole game it is a strategy board with
little for hands to do. The existing Tokyo and Accra cities already carry this idea (the sip clock
and the acid basins), so C inherits it.

**G. Room as mouth.** Giant teeth stand around your real room and you walk to each one. Striking,
but it needs a cleared room, standing and walking, and a new layout system. Seated players and
small rooms are left out.

**H. Builder puzzle.** Rebuilding enamel crystal by crystal. Calm, comfortable, and thin. Almost
nothing existing carries over.

## 3. The recommended game in detail

### 3.1 A session, from headset on to the end

1. **Home (10 seconds).** You are seated in a dark, calm place under the starry sky of the game's
   opening. The mountain stands far off with its summit glowing. In front of you floats the Earth,
   the size of a beach ball, with a pin for each city. To one side is the Starlight Sparkle with
   the pieces you have earned; to the other, a shelf of badges and the big Practice teeth.
2. **Pick a city.** Turn the globe with a hand and touch a pin. The globe sinks away and the city
   board fades in on the table. Nothing flies at you.
3. **Play (4 to 7 minutes, guess).** Brush, pick, rinse. Districts seal one by one, each with a
   small burst of light and its skyline lights going to full.
4. **The flip (8 seconds).** The last district seals. Hush. The board's edge glows; a card asks
   once, the first time only: **Fly through it** or **Watch from here**. The model grows around
   you, or stays put.
5. **The finale flight (30 seconds, the existing show).** Section 3.5.
6. **The glide (up to 60 seconds, optional).** A free, slow flight over your lit city. A button
   ends it at any time.
7. **Score and badges.** Back at giant size beside the board: grade, the new Starlight Sparkle
   piece, any badge. Then Home, the next city, or Practice.

A full session is about 6 to 9 minutes (guess), a good length for a headset.

### 3.2 The core loop

Sweep a patch clean, see and feel it turn glassy, wake the helper spots, pick the gaps, pour the
rinse when it is ready, seal the district, watch its skyline blaze, move on. The rules are the
existing ones: a district seals at 90% clean with all its sites restored, the wave finishes the
last specks, the rinse only works after brushing has loosened things.

**How the hand drives the existing sim.** `WorldSession` today moves a probe from `moveX/moveZ`
with wall collision. For hands it needs one small addition (an optional "place the probe here"
field in `SessionInputCommand`): while the bristles touch the surface, the probe sits under the
hand and its speed is the hand's speed; `scrubHeld` is true while touching. Everything after that
(shear, surge, sites, springs, sealing, scoring, chemistry) is unchanged. HYDRA-1 itself is the
small glowing head on the tip of your tool, so the same character carries through to the cockpit.

**What is lost, honestly.** The routes through the cities (New Orleans's three rooms, Tokyo's
wall) stop being a route, because a hand lifts over a wall. The walls remain as raised ridges
between teeth that bristles cannot enter, which is the lesson they were there to teach. Par times
are recomputed for hands by a formula from each city's cell count, never tuned per city.

**Lead mode** keeps the old rules whole: point at the board (hand ray, controller ray or stick)
and HYDRA-1 drives there by itself under the unchanged sim, walls and zips included. It is the
option for one tired arm, limited reach or a player who prefers it, and it is concept A, so
nothing is thrown away.

### 3.3 Controls

One tool, two ends: brush and floss pick (pick only, as in Practice). One hand can play the whole
game.

| Action | Controllers | Hands |
|---|---|---|
| Hold the tool | It sits in either hand; no grip to hold down | It sits in the hand that reaches for it |
| Brush | Sweep the bristles over the surface; gritty buzz on plaque, smooth on clean | The same; sound replaces the buzz |
| Switch to the pick | Press A or X, or turn the wrist over | Turn the wrist over, or tap the tool with the other hand |
| Floss a gap | Lower the pick into the gap and draw it through twice | The same |
| Cut a bridge, crack a crystal | Touch it with the pick | The same |
| Rinse (when the cup glows) | Tip the cup over the city, or press B or Y | Tip the cup, or tap it |
| Dye scan | Tap the pink tablet on the tray | The same |
| Move or resize the board | Hold grip on the rim and drag; two grips to resize | Pinch the rim and drag; two pinches to resize |
| Pause | Menu button | Palm-up pinch (the system-style gesture) |

With two hands, the second hand can hold a pick of its own, steady the board, or rest. No action
needs two hands and no bonus is tied to using two.

### 3.4 How each city plays

All of this comes from the cartridge; nothing is written per city for VR. The board is the
cartridge's 64 x 32 world at about 1.25 cm a unit (guess, to be tuned), camera rule kept: the
player sits south, the gum and skyline are north.

- **Toronto (Plaque City), the teaching city.** West to east. The first-city coach
  (`firstCityCoach.ts`) gives one thing to try at a time: sweep, wake a helper, pick a gap, pour.
  A faint ghost tool shows each gesture once.
- **New Orleans (Gumline Crescent).** The pink gumline is tender. Press too deep or grind in one
  spot and it blushes coral and the bristles splay; ease off and sweep, and it calms and cleans.
  This is the city where gentle is learned in the wrist.
- **Tokyo (Neon Acid Clock).** While sugar crystals stand, a sweet sip pours in on a clock and the
  board tints acid for a while. Crack the crystals with the pick first and the sips stop.
- **Accra (Fluoride Coast).** Acid-softened patches do not clean when brushed and give a soft
  warning; touch a spring or pour the rinse, wait a breath, then brush. Sealed enamel shrugs off
  the next acid pulse.
- **Station Aurora (Slime Dome).** The board is a ring floating free of the table. The dome sheds
  the brush until its tethers are cut with the pick and the rinse cracks it.
- **Any new city** arrives as a cartridge and a skyline drawing and plays at once, flight
  included.

### 3.5 The finale: flying through it (the reward)

**Kept exactly:** the 30-second show and its beats (hush, rise, wave of light, blaze, show, the
sign in sparks, the prize, the Starlight Sparkle, the climb, liftoff), its cue times and the
owner's 30-second songs. All timing still comes from `cityFinale.ts`; the 3D positions come from
`finale3d.ts`. The fifth city's 72-second ending is kept the same way.

**Extended for VR without touching the songs:** a quiet 8-second lead-in before the show (the
flip) and an optional glide of up to 60 seconds after it, both under the game's own music. If the
owner wants longer VR songs, that is a choice for them (section 10).

**The flight, beat by beat.**

1. **The flip (lead-in).** The room dims. The board's rim brightens and the model grows until the
   teeth are hills and the skyline is a real skyline. A thin cockpit rim and a small dashboard
   fade in around you: you are inside HYDRA-1, the head of the tool you were holding.
2. **Hush and rise.** You lift slowly, straight up, to rooftop height at the city's west edge.
3. **Wave of light.** You fly east in a straight line down the middle of the city, district by
   district, at the pace of the wave below you. Each district's lights go to full as you cross it,
   in the order the zone bar showed all game.
4. **Blaze and show.** The fireworks burst beside and above you. Put a hand out of the cockpit and
   the sparks part round your fingers and chime.
5. **The sign.** You turn gently north and the city's sign forms in sparks in front of you. You
   fly straight through it and it scatters round the canopy.
6. **The prize.** The flight slows to a stop. The Starlight Sparkle hangs at arm's length and the
   new piece seats. Its stardust school swims round your open hand: 24 motes for Pristine, 6 for
   Polished, none for Clean, as today. A better grade makes a richer flight, never a shorter one.
7. **The climb.** You rise up the face of the mountain past a ledge for each city you have
   finished, towards the cool white summit.
8. **Liftoff.** The stars. Fade.
9. **The glide (optional).** Back over the city at dusk, drifting where you lean or point, slowly.

**Works for every city.** The path is built from data every city has: the districts west to east,
the skyline position, the sign (`@emblem`), the mountain. No city needs a hand-made path.

**Comfort of the flight.** Straight lines, constant slow speed, gentle turns, no roll, no sudden
stops; the cockpit rim is a fixed frame round the view, which is the best-known aid against
sickness; an optional soft vignette. **Watch from here** plays the same show with no camera motion
at all: the city grows to room size round the seated player and the show happens over and around
them. Reduce Motion selects Watch and fades instead of bursting, as the apps do today. Skip stays
at 1.5 seconds.

**Fly again.** Every earned flight is on Home's globe for ever. This is a real reason to put the
headset back on, and a way to show the game to someone else in one minute.

### 3.6 Badges

Badges sit on the Home shelf as small enamel medallions marked with five-point stars. They are
earned once and never lost: a seal per city by best grade (the existing gold seal stays gold);
First Flight; All Five Flown; Gentle Touch (a New Orleans run with calm gums); Every Gap (all
alleys picked); Practice badges; the gold-in-every-city surprise. Nothing counts days or streaks.

### 3.7 How play teaches each value

| Value | Mechanic | What the player feels |
|---|---|---|
| Plaque builds up and hardens | Patches left for later thicken under the existing ecology; the dye shows young plaque pink and old plaque violet; old plaque takes more strokes | "The bit I skipped got tougher. Next time I start there." |
| The gumline matters | Margin cells hold the thickest plaque and block sealing; tilting the bristles about 45 degrees towards the gum cleans them faster (wide tolerance, a bonus, never required) | The tilt becomes a habit of the wrist |
| Between the teeth needs floss | Bristles cannot enter the gaps at all; only the pick clears them, with a satisfying pull | "The brush really does not reach in there." |
| Gentle beats hard | Pressing the hand below the surface splays the bristles: cleaning slows and the gum blushes; a light moving sweep is the fastest way to clean | Light and moving works; grinding does not. Never a penalty, only less effect |
| Two minutes, every surface | A district seals only when all of it is clean; the optional Two-Minute Run replays a sealed city to a 2:00 song paced across its zones, and at 2:00 the wave finishes whatever is left | A felt sense of how long two minutes is |
| Acid after snacks | Tokyo's sip clock and Accra's soft patches: brushing softened enamel does nothing until it is buffered | "Rinse, wait, then brush." |
| Fluoride | Sealed districts glow, stay clean and resist the next acid | Sealing feels like armour |
| Rinse | The rinse flushes only what brushing has loosened; poured on untouched plaque it does almost nothing | Rinse is the finish, not the shortcut |

## 4. Practice and Home

**One tool, two sizes.** Practice uses the same brush-and-pick tool on big teeth; the city uses it
on a model. A gesture learned in one works in the other: the light sweep, the tilt at the gum, the
pick drawn through a gap.

**Practice feeds the city, modestly.** The apps already give a boost after a brush (a full surge
meter at the start of the next runs, and supply beacons). On Quest, finishing Practice gives the
same boost to the next city run, with the existing daily cap. Practice rewards are always called
Practice and never recorded as brushing.

**The city feeds Practice.** Each city unlocks a Practice focus drawn from what it taught (after
New Orleans, a gumline drill; after Toronto, a gaps drill with the pick), with its badge.

**Home** is the globe, the Starlight Sparkle, the mountain, the shelf and the Practice teeth, all
within a seated reach or a short ray. One white house pill returns here from anywhere.

## 5. Comfort and accessibility

- **Seated first,** standing allowed. No walking, no turning. Play space: an arm's reach.
- **Play is Comfortable** by Meta's own wording (fixed camera; confident, from Meta's policy
  page). The flight adds camera motion; with it the app may be rated Moderate (guess). If the
  owner wants a Comfortable listing, Watch can be the default and Fly the offer.
- **Arm fatigue** is the real risk of hand play. Answers: the board sits low and close and can be
  dragged, turned and resized at any time; elbows can rest on chair arms; small strokes are
  enough; Lead mode needs no reaching at all; pause is one press.
- **One hand** plays everything. Left or right is taken from whichever hand picks up the tool.
- **Hands or controllers,** switching freely. If tracking is lost the tool lifts off the surface
  and nothing stays held, the same rule as the apps' "input never stays held".
- **Sight and hearing:** every cue has sound and shape as well as colour; the zone bar and the
  one-line goal float at the board's far edge in large type; captions for every earcon.
- **Reduce Motion:** Watch finale, fades for bursts, still stardust, still skyline.
- **Height and reach:** the board sets its height from the headset at start and remembers it.
- **Ages:** Meta does not allow anyone under 10 on Quest and requires each app to declare an age
  group (confident, Meta developer pages). "All ages" on this store means 10 and up. The wording
  stays as the apps have it: for everyone.
- **Language:** all ten shipped locales from `src/i18n/locales/`, chosen from the headset's
  language. In-world text needs room for German and care with Japanese, Korean and Chinese fonts.

## 6. What is reused, what is new

**Reused as rules and data (in any engine):**

- `src/engine/sim/WorldSession.ts`, `src/engine/surface/OralSurfaceGrid.ts`,
  `OralChemistrySim.ts`, `src/engine/physics/CollisionSystem.ts`,
  `src/engine/scoring/ScoringEngine.ts`, `src/config/gameConfig.ts`, `upgrades.ts`.
- Every city: `src/worlds/*Cartridge.ts` and `worldRegistry.ts`; skylines in
  `src/config/skylines/` with `citySkylineGeometry.ts` (lights that follow each district).
- The finale: `src/config/cityFinale.ts`, `finale3d.ts`, `stardustSim.ts`, `stardustShapes.ts`;
  the songs and cue sheet.
- HUD logic: `src/ui/hudHelpers.ts` (zone bar, goal line), `src/config/firstCityCoach.ts`.
- Sound: `src/engine/audio/` (music sequencer, earcons), hosts and history, all strings.
- Practice timing and words: `src/config/brushCoach.ts` (pick only).

**New:**

- Hand and controller tool input; the "place the probe" input and the press-depth and tilt
  readings; Lead mode's pointer.
- A world-space board renderer, tray, cup and tablet; in-world HUD and menus.
- The finale as a place you are inside: flight path builder, cockpit, Watch mode, the glide.
- Home in 3D; badges; a Quest-only save (no Sync Code, no backup).
- Haptics; spatial sound.
- Par times by formula; a VR quality governor.

**WebXR or native.** With WebXR the TypeScript above runs as it is. With a native engine the sim
and config become a third twin, kept honest by the fixture tests the repository already uses for
its Swift twin. Section 7 weighs that.

**Performance on a 3S at 72 (guess, to be measured).** The board is light: one enamel shader fed
by a 256 x 128 texture, instanced entities, a skyline, well under 60 draw calls in stereo. The
flight is the heavy scene (sparks, stardust, a city at full scale): budget about 100 draw calls
and 150,000 triangles, 4x MSAA, fixed foveation, no full-screen glow pass (bloom is costly on
Quest; fairly sure), glow done with additive sprites instead.

## 7. Engine: does a rich look need Unreal?

**Short answer: no.** On a Quest 3S the ceiling is set by the headset's mobile chip, not by the
engine's name. Every engine there uses the same recipe: forward rendering, baked or simple
lighting, MSAA, foveation, few dynamic lights, almost no post-processing. Richness comes from art
direction, shaders, particles, sound and haptics. MouthLife's look (wet enamel, light, sparks,
stardust) is made of shaders and particles, which is the cheapest kind of rich.

| | WebXR (Three.js) | Godot 4 | Unity 6 | Unreal Engine 5 |
|---|---|---|---|---|
| Visual ceiling on Quest 3/3S | Lowest of the four: WebGL, one script thread, garbage-collection pauses, no compute shaders, fewer Quest features. Good enough for a clean stylised look | Middle to high: Vulkan mobile renderer, compute available. Fewer Quest-tuned features and less proof | At the hardware's ceiling: URP on Vulkan, Meta's full SDK (foveation, dynamic resolution, Application SpaceWarp, hands) | At the hardware's ceiling in expert hands; Lumen and Nanite are not available on standalone Quest (fairly sure), so the famous UE5 look does not arrive |
| Evidence | I cannot name a store-quality rich WebXR game with confidence | I cannot name a visually rich shipped Quest game with confidence | Batman: Arkham Shadow, Walkabout Mini Golf, Beat Saber (confident); Assassin's Creed Nexus (fairly sure) | Red Matter 2, on a heavily customised Unreal 4 by a specialist team (confident); Asgard's Wrath 2 (fairly sure) |
| Rebuilding the game | None for the sim, cities and finale maths: they run as they are. New: XR input, world UI, flight | Port sim and config to C# or GDScript as a third twin; rebuild all rendering | Port sim and config to C# as a third twin; rebuild all rendering | Port to C++; rebuild all rendering; slowest iteration |
| Adding a city later | Nothing extra | Run a generator (as `cartridge-native.ts` does for Swift) that writes the city as data the engine loads | The same generator | The same generator |
| Team fit (one owner, AI agents, a Mac, TypeScript and Swift) | Best: the existing code and tests | Good: text scenes and scripts, light editor, runs well on a Mac, friendly to agents | Good: C# is close to TypeScript and Swift; builds and tests run from the command line; the most Quest documentation. Scene files are awkward for agents, but this game builds its scenes from code | Poor: C++ and binary assets, long builds, Quest tools that favour Windows (fairly sure), hard for agents to drive |
| Licence for a free app | MIT, free | MIT, free | Unity Personal is free under a revenue limit (about $200,000 a year; fairly sure), no runtime fee (cancelled in 2024; confident). Unity changed terms abruptly in 2023, a trust risk | Free; 5% royalty only above $1 million of revenue (confident), so nothing for a free app |
| Store route | Packaged web app on the Horizon Store (per `xr-plan.md`; offline start and age check unproven) | Normal APK through OpenXR and Meta's Godot plugins | Normal APK; Meta's first-class path, including the age-category call | Normal APK |
| Main risk | Not rich enough; hitches in the flight; store packaging unknowns | Fewest rich Quest precedents; performance tuning falls on us | A third copy of the sim to keep in step; dependence on Unity's terms | Cost and pace; most likely to stall |

**Recommendation: Unity 6** (URP, Vulkan, Meta XR SDK), **moderately sure.** It is the engine in
which the best-looking and best-running Quest games I can name with confidence were made, it has
every Quest performance feature, the port from TypeScript to C# is mechanical, and a free app
pays nothing. **Godot 4 is a close second** and wins if the owner puts independence and a small,
open, agent-friendly tool above the last step of polish and precedent. **Unreal: no.** Its
strengths do not reach this hardware and its costs fall hardest on a small team. **WebXR:** keep
it as the first week's prototype because the game already runs, and ship from it only if the
trial shows the owner cannot see the difference.

**The cost of leaving the web code (guess).** Porting the sim, config and finale timeline to C#
with fixture tests: 3 to 5 weeks with AI agents. Rebuilding rendering, the board, UI, Practice and
the finale flight: 8 to 12 weeks. In WebXR the first figure is zero and the second is perhaps 6 to
9 weeks. So "rich" costs roughly 5 to 8 extra weeks and a third twin to maintain. One day of the
trial should also test running the TypeScript sim unchanged inside the engine through an embedded
JavaScript runtime; if it holds 72 on a 3S, the third twin is not needed (guess: possible for
QuickJS-class runtimes, not certain).

## 8. Risks, and the two-week trial

**Risks.**

1. **Arm fatigue** in hand play. Mitigated by board placement and Lead mode; must be measured.
2. **The flight makes someone queasy.** Mitigated by the cockpit rim, straight slow paths and
   Watch; must be tried on people who are new to VR.
3. **Hand tracking loses the tool** at the board's edges or with hands overlapping. Controllers
   are the dependable baseline.
4. **Layouts lose their maze.** Accepted for hands; kept in Lead mode.
5. **The flight scene misses 72 on a 3S.** Budget above; the stardust tier system already knows
   how to step down.
6. **A third twin drifts** from the other two. Fixture tests, as with Swift.
7. **Store unknowns:** comfort rating, age declaration, the under-10 rule (section 9).

**The trial: two questions, two weeks.** The top two concepts are C (giant hands) and A (steered
tabletop). They share a board, so one prototype compares them.

| Days | Build | Decide |
|---|---|---|
| 1 to 3 | WebXR, Toronto's first district on a board, from the existing code: hands mode (place the probe) and Lead mode (point and follow), controller and hand tracking | Which is more fun after 10 minutes? Which tires the arm? Does gentle against hard read without words? Try each on three people, at least one new to VR and one playing one-handed |
| 4 to 5 | WebXR: the flip and a 15-second slice of the flight (wave of light, through the sign), with cockpit rim; and Watch mode | Does the size change thrill? Does anyone feel unwell? Fly or Watch as default |
| 6 to 10 | The same "beauty corner" in **Unity** and in **Godot**: one district with the wet enamel shader, skyline lights, sparks and the same 15-second flight, on a Quest 3S after a 15-minute warm-up | Owner looks at WebXR, Unity and Godot side by side on the 3S. Record frame rate, late frames and build time; note how each felt to work in. One day: the embedded-JavaScript sim test |

Unreal is left out of the trial on purpose: it would take most of a week on its own (guess) to
show a result the table above already predicts. If the owner wants to see it anyway, add four days.

**Decision rule.** Hands mode wins unless testers tire or miss the routes, in which case Lead mode
becomes the default and hands the option. The engine is the one whose beauty corner the owner
prefers by eye while holding 72 on the 3S; if it is a tie, take the cheaper one (WebXR, then
Godot, then Unity).

## 9. Outside facts and how sure I am

- Meta's comfort ratings are Comfortable, Moderate and Intense; fixed-camera apps are usually
  Comfortable; first-person camera motion pushes towards Intense. **Confident** (Meta store
  policy and help pages, read 5 December 2026).
- No one under 10 on the Meta Horizon platform; parent-managed accounts for ages 10 to 12; every
  app must self-certify an age group; an age-category API exists. **Confident** (Meta developer
  pages).
- Quest Browser WebXR exposes 25-joint hands and controller haptic pulses. **Confident** (Meta
  documentation); haptics have had bugs after some system updates, **fairly sure**.
- Quest 3 and 3S share the same chip, the 3S with lower-resolution displays. **Confident.**
- Lumen and Nanite do not run on standalone Quest. **Fairly sure**, not checked today.
- Game engines named in section 7: confidence stated beside each.
- Unity Personal limit and splash-screen terms, Godot's Meta plugins, Application SpaceWarp in
  Godot: **not checked today**; verify before deciding.
- Whether flying would move the store rating to Moderate: **guess**.

## 10. Questions for the owner

1. **Giant, then tiny:** do you accept hand play on a model city as the game, with the cockpit
   kept for the finale flight, or do you want the cockpit during play as well?
2. **The flight's default:** Fly (likely a Moderate comfort rating) or Watch (Comfortable, with
   Fly offered)?
3. **Finale music:** keep the 30-second songs with a quiet lead-in and the optional glide, or will
   you compose longer VR versions? If so, how long?
4. **Where the player sits:** a made world under the opening's starry sky (my choice, richer), or
   the player's own room seen through the headset with the city on their real table, or both?
5. **Engine:** are you willing to carry a third copy of the game rules (C# beside TypeScript and
   Swift) for a richer look, and does Unity's licence history bother you enough to prefer Godot?
6. **HYDRA-1 as the head of the tool** in your hand: is that change to the character acceptable?
7. **The Two-Minute Run** and the Practice boost to city runs: wanted at launch, later, or not at
   all?
8. **Age wording on the store:** Meta's floor is 10. Is "for everyone 10 and up" acceptable on the
   listing?
