# MouthLife in VR: plan

Milestone 1 of 8. Written 16 December 2026, from commit `1bfdc66` plus the uncommitted VR work that
was in the checkout that day (section 2.4).

Updated 17 December 2026: the uncommitted work is reviewed and merged (2.4), and the endings, the teeth
and the gums are rebuilt in 3D (4.5).

Updated 20 December 2026 (v7 run status, Step 10): Sprints A–J code is built and QA'd (`G1`–`G7`, `H1`–`H4`,
`I1`–`I3`, `J1` look-and-pinch, `J2` standards pass & flash/privacy tests, `J3` 1-hour soak re-run cleanly on
`b1b3d8d8` — **`GATE PASS: long`**, 25 laps / 3,719 s, `6/6`, flat `geo = 58`, `tex = 47`, `prog = 54 / 56`,
`namesStable = true`, `audioLive` bounded `[69, 86]` across 209,576 started nodes; Step 9 `gate.sh reference`
**515/515**; Step 10 closed all 39 initial Astra findings, 55 whole-repo `agy` findings, Astra follow-up/parity
findings, and delta confirms ending **`VERDICT: PASS`**; Step 8 2D web true-up added Meshy `toothbrush` +
`floss_pick` to Brush-Along with `webParity.mjs` **8/8** at 0 px diff; 291 VR strings across 9 language packs,
`54 / 56` shader programs). Relief audit: `cab_relief` v4 kept; `enamel_relief` and `gum_relief` omitted after
two retries per owner rule #4. Closed paths deferred honestly: `EntityBatchRenderer.ts` (`agy #16`/`#32` flat
wake-ring flash) and `src/i18n/strings.en.json` + locales (`agy #49`/`#51`, `L10nCatalogs.swift` frozen).
The Quest 3S test checklist lives in [`vr-headset-test.md`](vr-headset-test.md), and the standards audit lives
in [`vr-qa.md`](vr-qa.md). No Quest 3S or Vision Pro hardware test has been run yet; every `[H]` item remains
built, not proven on a headset.

