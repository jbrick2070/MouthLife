# MouthLife Quest: six new ideas for the next two sprints (art and game-feel lead)

Read-only study of `/private/tmp/mouthlife-quest` (branch `quest`, head 761c676), the G1 seat
pictures in `scratchpad/g1/` against `g1/before/`, and the prop sheet
`comfy3d/batch2/previews/threejs_r174_batch2_vc.png`. Nothing was built or run. Costs are estimates
from the code; the smoke script's budget rows decide.

Not re-proposed: G1, G2, G3, Q3c, and Q6–Q9 (haptics, zip tunnel, dash map, hatch, practice, finale
flight, Home, languages). Where an idea touches one of those, it says where the line is.

## 0. What the seat tells me after G1

1. **The cab now looks like a place** (`g1-cab-parked-toronto.png`, `g1-dash-closeup.png`). The work
   left is in front of the nose.
2. **The game is silent.** `src/quest` has no audio at all. `bursts.ts:5-6` and `run.ts:12` both
   say "left out: the sounds". The web game has a full synth engine
   (`src/engine/audio/SoundEngine.ts`) with a cue for every event. No planned slice wires it. Q4's
   first check is "hear contact" (quest-cockpit.md §6, row Q4), and today that check cannot pass.
3. **Scrubbing clean ground and scrubbing plaque look the same from the seat** apart from the film
   edge moving. In `g1-surge-full.png` the bristles stand the same over white enamel as over
   yellow film. The sim reports cells cleaned each step (`actuator:scrub`, `types.ts:384`,
   emitted at `WorldSession.ts:614`), and the Quest ignores it.
4. **The goal line says "follow ➤ Colony!" and nothing in the world points anywhere**
   (`g1-no-art-city.png`; the string is `hudHelpers.ts:338`). The dash map is Q6. Until then the
   only way to find the last dirty patch is to press Y.
5. **Winning a city does nothing you can see.** `mission:complete` is recorded to the save
   (`run.ts`, `attach`) and read only by the test hook (`main.ts:1640`). The finale flight is Q8;
   between now and then a win is a goal-line string.
6. **Budget after G1** (`g1/qa2`, dist-test): 84–100 stereo calls, 139–147k stereo triangles. G2
   and G3 are planned to add about 22–28 stereo calls between them, so after G3 the worst pose
   sits near the 120 gate. **Every idea below is designed for 0 to +2 stereo calls**, by joining
   an existing instanced draw, and says what it gives back if G3 lands heavier than planned.

Rules I am holding for every item: Quest-local files only; shared code is imported, never edited;
new layers get a `QuestTestLayer` name (`main.ts:317`) and an on/off diff; `if (TEST_HOOKS)` only;
no first-use program link or texture upload after prewarm (`prewarm.ts`, `main.ts:989`); Reduce
Motion gets a static version, not nothing; five-point stars from `fivePointStar.ts:8`; no new text
beyond the existing goal line.

---

## 1. The cab has a voice (sound; gameplay feel)

**From the seat.** Pull the trigger over plaque and you hear a soft foamy swish that speeds up as
you drive, with a small in-key chime each time cells come clean. Over clean enamel the swish stays
and the chimes stop, so your ears tell you the pass is wasted. A seal rings a short rising chord,
floss snaps, the rinse washes outward, a germ bump boings, Surge-ready pings, each city has its own
quiet music, Tokyo's music tightens when the acid clock is low, and a win plays an ending phrase.

**Why it matters in VR.** Sound is half of presence and the cheapest feedback there is: zero draw
calls, zero fill. It is also the only feedback that works while the player is looking somewhere
else, which in a headset is most of the time. Q4's "hear contact, tell it from an already-clean
pass" needs it.

**What exists.** Everything, on the web side. `SoundEngine` (`SoundEngine.ts:78`) is a self-contained
Web Audio synth: `updateScrub` (`:1347`, chimes only when `newlyCleaned > 0`),
`playDistrictSealed` (`:1058`), `playFlossSnap` (`:1024`), `playIonRinseWave` (`:1037`),
`playMutansBoing/Pop` (`:1249, :1254`), `playSurgeReady` (`:1260`), `playAcidSip/Warn`
(`:1106, :1230`), `playMissionEnd` (`:1313`), `setWorldContext` (`:805`), `setAcidTension`
(`:846`), `setUrgency` (`:839`), `setPaused` (`:568`). The web wires them in `src/main.ts:479-772`.