Each fact below is marked by how it was checked where it matters: **ran** (a test or a browser run),
**read** (read in the code), or **docs** (only read in a platform's documentation). Nothing in this
plan has been timed on a headset.

## 1. The short version

- **MouthLife already has a VR edition.** `quest.html` and `src/quest/` hold about 28,000 lines:
  five cities and Pulp Rescue, played from HYDRA-1's cockpit with controllers. This plan extends it.
- **The engine stays.** The game draws with Three.js r174 on WebGL2 through its own code in
  `src/engine`. Three.js has WebXR built in, and the VR edition already runs on it. It is well
  inside its triangle limit everywhere, and over its draw-call limit in some views of four cities (2.5).
  Nothing found in this audit calls for another engine. Headset timings in Milestone 2 could
  still change that, and would be written up first.
- **The owner's first idea: the best graphics, good enough to wow people.** It leads this plan. One
  street corner is built at final quality in Milestone 2 and approved in a headset before any city is
  built to match (section 4).
- **Done since:** one app from two sets of work, the endings as flights, 3D teeth and gums, the web address
  (`vr/` beside the web game) and offline play.
- **The other gaps:** hands, gaze-and-pinch, walking, real brushing, flossing and pouring motions, the
  prologue, Home, translated text, the recorded songs, spatial sound, most accessibility options, and
  any frame timing from a headset.
- **The ideas section of the brief arrived empty.** Beyond the graphics idea, section 3 maps the brief's
  own VR design defaults and the owner's notes from playing the VR edition on 15 and 16 December. New
  ideas win over anything here, and section 3 is rewritten first when they arrive.

## 2. Audit

### 2.1 The flat game (read)

| Part | What it is today | What VR can reuse |
| --- | --- | --- |
| Prologue | Four cards the player steps through, with no timers. Behind them a hexagonal enamel crystal with a lattice, 18 orbiting atoms and 6 fluoride ions, and a row of five minerals by hardness. Dragging turns the camera, not the crystal. Skippable; replayed from Home. | The crystal scene, the words, the chimes and chords. The cards are HTML and need 3D versions. |
| Home | Two tabs: Smooth Bask (3D teeth, care meters) and Earth Campaign (a globe with city pins). Also the upgrade lab, field notes, tooth atlas, Pulp Rescue, ions, stamps and the Starlight Sparkle. | The globe, the teeth, all rules and unlocks. Every panel is HTML. |
| HYDRA-1 | Moves at 9.2 units a second on a flat plane; hills only change its height. | All of it. |
| Gaps between teeth | 0.9 units wide against a 1.3 unit hull. Only the Floss Zip crosses, and it is the only move that skips collision. The gum is a wall too, so nobody can drive round the end of a divider. | All of it, with its tests. |
| Germs | Cavity germs (at most 12), sugar crystals that make them, acid pools, slime domes and biofilm bridges. "Colonies" are helper germs the player wakes by cleaning. | All rules and the instanced drawing. |
| Abilities | Scrub; Floss and Floss Zip; Fluoride Surge (needs a full meter); Dye Scan. | All of it. |
| Score | Restoration, technique, ecology and par time; grades C, B, A, S and Fluoride Gold. A city cannot be lost; Pulp Rescue can, gently. | All rules. The report screen is HTML. |
| Finales | 30 seconds per city, 72 for the ending. Three.js stage under a 2D canvas layer. | The stage. VR has its own words and hosts (2.4). |
| Music | 16 recordings (43 MB), all instrumental, with a synth score behind them. | The choice of song and the ducking rules. VR builds leave the recordings out today. |
| Save | `mouthlife_save_v2`, plus device-only settings and `ML2:` Sync Codes. | The format. VR keeps its own save under its own keys. |
| Languages | English, German, Spanish, French, Japanese, Korean, Brazilian Portuguese, and Chinese in Simplified, Traditional and Hong Kong forms. | The catalogue and translator. |

Three names in the brief do not match the game:

- **Chicago is not a city of its own.** It is the east third of the Tokyo level ("Chicago Molar Acid
  Lab"), and the globe calls that level "Tokyo & Chicago".
- **"Pulse" is not an ability players see.** The code uses the word for the Dye Scan's wave. The game's
  fourth tool is the Fluoride Surge. This plan reads "Pulse" as the Surge.
- **There are no lyrics.** Every song is instrumental, and the only speech is the 2-Minute Brush coach.

### 2.2 Levels

| Level | Place | Par | What makes it different | Gaps that need the floss |
| --- | --- | --- | --- | --- |
| `world_1` Plaque City | Toronto | 270 s | Grooves and gumline | 2, one needed to cross |
| `world_2` Gumline Crescent | New Orleans | 300 s | Standing still while brushing makes gums sore | 2, one per divider |
| `world_3` Neon Acid Clock | Tokyo, and 1940 Chicago | 300 s | Sweet sips turn the street acid; brushing waits until it recovers | 3 in one wall |
| `world_4` Fluoride Coast | Accra, and Colorado Springs | 315 s | Acid splashes return every 14 s; Miswak springs armour the enamel | 3 in a loop |
| `world_5` Slime Dome | Station Aurora, in orbit | 330 s | Slime domes must be cut with floss or Surge | 2 into the core |
| `pulp_rescue` | Toronto's skyline | 90 s clock | Clean 85% before time runs out | None |

Three more gaps (in Toronto, New Orleans and Pulp Rescue) are optional and can be walked round.

### 2.3 What the VR edition has, and what it lacks (read)

| Area | Works today | Missing |
| --- | --- | --- |
| Sessions | Enter and leave VR, keep the run, pause when the headset is off, passthrough on Quest | A public address; offline use; a target frame rate request |
| Input | Two controllers | Hands; gaze-and-pinch; one-hand play; left-hand mode. Without controllers the run pauses and asks for them |
| Movement | Smooth driving at three speeds; snap turns of 30° or 45°; smooth turn; vignette; recentre resets eye height | Walking, teleport, standing mode |
| Cockpit | Seated cab with a drawn stick and lever that copy the player's input | Controls the player can take hold of |
| Tools | Triggers and buttons | Brushing, flossing and pouring by hand; wrist menu |
| Places | Six levels; a table-top map of the city; city finales and the ending | Prologue, Home, Practice |
| Sound | Synth score and effects, panned left and right | Recorded songs, spatial sound, captions |
| Text | One English set | About 142 of 149 player-facing VR strings (a rough count) are not in the translation catalogue, and nothing in VR picks a language |
| Accessibility | Reduce Motion, haptics switch, volumes | Captions, high contrast, text size, one-hand and left-hand play |
| Art | Own shaders for enamel, gum and paint; 10 props, five of them textured landmarks | Section 4: teeth that read as teeth, reflections, baked light, compressed textures, detail levels |

**How it looks now** (ran: each level's opening view, in a desktop browser). It is clean and colourful, but
closer to a toy than a place. At the start of a level one flat colour of plaque film fills most of the
view. In the opening view only Tokyo shows shapes that read clearly as teeth. Most buildings are plain
blocks beside one detailed landmark. Light is even, with little shadow where things meet the ground.

### 2.4 Uncommitted work

On the day of this audit the checkout held VR work that was not committed: 26 changed files (about 2,100
added lines) and 17 new files and folders (about 9,100 lines of code). It adds the city finales and victory screens, wayfinding,
comfort settings, haptics, a fix for getting stuck between teeth, and a trial "museum arch" look for
the first city. It also changes the shared sound engine and the shared finale stage, so committing it
to `master` would change the published web game too. It was left exactly as found. Milestone 2 edits the
same files, so it should not start until that work is committed or set aside (section 10).

**Settled 17 December.** The work was reviewed twice, its faults fixed, and it became one app with the rest.
Its city and Grand Ending shows copied the flat game's painted stage and were replaced by flights (4.5).
What the removed code (`FinaleWorld.ts`, `finaleBake.ts`) was there to do, and what does it now:

| Requirement | Now |
| --- | --- |
| Move the viewer between places without discomfort: at most 1 m/s and 0.5 m/s², never tilting | The player starts the flight. It never rolls or pitches and is capped at 14 m/s, 6 m/s² and 30° of turn a second, with still views instead for anyone who wants them, and by default under Reduce Motion |
| Each city's own celebration (fireworks, beads, balloons, meteors), without making garbage while it plays | Fireworks, lanterns, ring lights and the city's own sign, drawn from fixed pools |
| A 3D Starlight Sparkle molar with the cities' emblems | The sparkling hero tooth that opens its eyes and hugs the player at the end of the Grand Ending |
| A calm place to read the report | The report opens in front of the same tooth, at the end of the flight |

### 2.5 Checks run for this audit (ran, with the uncommitted work in place)

| Check | Result |
| --- | --- |
| Type check | Pass |
| Unit tests | Pass: 174 files, 4,886 passed, 1 skipped |
| Web build, VR build, VR test build | All build; chunk-size warnings only |
| Translation extraction check | Pass, 1,284 strings. It does not look at VR code |
| VR draw budget, Toronto, emulated Quest 3 | Pass in all 7 scenes |
| VR shader warm-up | Pass: 48 programs, and nothing compiles or uploads mid-play |
| VR build served from `vr/` inside the web build | Loads and draws with no errors |
| The same page offline after one visit | **Fails:** the web game's offline worker answers with the flat game's page, which shows blank |
| Full browser run, Apple builds, any headset | Not run |

**Draw calls in every level** (ran). The repository's own budget check only looks at seven spots in Toronto.
For this audit every level was measured from a grid of places a player can reach, looking in eight
directions from each: 3,208 views, both eyes, at the start of a level with nothing moving. Foam, germs and
effects come on top.

| Level | Most draw calls | Views over the 120 limit | Most triangles |
| --- | --- | --- | --- |
| Toronto | 112 | 0 of 656 | 213,810 |
| New Orleans | **130** | 15 of 512 | 218,790 |
| Tokyo and Chicago | **138** | 14 of 600 | 222,102 |
| Accra | **130** | 12 of 576 | 224,898 |
| Station Aurora | **146** | 80 of 640 | 221,514 |
| Pulp Rescue | 96 | 0 of 224 | 154,602 |

So four of the five cities broke the limit the project set itself, and no test noticed. Since then the
skylines and scenery are merged: the cockpit draws 82 to 92 calls and at most 248,806 triangles in every city
(ran, 17 December). Milestone 2 still has to put that check in the suite for every level.

## 3. How each idea maps to VR

| Idea | Today | Plan | Milestone |
| --- | --- | --- | --- |
| **The best graphics, to wow people** | Clean but toy-like | Section 4. The look is proved on one corner first, then every city is built to it | 2, then all |
| Stand inside the mouth city, teeth as buildings, gums as terrain, germs life-size | The city is already life-size (1 unit is 1 metre), seen from the cab | Keep the cockpit as the main view. Add **walking**: step out of the cab and play the same level on foot | 2, 4 |
| One hand is the brush, and real scrubbing scores | Trigger | Brush strokes (3.2) | 2 |
| The other hand is the floss, pulled between two teeth | Button | Floss pull (3.2) | 2 |
| Rinse is a two-hand pour | Button | Two-hand pour that fires the Surge | 2 |
| Dye Scan and Pulse on a wrist menu | Trigger or X; B | Wrist menu with Dye Scan, Surge and Pause. The buttons keep working | 2 |
| Same gestures with hands only | Not possible | One gesture engine fed by controllers or hands | 2 |
| Seated cockpit with a physical stick and throttle, plus standing | Seated, drawn controls | Stick and throttle the player can hold; a standing helm | 5 |
| Pick up the crystal and turn it | Not built | Prologue in VR (3.4) | 3 |
| Home, score report and songs in VR, spatialised | Score and finale exist; no Home, no recordings | Sections 3.4 and 3.5 | 3, 6 |
| Gaps need the floss | Enforced for driving | Same rule for walking, teleporting and stepping in the room (3.3) | 2 |
| Owner's notes: easier turning, no getting stuck, calmer brush, clear zone and victory moments, easy travel between sections | Addressed in the uncommitted work | Check on a headset, then keep | 2, 4 |
| Owner's notes: real teeth and gums, tried in one city first, starting as a museum model and ending as a living mouth | Trial look in the first city, off by default | Feeds the finished corner in section 4. If that is liked, each city gets its own arch | 2, 4 |

### 3.1 Two ways to play one level

**Cockpit** stays as it is and stays the default. **On foot**, the player becomes the piece the
simulation moves: same position, same collision, same tools, same score. One simulation means one set of
rules and tests, and a run can switch between the two at any time.

Walking is slower than driving. In the automated runs at the slowest cab speed (3.5 m/s, the default)
every level can be won, but with little room in two of them: Pulp Rescue at 86.5 of 90 seconds, and Slime
Dome at 348.9 seconds against a par of 330. VR will therefore get its own par times and rescue clock. The
flat game's numbers do not change.

### 3.2 Gestures

Pure functions take hand positions over time and return the same commands the buttons send today. The
numbers are starting points, to be tuned on a headset.

| Gesture | Counts when | Without the motion |
| --- | --- | --- |
| Brush stroke | The brush tip is within 35 cm of a surface and reverses direction after at least 4 cm, at least twice a second. Waving in the air does nothing | Hold the trigger or a pinch |
| Floss pull | Take hold at a glowing gap, then pull 25 cm along it | One button, or pinch the gap |
| Pour | Both hands close together tip past 60° for 0.4 s, with the Surge meter full | Wrist button, or one hand |
| Wrist menu | The inside of the wrist faces the eyes for 0.3 s | Menu button, or look at the panel and pinch |

The simulation decides "moving" from HYDRA-1's own speed, so a player who stands still and brushes
properly would be scored as if the brush were still, and would make gums sore in New Orleans. The
fix is one optional input, the brush's own speed. The flat editions never send it, so their results
stay the same and the shared parity tests must pass unchanged.

### 3.3 No way round the floss

- Walking uses the same walls as driving.
- A teleport is refused unless the target can be reached on foot without a zip. The reachable areas are
  worked out once per level from the same wall list.
- If the player physically steps through a wall, the view fades and the game leaves them on their own
  side.
- Tests try every gap that separates two areas, in every level, by all four ways of moving.

### 3.4 Prologue and Home

- **Prologue.** The crystal floats within reach. The player takes it by hand, controller or
  gaze-and-pinch, turns it and passes it between hands. The four steps and their words stay the same, so
  the existing translations are used. Nothing advances by itself, and Skip is always in view.
- **Home.** A room in orbit: the globe in front with a pin per city, the bask teeth to one side, the
  upgrade lab to the other, the Starlight Sparkle overhead, and settings on a panel. Today's table
  becomes the place where a chosen city unfolds.
- **Left out of VR, on purpose:** the 2-Minute Brush, its reminders and Sync Codes. Nobody should brush
  their real teeth in a headset. A Practice corner on large model teeth, using the gesture engine, stands
  in for it and never records a real brushing.

### 3.5 Sound, songs and captions

- The published VR page streams the recordings that the web game already serves, so nothing is stored
  twice. A store package would have to carry its own 43 MB.
- Songs play from two places in the city, over a quieter plain bed so they never drop out when the player
  turns. At most 8 sounds use full 3D positioning at once; the rest are panned.
- All sound stops or ducks at the end of a level, on pause and when the headset comes off, as the flat
  game does now. Tests cover each case.
- Captions cover speech and the sounds that carry meaning: a zone sealed, a helper awake, the Surge
  ready, acid rising. There are no lyrics to caption. A song with words would need a timed text file
  before it could ship.

### 3.6 Web address, offline use and clear messages

- The VR page is published at `vr/` beside the web game, built by the same workflow. Only the GitHub
  Pages build adds it, so the Windows and Android packages, which wrap the web build, stay the same.
- It gets its own offline worker. The web game's worker also needs one small change, so that an
  offline request for the VR page never shows the flat game.
- With no headset the page already says "Preview only: this browser has no VR headset to use." Each
  reason gets its own plain message: no WebXR, no headset, permission refused, hands switched off.
- **VR is web only.** The iPhone, iPad, Mac, Apple Watch, Android, Wear OS and Windows apps do not get
  it.

## 4. The look

The aim is that someone puts the headset on, looks up, and says "wow" before they have done anything.

### 4.1 What will do it

In order of effect for the cost:

1. **Teeth you would recognise.** Towering molars with real cusps, grooves and scalloped gums, instead of
   raised plates. The level's walls and paths stay where they are, so play does not change.
2. **Enamel that looks wet and alive.** A sharp moving highlight, a reflection of the city around it, and
   a warm glow where the edge is thin. Thickness is worked out ahead of time and stored in the model, so
   the headset does little extra work.
3. **Glossy gums** with a film of moisture that catches the light as the player moves.
4. **Light with a time of day.** Each city gets its own, baked in ahead of time with soft shadows where
   things touch: Toronto at sunrise, New Orleans at lamplight, Tokyo in neon on a wet street, with a
   1940s laboratory glow in its Chicago third, Accra in sun off the sea, and Station Aurora by the
   light of the Earth.
5. **Germs with character.** Jelly bodies with a bright rim, eyes that follow the player, and a squash and
   pop when brushed.
6. **Big moments.** Foam that piles up, a rinse wave that rolls past on both sides, dye that spreads along
   the street, and a sealed zone that lights the city block by block. The flat finales keep their timing; VR has its
   own endings (4.5).
7. **A first view per city**, composed for standing still and looking up.
8. **Sharpness.** Smooth edges always on, highlights that do not shimmer, and text drawn at the headset's
   own resolution. In a headset this matters as much as any effect.

### 4.2 Where the room comes from

- **Triangles are cheap and mostly unused.** The VR edition draws at most 225,000 for both eyes. Meta's
  guide for native Quest 3 and 3S apps suggests 1.3 to 1.8 million (docs, 2024; written for Unity, so a
  guide and not a promise in a browser). Better shapes are the best use of that room.
- **Pixels are the limit.** At street level the enamel shader covers about half of each eye. New detail
  goes into models and baked textures, not into more work per pixel.
- **Draw calls cost JavaScript time,** and the installed Three.js draws everything once per eye. New art
  is merged and instanced, so the count stays close to today's.

### 4.3 Two quality levels

**Standard** runs on Quest 3S and Quest 3. **High** is for Vision Pro and PC VR: a sharper picture, denser
foam and finer detail. The game picks one at the start and shows which in settings, where the player can
change it. It never changes quietly.

### 4.4 The finished corner

In Milestone 2, one corner of Toronto is built at final quality: two real teeth with a gap between them, a
gum edge, one germ, one landmark, foam, and baked morning light. Two things must then be true together:
the owner says yes to the look in a headset, and it holds at least 72 Hz on a Quest 3S. That corner becomes
the standard for the prologue, Home and every city. If the two pull apart, the frame rate wins and the art
is reworked, because dropped frames spoil the effect and make people ill.

### 4.5 The endings: a flight, not a show

A city's ending puts the player in the cockpit at the water's edge. They press A to take off, skim the
lagoon, pass close by the city's landmarks, climb the mountain, and fly through a tunnel of rings made of
teeth, each ring inside the last, to the sparkling tooth on the far side. It is first person all the way.
The Grand Ending flies a world made of the best of all five cities, more slowly, and ends in a hug.

| Flight, whole route, both eyes (ran, emulated Quest 3) | Most draw calls | Most triangles |
| --- | --- | --- |
| Toronto | 42 | 243,446 |
| New Orleans | 42 | 236,187 |
| Tokyo and Chicago | 42 | 226,853 |
| Accra | 42 | 179,852 |
| Station Aurora | 40 | 197,236 |
| Grand Ending | 42 | 194,278 |

The buildings, boats, trees and teeth are new 3D models, made once with a paid service on the owner's account
and stored in the repository; `docs/vr-assets.md` lists each one. The playable mouth's teeth and gum ridge are
rebuilt the same way and drawn with the game's own enamel and gum shading. How it looks and feels in a real
headset has not been checked yet.

## 5. Budgets

The lowest target is **Quest 3S**, as in the earlier plan. Quest 2 is not a target.

### 5.1 Frame time

| Part of a frame | At 90 Hz | At 72 Hz |
| --- | --- | --- |
| Whole frame | 11.1 ms | 13.9 ms |
| Input, gestures, simulation and effects | 2 ms | 2 ms |
| Scene update and draw calls (CPU) | 3.5 ms | 4.5 ms |
| Graphics chip, both eyes | 8.5 ms | 11 ms |

The CPU and graphics rows run side by side. These splits are proposals until Milestone 2 measures them.
Meta asks for at least 60 frames a second, recommends 72, and suggests a close look at game logic over
2 ms (docs).

### 5.2 Each scene, both eyes together

| Scene | Draw calls | Triangles | Live particles |
| --- | --- | --- | --- |
| **Today's limit:** city from the cockpit and flight | 120 | 400,000 | none set |
| City, from the cockpit or on foot | 150 | 750,000 | 600 |
| Finale | 150 | 750,000 | 1,000 |
| Home | 110 | 500,000 | 300 |
| Prologue | 60 | 250,000 | 300 |
| Practice | 80 | 350,000 | 300 |

Today's limit stays in force, and is checked in every level, until the finished corner has been timed on a
Quest 3S. The lower rows then replace it, adjusted to what was measured. Because four cities are already
over 120 calls (2.5), Milestone 2 also merges their scenery. High quality may use twice the triangles
and particles.

In every scene: at most 56 shader programs, none compiled after the warm-up; one directional light plus
ambient; no real-time shadow maps; no full-screen effects, because they switch off foveated rendering
(docs); framebuffer scale 1.0, with 0.9 as a setting.

### 5.3 Assets

| Asset | Limit |
| --- | --- |
| First download | 8 MB, without songs. The whole VR build is 19 MB since the flights were added, and the page stores all of it for offline play after it opens |
| Added per city | 6 MB |
| Texture memory per scene | 128 MB, as KTX2 |
| Largest texture | 2048 × 2048 |
| Tooth | 15,000 triangles near, 4,000 at middle distance, 800 far |
| Landmark | 20,000 near, 5,000 at middle distance, 1,000 far |
| Germ | 3,000 near, 500 far, always instanced |
| Pair of hands | 8,000 |
| Sounds at once | 8 positioned, 16 panned |

### 5.4 How the budgets are held

Headless runs check counts: draw calls, triangles, programs, download size, and memory left behind after
visiting every level. They cannot show that a frame rate holds. A small timer in the test build will
record frame times on the headset, show them on screen and save nothing.

## 6. Standards

| Standard | How it will be met |
| --- | --- |
| Frame rate | Section 5. Ask for 90 Hz where the headset offers it, else 72 |
| Comfort | Teleport and smooth movement, snap and smooth turns, optional vignette, seated and standing, height reset. The cab never tilts, and the zip is a short blink. The finale's drifting camera stays off unless chosen |
| Accessibility | One-hand play, left-hand mode, captions, high contrast, text size, remappable actions, adjustable time limits, mono sound, nothing flashing more than three times a second. Follows the W3C XR Accessibility User Requirements |
| Quest guidelines | Performance and comfort checks added to `docs/vr-qa.md` |
| Vision Pro | Look-and-pinch for every panel and object; targets large and well spaced |
| Privacy | Nothing is collected. Hand and head positions are used for the current frame and the last second of gesture, then dropped. A test keeps storage and network calls out of the gesture code |
| Languages | VR code joins the extraction script, every drawn line goes through the translator, and VR follows the browser's language with a choice in settings. A test fails if any language misses a VR string |

**Cannot be met, or not yet certain:**

- **"No dropped frames"** cannot be shown without a headset. Until one is timed, every performance claim
  is about counts only.
- **Voice control and screen readers.** A WebXR scene has no accessibility tree for a screen reader, and
  this audit found no offline speech recognition to rely on. Spoken prompts may be possible if the
  headset's browser has voices; that is untested.
- **Vision Pro has no controllers in this plan.** No documentation was found for controller input to
  WebXR in its Safari. Passthrough is also unavailable there (docs).
- **Vision Pro testing** needs a real one. Apple notes that WebXR may not draw in the visionOS 27
  simulator (docs).
- **PC VR** should work in desktop browsers with WebXR, but nothing has been tried.

## 7. Build order

Every milestone ends with the type check, the full unit tests, both builds, the translation check, the VR
browser run, and a comparison showing the flat web build has not changed except where this plan says so.

| # | Work | Done when |
| --- | --- | --- |
| 1 | This plan | Committed |
| 2 | **Foundation.** Settle the uncommitted work. Publish at `vr/` with its offline worker. One input layer for controllers, hands and look-and-pinch. The gesture engine. Walking, teleport and reachable areas. Left-hand, one-hand, seated, standing and height settings. **The finished corner** (4.4) as the test scene, with a frame timer | Each way of playing can drive, walk, brush, floss, pour and open the menu in an emulated headset. Every gap holds. **On a Quest 3S the corner holds at least 72 Hz for 15 minutes, and the owner approves the look** |
| 3 | **Prologue and Home**, to the corner's standard | A new player goes from the crystal to Home to a city with each input type, and can skip and replay |
| 4 | **Cities**, one commit each, with their final art and light: Toronto, New Orleans, Tokyo with Chicago, Accra, Station Aurora, then Pulp Rescue | Each can be won from the cockpit and on foot, inside budget, with its finale, and matches the corner's standard |
| 5 | **Ship.** Stick and throttle to hold, with springs and haptic notches; standing helm | Driven from start to seal, seated and standing, by controller and by hand |
| 6 | **Sound, captions, languages** | Songs, spatial sound and captions in every level; no VR string missing in any language |
| 7 | **Graphics and performance pass.** High quality level, big moments, first views, texture and detail-level tuning | Every scene inside budget and timed on the headset. The owner walks every city and approves it |
| 8 | **Final check**, recorded in `docs/vr-qa.md` | Every level on every target device, every comfort and accessibility setting, and every flat build |

New tests, by milestone: input mapping, gesture scoring from recorded hand paths, gap rules, and draw
budgets for every level (2); prologue and Home flow (3); a full run of each level on foot (4); sound
stopping at level end and on pause, and translation coverage (6).

**Assets.** New models are glTF 2.0, with sources in `assets-src/vr/models/` and a row each in
`docs/vr-assets.md` for origin and licence. The ten existing props keep their compact format and their
record in `src/quest/assets/props/LICENSES.md`, which the new log will link to.

## 8. Risks

| Risk | What we do about it |
| --- | --- |
| The best look and a steady frame rate pull against each other, and no Quest 3S timing exists yet | Prove both on one corner before building more. If it misses, cut work per pixel first, then effects, then scenery |
| New art takes longer than new code | The corner sets one kit of teeth, gums and light that every city reuses in its own colours |
| Two sets of work in the same files; `src/quest/main.ts` alone is 4,421 lines | Settle the uncommitted work first. New systems go in their own modules |
| Walking makes some people queasy | Teleport is the default on foot, the vignette is on, the cockpit stays the main view |
| Hand tracking loses fast strokes | Wide thresholds, short gaps forgiven, hold-to-brush always available |
| Gesture scoring changes the shared simulation | Optional inputs only; shared parity tests must pass unchanged |
| A mistake in the web game's offline worker reaches players who cannot refresh it away | One small change, tested offline in real browsers before it ships |
| Chinese, Japanese and Korean text drawn in VR depends on the headset's fonts | Check in Milestone 2; ship a cut-down font if needed |
| Large model sources bloat a public repository | 5 MB per source file, 60 MB in all |
| The trial look and the plain look both need upkeep | The approved corner replaces both |

## 9. Where the brief differs from earlier decisions

The brief is newer, so it is followed unless the last column says otherwise.

| Earlier decision | Brief | This plan |
| --- | --- | --- |
| A separate Quest store app; PC VR out | A web page for Quest, Vision Pro and PC VR | Web page first. The store package stays possible later |
| Hands off until they have something to do | Hands required | Hands on when the gesture engine lands |
| The cockpit is the main view | Hand brushing and flossing | Both: cockpit by default, walking added |
| Compare with Unity before going further | Extend the current engine | Unity comparison dropped unless the headset timings fail |
| Paid 3D services allowed for models | No paid services | The game itself uses no paid service, account or key. Meshy made the new models once, on the owner's account, cleared by the owner on 17 December |
| Own compact model format | glTF 2.0 for new assets | glTF for new ones |
| Separate VR save, no Sync Codes | Not mentioned | Kept |

## 10. Decisions for the owner

1. **More ideas.** The graphics idea is in. Anything else replaces the matching row in section 3.
2. **The uncommitted VR work.** Settled (2.4).
3. **A headset session** in Milestone 2 to judge the finished corner, on a Quest 3S if possible, and a
   Vision Pro later if one can be borrowed. Neither the look nor the frame rate can be signed off
   without one.

Unless told otherwise: "Pulse" is the Surge, Chicago stays inside the Tokyo level, and the cockpit stays
the default view.

## 11. Sources

Documentation read, not tested:

- Meta: [performance requirement](https://developers.meta.com/vr/resources/vrc-quest-performance-1/),
  [draw call and triangle guide for native apps](https://developers.meta.com/horizon/documentation/unity/unity-perf/),
  [WebXR performance workflow](https://developers.meta.com/vr/documentation/web/webxr-perf-workflow/),
  [WebXR best practices](https://developers.meta.com/vr/documentation/web/webxr-perf-bp/),
  [frame rates](https://developers.meta.com/vr/documentation/web/webxr-frames/),
  [foveated rendering](https://developers.meta.com/vr/documentation/web/webxr-ffr/)
- Apple: [natural input for WebXR](https://webkit.org/blog/15162/introducing-natural-input-for-webxr-in-apple-vision-pro/),
  [visionOS 27 release notes](https://developer.apple.com/documentation/visionos-release-notes/visionos-27-release-notes)
- W3C: [XR Accessibility User Requirements](https://www.w3.org/TR/xaur/)

In this repository: [`quest-plan.md`](quest-plan.md), [`quest-cockpit.md`](quest-cockpit.md),
[`xr-implementation-plan.md`](xr-implementation-plan.md),
[`accessibility-audit.md`](accessibility-audit.md).