**Technique.**
- New `src/quest/cabAudio.ts`: `wireCabAudio(bus, session, sound)` mirroring `wireBursts`
  (`bursts.ts:23`), one subscription set per run, returned unsubscribe pushed to `owned` beside the
  bursts (`QuestStage.ts:326`) or attached in `showCity` beside `run.attach` (`main.ts:940`). It
  takes a narrow `CabSound` interface (the dozen methods above) so vitest can pass a recorder.
- One `SoundEngine` for the page, built with the Quest's prefixed storage (`save.ts:17`,
  constructor at `SoundEngine.ts:155`) so audio prefs never touch web keys.
- Unlock inside the Enter-VR click (`onButton`, `main.ts:902`) with `unlockOnGesture()` (`:238`).
- Scrub: after each `session.step` (`main.ts:1152`), call `updateScrub({ active: input.scrubHeld,
  probeSpeed: session.probeSpeed, newlyCleaned, cleanRatio })`, taking `newlyCleaned` from the
  step's `actuator:scrub` event.
- Pause, XR blur and session end call `setPaused(true)` and `stopScrub()`; this slots into Q3c's
  pause path without changing it.
- No spatial audio in this slice. The engine's context is private and its pans are fixed. Scrub,
  floss and rinse are HYDRA-1's own noises, so centre is right for them. Head-relative panning of
  far events is a later, separate item.

**Cost.** 0 calls, 0 triangles, 0 fill. CPU: a few oscillators; the 60 Hz scrub update is the same
as the web's.

**Checks (each can fail).**
- Vitest `questCabAudio.test.ts`: drive a real `WorldSession` over dirty then clean ground with a
  recording `CabSound`. Dirty pass: `updateScrub` calls with `newlyCleaned > 0` ≥ 1. Clean pass:
  exactly 0. A seal gives exactly one `playDistrictSealed`; remounting a city and emitting on the
  old bus gives 0 calls (no stale listeners). Control: with the wiring removed, every count is 0.
- Vitest: pause → `setPaused(true)` and `stopScrub` before the next step; resume → `setPaused(false)`.
- Smoke: add `audio` to the hook (`getDebugInfo()`, `:468`, plus the wrapper's per-cue counters).
  After the Enter click `ctxState === 'running'` (Chromium runs the context under `--mute-audio`,
  `smoke.mjs:74`); before it, `uninitialized`. After the existing drive-to-a-seal round the counter
  for seals equals the count of `district:sealed` in `run.events`. During a held blur the scrub
  counter does not advance.
- Build: `dist-quest` size delta reported; the test fails if any music recording file appears in
  `dist-quest` that was not approved (see risks).

**Risks.**
- `SoundEngine` mutes itself when the document is hidden (`syncHiddenState`, `:192`). An immersive
  session may or may not report hidden on the Quest browser (`loop.ts:1-3` notes the web clock's
  visibility handling does not run there). Desk cannot settle this; Q4 must listen first thing. If
  it mutes, the Quest-side fix is `setAppBackgrounded(false)` plus driving `setPaused` only from XR
  visibility.
- The engine can stream bundled recordings (`MusicTrackDeck`). Decide before coding: synth music
  only (smallest, my recommendation for now) or ship the recordings (storage).
- Chimes heard for an hour: the engine already throttles (`:1387`) and jitters level (`:61`).
- Volume control in the headset comes with Home (Q9); until then system volume only.

---

## 2. Scrub feel: the brush answers, and a streak builds (moment-to-moment)

**From the seat.** Over plaque the tufts splay and buzz, flecks fly backward off the film, and the
scrub lever in your right glove rattles. Over clean enamel the tufts stand straight and still and
nothing flies. Keep sweeping dirty ground without stopping and a row of five small lights along
the boom fills one by one; let it lapse and they drain. Under Reduce Motion the tufts lean (a
static pose) and the lights still fill.

**Why it matters in VR.** The player does one thing for 90% of a run. That thing must feel
different when it works. The brush head is the nearest moving object to the eye (1.5 m), so small
motion there reads strongly and costs nothing. The streak row gives a reason to plan a continuous
line through a district instead of dabbing, which is also the correct brushing habit.

**Technique.**
- A Quest-local `scrubFeel.ts` (pure): takes `newlyCleaned` per step and returns a smoothed
  `bite` in 0..1 (attack 60 ms, release 180 ms). Fed after `session.step` (`main.ts:1152`) from the
  same `actuator:scrub` read as idea 1.
- Tufts: `closeUp.ts` already owns the cab tuft geometry (`:397`, swapped at `:490`). Add a vertex
  attribute (height 0 at root, 1 at tip) and patch the tuft material once, before prewarm, with the
  existing anchor mechanism (`patchShaderSource`, `streetShader.ts:130`): tip displaced outward by
  `uBite * 0.25 * height²` plus a 30 Hz sideways buzz of 4 mm, phase by instance id. Buzz amplitude
  is 0 under Reduce Motion; the splay stays. Off at the table by the same switch the close-up uses.
- Flecks: `moundPopBurst` (`bursts.ts:18`) is the only film-coloured spray. Add `scrubSpray`: while
  `bite > 0.3`, at most 6 flecks a second from the existing particle pool, velocity opposite the
  probe's travel, film colour (`palette.matureBiofilmHex`, as `QuestStage.ts:473`). Same instanced
  draw as every other spark.
- Lever rattle: `CabControls.update` (`main.ts:1228`, `cabControls.ts:133`) gets `bite`; the lever
  angle gains ±1.5° at 25 Hz scaled by it.
- Streak lights: the sim already keeps the number. `session.scoring.getSynergyMultiplier()`
  (`ScoringEngine.ts:45`, `WorldSession.ts:103`) rises while sweeping and decays. Five jewels join
  the lamp batch (`cabLamps.ts`, same merged emissive mesh and halo instancing as the three status
  jewels), placed on the binnacle hood's right edge, lit by `(mult − min) / (max − min)`. Read at
  the 10 Hz panel tick with the gauges (`main.ts:1243-1245`). Display only; the score is the sim's.
- Haptics are Q6. `bite` is the value Q6 should drive them from; expose it, do not pulse here.

**Cost.** 0 calls (tufts, sparks and lamps are existing draws). About +40 triangles for five
jewels. Fill: at most 6 more small sparks. One patched program replaces the tuft's, so program
count is unchanged.

**Checks.**
- Vitest: `scrubFeel` envelope (0 → rises within 4 steps of cleaning, back under 0.05 within 20
  steps of none); streak mapping at min, mid and max multiplier lights 0, some, 5.
- Vitest: the tuft patch's anchor exists exactly once (the patcher throws otherwise) and the
  unpatched source is restored byte for byte, as `questStreet.test.ts` does.
- Smoke, same pose and pinned visual clock, two frames: scrubbing on wiped enamel (existing wipe
  hook) and scrubbing on film. The tuft box's max change between them ≥ 60, and the hook reports
  the tip spread larger on film by ≥ 30%. Control: with `uBite` forced to 0 the difference is
  under 10. This is the Q4 "tell it from an already-clean pass" check, measured.
- Smoke: spray count over 2 s of scrubbing clean ground is exactly 0; over film ≥ 4.
- Smoke: streak jewels 0 lit at mount; after the autopilot's continuous sweep ≥ 3 lit
  (`colourShares` on each jewel's box, as the Surge jewel check); after 6 s idle, 0 lit.
- Reduce Motion: two frames 1/60 s apart are identical in the tuft box while scrubbing film, and
  the box still differs from the clean-ground frame (the static lean is there).
- Budget rows unchanged in calls.

**Risks.**
- The tuft material is shared with the table through the batch; the patch must sit behind the
  cab switch and be applied before the first compile, like the near fade.
- A buzzing object at 1.5 m can irritate. Amplitude is millimetres and frequency fixed; Q4 decides
  whether to halve it.
- Synergy decays on its own schedule in the sim; if the row drains too fast to read, show a
  2-second peak hold on the Quest side rather than touching the constant.

---

## 3. Follow the light: a goal you can see from the seat (goals, comfort, no text)

**From the seat.** A thin column of soft light stands over every colony still to restore in the
district you are in, visible over hills and mounds. A small needle on the binnacle always points
at the nearest thing left to do: the nearest open colony, else the dirtiest patch left in this
district, else the nearest unsealed district. When a district is one sweep from sealing the needle
glows gold. In a city with no art this is what makes the bare plain navigable.

**Why it matters in VR.** Looking for the last 2% of plaque by turning in place is the most
nauseating thing this game can ask for, because snap turns are the only way to look behind. A
direction cue cuts turning. It also replaces the "➤" in the goal line, which points at nothing.
The dash map (Q6) answers "where is everything"; this answers "which way now" and stays useful
after Q6.

**Technique.**
- New pure module `src/quest/guide.ts`: `nextGoal(session, cabHeading)` returns
  `{ kind: 'colony' | 'dirt' | 'district', x, z, bearingRad, nearlySealed }`.
  - Colonies: `session.sites` (`WorldSession.ts:157`) filtered as the goal line does
    (`panelModel.ts`, `objectiveInput`: not restored, district not sealed).
  - Dirt: a coarse 16 × 8 histogram of dirty cells over the grid, rebuilt one district per panel
    tick (10 Hz, `main.ts:1238`), using the same cell read `selectMounds` uses (`mounds.ts:70`).
    Target the heaviest bin in the current district (`zoneIndexAt`, as `panelModel.ts`).
  - `nearlySealed`: district clean ratio within 3% of `DISTRICT_SEAL_CLEAN_RATIO`.
- Needle: a small arrow in the lamp mesh's material on the binnacle, rotated to
  `bearing − cab.heading` and eased with `ease()` (`comfort.ts:38`), so a snap turn swings it
  smoothly. It is one more small moving group, or a rotated instance in the lamp batch (preferred,
  0 calls).
- Columns: instances added to the halo batch from G1.4 (`cabLamps.ts`; G2.3 already adds world
  instances to it). A column is one camera-facing quad 0.25 m wide and 6 m tall, additive, vertex
  alpha fading to 0 at the top, in the colony ring's tint (`pickColonyBeaconTint`, imported at
  `closeUp.ts:27`). Shown only for open colonies in the current district within 40 m; capped at 8.
  They disappear with the ring on `site:restored`.
- Table view: none of it (the table already shows everything).

**Cost.** 0 calls if the columns ride the halo batch, +1 per eye (+2 stereo) if G2 leaves that
batch unable to take tall quads. Triangles: 16 per eye. Fill: 8 columns × about 0.5° wide × up to
20° tall, additive, over sky and far street: under 1% of an eye; guard below.

**Checks.**
- Vitest `questGuide.test.ts`, every shipped cartridge plus the synthetic city: at mount the goal
  is an open colony where the city has colonies; after restoring all in a district it becomes
  `dirt` inside that district; after sealing it becomes the nearest unsealed district; when all
  are sealed it is null. The bearing is checked against hand-placed cases in all four quadrants
  (a sign error fails). The histogram's heaviest bin moves when that bin is wiped.
- Smoke: park, read the hook's needle angle; snap right 30° three times; the needle's angle in the
  cab frame changes by 90° ± 3° the other way and its pixel box moves (max change ≥ 100).
  Control: with the heading subtraction removed the first assertion fails.
- Smoke: `guide` layer on/off at the Toronto spawn: a column's projected box shows ≥ 30% pixels
  brighter by ≥ 40 with the layer on; restore that colony through the existing route and the box
  returns to within 10 of the off picture.
- Smoke, synthetic city: the needle points within 10° of the open colony named in the goal line.
- Fill guard: hook reports each column's projected width ≤ 1° and the count ≤ 8.
- Reduce Motion: needle jumps instead of easing; columns static (no shimmer).

**Risks.**
- Columns over an all-ages city must not read as alarms: soft tint, no blinking.
- The needle is one more thing on the binnacle; it must stay below the bristle sight line
  (the existing sight-line vitest covers new binnacle vertices).
- "Dirtiest bin" can flicker between two equal bins: keep the last target until another is 20%
  heavier.

---

## 4. City complete: a win you can see, a medal, and three stamps per city (goals and variety)

**From the seat.** The last district seals. The music resolves (idea 1), every window on the
skyline is lit, G2's searchlights swing up to vertical, and for six seconds five-point stars
burst in the sky behind the skyline. The goal card on the dash turns over into a medal card: one
to three large five-point stars for the grade, and three round stamps for this city's optional
goals, each a picture, filled if earned. Then the city is yours to drive, clean, with no clock. A
press of A on the medal card takes you to the next city without leaving the seat.

The three stamps give each city its own flavour, using only events the sim already emits:

| City | Stamp 1 | Stamp 2 | Stamp 3 (signature) |
| --- | --- | --- | --- |
| Toronto | city sealed | no germ bumps (`mutans:bumped` = 0) | every colony restored |
| Tokyo | city sealed | no germ bumps | at most one acid sip (`stephan:sip`) |
| New Orleans | city sealed | no germ bumps | no sore gums (`gum:tender` = 0) |
| Accra | city sealed | no germ bumps | no erosion wash (`erosion:wash` = 0) |
| Aurora | city sealed | no germ bumps | every dome opened with floss (`eps:cracked`, `via`) |
| Pulp Rescue | rescued | no germ bumps | 20 s or more left on the clock |

Stamps are only ever shown as earned or empty; nothing is marked failed.

**Why it matters in VR.** A run with no ending feels like a demo. A win that happens around you,
at skyline scale, is the picture people remember and show others. Stamps give a reason to replay a
64 m city, which the design's own risk list calls small (quest-cockpit.md §7).

**Technique.**
- Win moment: subscribe once per run beside the seal flash (`main.ts:960`) to `mission:complete`.
  `won` starts `celebrate.ts`: a 48-instance pool of star quads (geometry from
  `fivePointStarShape`, `fivePointStar.ts:19`), additive, positions on the sky side of the cab
  skyline, life and scale in the vertex shader from a per-instance birth time. If G3.4's glint
  pool has landed, this **is** that pool with a second spawn pattern (0 calls); otherwise +1 per
  eye. The antenna star holds gold (`cabLamps.ts:326`, a held flash).
- Medal card: `DashPanel` already paints a canvas (`dash.paint`, `main.ts:999`). Add a second
  paint path fed by `run.report` (`run.ts`, `QuestMissionReport`): grade → 1–3 stars
  (`ScoreBreakdown.grade`, `types.ts:197`), `newBest` → a ribbon, three stamp glyphs drawn as
  simple shapes in `dashGlyphs.ts`. No new texture; one canvas re-upload at the moment of the win.
- Stamps: new pure `src/quest/stamps.ts`: a per-run counter of the listed events (subscribed like
  `LOGGED` in `run.ts`) and `stampsFor(cityId, counters, report)`. Stored under its own key through
  `prefixedStorage` (`save.ts:17`), merged with OR so a stamp is never lost. The shared save is not
  touched.
- Next city: `run.report.nextWorldId` is already computed (`run.ts`, `recordQuestMission`).
  A on the medal card, after a neutral release, runs the existing Y-style fade and `showCity`
  (`main.ts:925`). This is a bridge, not Home: Home, city choice and erase stay in Q9.
- Not winning (Pulp Rescue timing out): no stars in the sky, a calm card with the stamps so far
  and A to try again.

**Cost.** 0 to +2 stereo calls (star pool). 48 × 8 triangles per eye. Fill: additive stars over
sky only, each under 2°, for six seconds.

**Checks.**
- Vitest `questStamps.test.ts`: table of event streams → stamps per city; a stamp earned once
  survives a later run that misses it; storage keys all start with the Quest prefix; an unknown
  city gets the two generic stamps only.
- Vitest: medal mapping, every `MasteryGrade` → 1..3 stars, and the drawn star outline has 10
  vertices (the four-point guard).
- Smoke: drive the existing autopilot to a full Toronto win (or force the last seal with the
  existing hook, then let the sim emit `mission:complete` itself). Then: the hook lists ≥ 12 live
  sky stars within 1 s and 0 after 8 s; their boxes change by ≥ 120 against the `celebrate` layer
  hidden; the dash card's star row has `colourShares` of gold ≥ 20% in exactly `grade` star boxes;
  the budget row "win celebration" stays ≤ 120 calls and ≤ 250k triangles; program and texture
  counts equal the post-prewarm counts.
- Smoke: press A on the card → the mounted city id equals `report.nextWorldId`, exactly one
  mission recorded in the save (no double award), cab parked, input behind the neutral gate.
- Reduce Motion: stars appear as a static constellation for six seconds (two frames identical),
  card unchanged.
- A lost Pulp Rescue: 0 sky stars, card shows no grade stars.

**Risks.**
- Overlap with Q8 (finale flight) and Q9 (Home). Kept small on purpose: no flight, no menu. If the
  owner prefers the win moment to wait for Q8, the stamps and medal card still stand alone.
- Stamp thresholds (one sip, 20 s) need the Q3c.4 per-city runs to confirm they are reachable at
  Gentle. If a stamp cannot be earned at Gentle, change the stamp, not the speed.
- "No germ bumps" must not feel like a telling-off; it is shown only when earned.
- Glyph-only stamps must read without words; test with the owner on the 2D preview first.

---

## 5. Frame guardian: the picture gives way before the frame rate does (comfort)

**From the seat.** Nothing, which is the point. When a disclose with foam and a dome fill both
eyes on a warm 3S, the far mounds thin out and the fine street grain softens for a few seconds
instead of the world juddering.

**Why it matters in VR.** A dropped frame in a moving cab is the strongest sickness trigger we
have, stronger than any comfort setting can offset. G2 and G3 take the scene close to the budget;
today the only defences are fixed settings chosen before the session (`xrGraphics.ts:24`).

**Technique.**
- New pure `src/quest/frameGuard.ts`: fed the raw XR frame interval each frame (`rawDt`,
  `main.ts:1082`), keeps a 90-frame window, and walks a ladder with hysteresis:
  1. ambient motes off, clean-glint pool halved (when G3 has them);
  2. mound cap 256 → 128 (`MOUND_CAP`, `mounds.ts:17`; `selectMounds` already takes the cap as a
     parameter at `mounds.ts:373`);
  3. kit props' range 24 m → 16 m (G3's selector);
  4. cab shader detail 1 → 0 (`cab.graphics.detail`, read every frame at `main.ts:1268`; a
     uniform, so no program change).
  Step down when more than 10% of the window's frames are over 1.25 × the display's frame time;
  step up one rung after 10 s with under 1%. At most one change every 3 s. Frames during a blink,
  a view fade, prewarm or a pause are not counted.
- Framebuffer scale is not on the ladder: WebXR fixes it at session start (`xrGraphics.ts:5-9`).
  The guard records the worst rung reached in the session; on the next Enter the Quest starts at
  scale 0.9 if the last session spent more than 30% of its time on rung 4 (kept in the Quest's
  own storage; nothing leaves the device).
- Rung changes that pop (mound cap) apply through the existing fade-in distance
  (`MOUND_FADE_IN_M`, `mounds.ts:166`) so mounds shrink away rather than vanish.
- The shared `qualityGovernor.ts` is read for its thresholds' reasoning only; it is tied to the
  web's renderer and is not imported.

**Cost.** Negative. 0 calls, 0 triangles.

**Checks.**
- Vitest `questFrameGuard.test.ts`, synthetic interval streams: steady 13.9 ms never leaves rung
  0; 20% of frames at 27 ms reaches rung 1 within 90 frames and rung 4 within the stated time; a
  stream alternating good and bad every second changes rung at most once per 3 s (no flapping);
  recovery climbs one rung per 10 s; blink and paused frames are ignored (a stream of 100 ms
  frames flagged as fade leaves the rung unchanged).
- Smoke: a test hook feeds the guard a slow stream; the hook then reports mound cap 128 and
  detail 0, the budget row's triangle count falls by at least the 128 mounds' worth, and program
  count equals the post-prewarm count (no recompile). Feed a fast stream; the cap returns to 256.
  Control: with the guard disabled the cap stays 256 under the slow stream.
- Smoke: the parked picture at rung 0 is unchanged to 0 against the accepted one (the guard does
  nothing when frames are good).

**Risks.**
- The desk cannot produce real GPU load, so thresholds are first guesses; Q4 and Q5 tune them.
  The ladder order (what is given up first) is an art call and is mine: motes and far mounds
  before street grain, street grain before anything in the cab.
- Q5 compares engines by timing: the guard must be switchable off for that run so timings are
  like for like, and its rung must be printed with them.
- Detail 1 → 0 is visible under the nose. It is the last rung for that reason.

---

## 6. A street that remembers: colony blooms and germs with character (graphics, new models)

**From the seat.** When a colony is restored, its ground ring does not just vanish: a small
friendly garden of helper sprouts grows there in two seconds and stays, gently glowing, for the
rest of the run. By the end of a city the street is dotted with the places you fixed. Germs
within a few metres are the round segmented critter from the prop sheet, not a faceted blob: they
turn to look at the cab, hop in time with their own movement, flinch when the brush is close, and
squash flat before they pop.

**Why it matters in VR.** At 1:1 scale the player is next to these things. A reward that stays in
the world is worth more than one that flashes (the skyline windows do this at the horizon; nothing
does it at street level between the kerb lamps). Creatures that notice you are the cheapest way to
make a small city feel inhabited.

**Models.**
- **Existing:** `Strep germ LOD` (792 triangles, 1.27 m, vertex colours), generated in batch 2 and
  not used by G3.
- **New from TRELLIS.2 on the 5080 (two):**
  - `helper_bloom`: a low cluster of rounded sprouts or soft coral fronds on a small mound,
    0.9 m across, ≤ 900 triangles, vertex colours, pale so it takes the colony tint.
  - `sugar_crystal_cluster`: a faceted candy-crystal cluster, 0.8 m, ≤ 500 triangles, to replace
    the plain crystal close to the eye in Tokyo (the city whose mechanic it is).
  Both go through G3's converter, `LICENSES.md` rows and the ≤ 5k, one-material vitest.

**Technique.**
- Blooms: a new shape in G3's prop kit (`propShapes.ts`, `shapeFor('bloom')`), one instanced draw,
  instances at `session.sites` where `restored` is true. Growth is a per-instance birth time
  (set on `site:restored`, `bursts.ts:41`) scaling 0 → 1 with a slight overshoot in the vertex
  shader; under Reduce Motion it appears at full size. Tint from `pickColonyBeaconTint`. A city
  mounted from a save with restored sites shows them grown.
- Germs: `closeUp.ts` already swaps looks per view (`otherLooks`, used at `main.ts:1005`). Add a
  cab-only near look for the germ batch: the GLB geometry for the nearest 6 germs within 8 m
  (selected with hysteresis as mounds are), the existing mesh beyond. Behaviour is display only,
  computed in `closeUp.update` (`QuestStage.ts:452`) from sim state the batch already reads: yaw
  toward the seat within 6 m, a vertical squash from the germ's own speed, a lean away while
  `scrubbing` within 2 m, and a 0.12 s flatten before the pop burst (`mutans:popped`,
  `bursts.ts:29`). No sim position, radius or rule changes; the near fade (`CAB_NEAR_FADE_M`) still
  applies.
- Crystal: same near-look swap for Tokyo's crystals.

**Cost.** +2 per eye (+4 stereo) at most: one bloom draw, one near-germ draw (the crystal swap
replaces geometry in its existing draw). Triangles per eye: blooms 12 × 900 = 10.8k worst case,
capped to 6 full plus 6 at a 120-triangle bud = 6.1k; germs 6 × 792 = 4.8k. About 22k stereo.
This is the one idea that spends real budget, which is why it is last and waits for G3's measured
numbers. If G3 lands at the gate, blooms take a slot from the kit (the toothpaste blobs are G3's
own first cut) and the germ near look ships with 4 germs.

**Checks.**
- Vitest: bloom instances equal restored sites for a scripted session (0 at start, n after n
  restores, n again after remount from the save); the two new shapes pass the ≤ 5k / one-material
  test; near-germ selection never exceeds 6 and does not flap for a germ sitting at 8 m.
- Smoke: restore a colony on the existing route; hold the clock at +0.3 s and +2.5 s; the bloom's
  projected box area at +2.5 s is ≥ 3× that at +0.3 s, and at +2.5 s ≥ 25% of box pixels are
  within 90 of the tint, with the `blooms` layer hidden as the control. An unrestored colony's
  box is unchanged.
- Smoke: a germ placed 4 m ahead with the sim held: hook reports its drawn yaw within 10° of the
  bearing to the seat; move the cab 90° round it (`placeCab`) and the yaw follows. With the near
  look layer hidden the silhouette's pixel count in both eyes drops (the GLB is rounder), by a
  stated minimum.
- Pop: the flatten is visible one held frame before the burst (box height under 50% of the idle
  height), and exactly one burst follows.
- Budget: a new gated row "three blooms and six germs in view" ≤ 120 calls, ≤ 250k triangles.
- Reduce Motion: no hop or flinch between two phases; blooms full size at once.

**Risks.**
- All ages: germs must stay comic, never frightening when they turn to look. The GLB's single dark
  eye needs the owner's eye on it at 1:1; a friendlier face may need a regenerated model.
- Entity batches are shared code driven per frame; the near look must be re-applied after
  `entities.update` each frame (as the test hook's matrix edits are, `main.ts:1276-1290`) and must
  not allocate.
- Generated models can come back heavier or lumpier than asked; the bud fallback is procedural so
  the feature does not depend on them.

---

## 7. Ranking and what to build next

| Rank | Idea | Kind | Stereo calls | Triangles (stereo) | Needs a headset to tune |
| --- | --- | --- | --- | --- | --- |
| 1 | Cab sound | gameplay feel | 0 | 0 | hidden-state mute, levels |
| 2 | Scrub feel and streak lights | moment-to-moment | 0 | ~80 | buzz amplitude |
| 3 | Follow the light (columns, needle) | goals, comfort | 0 to +2 | ~32 | column brightness |
| 4 | City complete, medal, stamps | goals, variety, payoff | 0 to +2 | ~770 | no |
| 5 | Frame guardian | comfort | 0 (saves) | saves | thresholds |
| 6 | Blooms and germs with character | graphics, models | +4 | ~22k | germ friendliness at 1:1 |

**Next sprint: 1, 2 and 3.**

- They are the core loop itself: what you hear, what the brush does, and where to go. Each one
  is felt every second of every run, in every city, including the city with no art.
- Together they cost at most +2 stereo calls and about a hundred triangles, so they can land
  beside G2 and G3 without competing for the budget those sprints are about to spend, and without
  waiting for their measured numbers.
- They share one small piece of plumbing (the per-step `actuator:scrub` read after
  `session.step`, `main.ts:1152`), so one coder builds it once: sound first, then the brush, then
  the guide.
- They are what Q4 needs. The first headset check is "see the bristles touch a dirty patch, hear
  contact, watch it clear, and tell it from an already-clean pass". Today only the middle part can
  pass. With 1 and 2 all of it can, and with 3 the owner can finish a district without pressing Y.
- All three are fully desk-testable with recorders, pinned frames and the existing autopilot.

**Sprint after: 4, 5 and 6**, in that order. 4 gives runs an ending and a reason to replay, and
reuses G3.4's star pool. 5 is cheap to build but only worth tuning once G3's real load exists and
ideally after the first headset day. 6 is the only one that spends triangles and needs two new
TRELLIS.2 models, so it goes last, sized against G3's measured budget rows.

What I would cut first inside each: the lever rattle (2), the gold "nearly sealed" needle state
(3), the next-city press (4, if the owner wants Home to own that), the cross-session scale memory
(5), the Tokyo crystal (6).
