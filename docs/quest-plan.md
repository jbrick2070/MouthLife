# MouthLife for Meta Quest: final design and coding plan

Status, 5 December 2026: **design final; reviewed by Astra and Fable (both agree with changes, folded into §3 and §4); coding starts at Q0.** Branch `quest`, cut
from `codex/mouthlife-controls` at `0279eee`. Background: [XR research](xr-plan.md), the earlier
trial outline in the owner's local `xr-implementation-plan.md`, and the three design rounds by Fable
and Astra kept outside the repo (`reports/vr-design/` in the owner's checkout). Rules that hold
everywhere: [`AGENTS.md`](../AGENTS.md).

## 1. Owner decisions (fixed)

| Topic | Decision |
| --- | --- |
| Product | **A standalone Quest app** with its own Horizon Store listing, for Quest 3 and Quest 3S. Separate from the phone, Mac, web and Windows apps. |
| Save | One save on the headset. **No Sync Codes, no backup file, no link to the other apps.** Uninstalling loses progress; accepted. |
| City game | **Ride inside HYDRA-1's cockpit** (owner, 2026-12-06: the tabletop alone was not immersive enough). The table is the **map room**: one button away, the same live run, and a full way to play (also the Reduce Motion start). The agreed cockpit design is [`docs/quest-cockpit.md`](quest-cockpit.md); it overrides §2 and the slice table in §4 wherever they differ. |
| Reward | **Fly through each city's finale**, built from the existing 3D finale sequences. Fly is the default (most immersive); a still "lookouts" version is kept for comfort. Badges as well. |
| Music | Loop the existing songs for now; the owner will compose VR music for this edition. |
| World | A **made MouthLife world** by default (most immersive), with a passthrough option to see your room. The cities are real places: build their existing vector skyline outlines out into richer 3D as needed. |
| Cities | **Every city at launch** (all playable cartridges in `src/worlds/`), and any city added later plays in VR with no VR-specific work. |
| Practice | Pick up a virtual toothbrush and **floss pick** and clean big virtual teeth, seated and dry, in the coach's order (brush, floss, rinse). Earns badges and rewards in the Quest save; called Practice everywhere. |
| Real brushing | **None on the headset**, passthrough included. No camera images are used. |
| Engine | Build first from the web code (`src/`, Three.js, WebXR). In the trial, build the same scene in **Unity (URP)** and judge both on a Quest 3S; if Unity looks visibly richer, use it and accept a third copy of the game rules. Unreal is out (its Lumen and Nanite do not run on standalone Quest). |
| Age | Meta's standard age setting (10 and up); re-check Meta's rules when the listing is prepared. No other age wording. |
| Out | Windows PC VR, Budd or anything from Brush Up (unless GamesThatWork says yes in writing), the real 2-Min Brush, Health, watches, widgets. |

## 2. The experience

> **Superseded in part (2026-12-06).** The cockpit is now the default view and the table is the map room; see [`docs/quest-cockpit.md`](quest-cockpit.md) §1–§4. "Driving a city" and "Ride inside" below describe the earlier table-first plan and stay here for the table's rules.

### Home

You sit (or stand) in a quiet MouthLife world under the opening's starry night. Home's companion
mouth floats at chest height. Beside it: **Play cities** (the city models on a shelf, earned
finale flights to fly again, the badge shelf) and **Practice**. A settings panel holds language,
passthrough, comfort options, handedness, Reduce Motion and erase.

### Driving a city (the default view)

The chosen city appears on a low table in front of you, about a metre across, its skyline
standing along the far edge as it does in the flat game. HYDRA-1 sits at its start point. You drive
it like a remote-control car: the left stick (or a pointing hand) moves it, and **"forward" is
away from you**, wherever you stand or lean round the table. Scrub, Floss Zip, rinse and Disclose
are the existing actions on the controller buttons. The zone bar and one goal line float above
the table edge; the helper spots, plaque, seals and skyline lights are the flat game's, seen in
depth. Nothing moves your view: this is the comfortable way to play everything.

Comfort rules for the table: the table never moves by itself; it can be grabbed and turned or
raised by the player (two-hand grab or a settings slider); camera shake and zoom punch from
`SceneManager` are never applied to the head.

### Ride inside (option)

Press Ride inside and the city grows around you: you sit in HYDRA-1's cab at its scale. Rules from
both designers: the cab never rolls, pitches, bobs or shakes; turning is snap only (30° default,
45° option); nothing moves until you push the stick; two steady speeds; a Floss Zip or knock-back
is a short blink to the far side; the glass can be narrowed (Porthole) for comfort, and the real
room or the starry world stays still around it. A small live model of the city on the dash shows
where you are; lift it to return to the table at once, on the same run. In tight places the glass
narrows and speed drops automatically (measured from the cartridge's walls at load).

### The finale flight (the reward)

When the last zone seals, the city grows around you and HYDRA-1 carries you along the existing
finale: the wave of light across the skyline, the city's emblem drawn in sparks, the Starlight
Sparkle and the climb up the crystal mountain. The shared 30-second show and its cue times stay
exactly as they are; the VR edition adds a lead-in before it and a glide after it, on a looped song
until the owner's VR music exists (§3.6). The flight path is computed from the
skyline bounds, district centres, emblem and mountain ledge, so every city and every future city
gets one. The view is level and steady; you can look anywhere. "Lookouts" (still viewpoints that
change on cue) is one button away and is the version Reduce Motion uses. Earned flights can be
flown again from Home. The five-city ending follows the same rules.

### Practice

Seated, dry, at a workbench. The practice mouth (Home's companion mouth, about six times life
size) turns so the teeth you are working on face you. The controller is the brush handle, then the
floss pick; hands get a guided version. Plaque comes off where the bristles pass, the gumline
clears fastest at about 45° with short strokes, pushing hard splays the bristles and blushes the
gum (a picture of "gentle", not a measurement). Flossing with the pick: line up, ease through the
contact, curve around one tooth, dip just under the gum edge, the neighbouring tooth, lift out.
**See inside**: the model opens to show where the brush and pick actually reached, including the
inside surfaces of back teeth. Modes: Free Brush and Free Floss (no clock), and the Practice
Ritual on the coach's own timing (`src/config/brushCoach.ts`: two minutes by quadrant, the
45-second floss step, the rinse). Rewards: badges for HYDRA-1's tools and the badge shelf; the
detailed reward balance is settled at slice Q7 (open item O3). No streaks, missed days or
notifications; nothing about how you brushed is stored beyond earned badges.

### What play teaches

| Value | Where | What the player feels |
| --- | --- | --- |
| Plaque builds up and must be swept off every surface | Driving, Practice | A dull patch turns pearly only where you pass. |
| The gumline matters | Practice, New Orleans | The edge clears best with a tilted, short stroke. |
| Between the teeth needs floss | Floss Zip, Practice | The brush cannot reach the gap; the pick can. |
| Gentle beats hard | Practice | Pressing splays the bristles and blushes the gum. |
| Two minutes, every surface | Practice Ritual, See inside | The reveal shows the surfaces you missed. |
| Acid after snacks, saliva, fluoride, rinse | Tokyo, Accra, rinse | Existing city mechanics, unchanged. |

## 3. Architecture (web route)

Revised after the pre-code reviews by Astra and Fable (both: agree with changes), 5 December.

### 3.1 The city stays put; the player is scaled (the "rig")

The stage shaders work in world space: `EnamelBiophysicsMaterial` reads plaque at
`vWorldPos.xz / uWorldSize` after `modelMatrix`, and Disclose, rinse, foam, ripples, splats,
contact shadows, zone boxes, headlamp, fog, the gingiva material and the `EntityBatchRenderer`
shaders (the floss ribbon included) use world-space uniforms too. **So the city is never scaled
or moved.** It sits at identity in cartridge units, exactly as in the flat game. The player's XR
camera rig (the camera's parent group) carries the inverse board transform instead:

- **Table view:** the rig is scaled up (about 64× for a one-metre table) and placed at the south
  edge, so the player is a giant at the table. "Turn or raise the table" moves the rig around the
  city, never the city.
- **Ride inside:** the rig is at life scale in HYDRA-1's cab.
- **Finale flight:** the rig rides the flight path (§3.6).

The made world (sky, table top, panels) is built in the rig's or the city's frame as fits; hands
and controllers follow the rig. No shared shader changes.

### 3.2 A separate entry, kept apart from the web build

- `quest.html` and `src/quest/` (new). `vite build --mode quest` sets
  `build.rollupOptions.input = quest.html`, `build.outDir = dist-quest` and
  `publicDir = public-quest` (so the web `sw.js`, manifest and `privacy.html` are not copied in;
  the Quest gets its own manifest and offline scope at Q10). The music plugin stays in both modes.
  `dev:quest` serves `quest.html`.
- `tsconfig.json` already includes all of `src`, so `npm run build` type-checks `src/quest/` too;
  that is wanted.
- **Guards (vitest):** a test that walks static imports from `src/main.ts` and fails on reaching
  `src/quest/`; after a Quest build, a check that `dist-quest/` has no web `sw.js` or web manifest
  and that `dist/` still matches its file list.

### 3.3 Shared code and what the Quest adds

- **Used as is:** `WorldSession` (`new WorldSession(bus)`, `loadCartridge(cartridge, save, mode)`,
  `step(dt, input)`, `beginRenderInterpolation`), cartridges and `worldRegistry.ts`,
  `buildCartridgeStageGroup`, `EnamelBiophysicsMaterial`, `EntityBatchRenderer`,
  `CitySkylineBackdrop`, the pure HUD helpers (`zoneBarModel`, `computeObjectiveBreadcrumb`),
  scoring, chemistry, audio, `src/i18n/`, the coach.
- **The stage presenter is duplicated in `src/quest/stage/` for now, not extracted.** The
  per-frame glue in `SceneManager` (grid upload, `bindGridBuffer`, disclose, rinse, seal-age and
  contact-shadow uniforms, skyline progress, entity updates) is private. Extracting it would change
  shipping web code before the engine is chosen (Q5), and if Unity wins, the Quest web code is
  throwaway. The Quest copy names its source lines; if the web route wins at Q5, a reviewed shared
  extraction replaces the copy before Q9.
- **New in `src/quest/`:** the XR renderer and loop (`renderer.xr`, `setAnimationLoop`, a fixed-step
  accumulator of its own, because `ClockController` runs on window rAF and
  `document.visibilitychange`, which do not run in an immersive session), the made world, the rig,
  input, world panels, the save, the `mission:complete` handling that `main.ts` does on the web
  (scoring and awards), Ride inside, the finale flight, Practice.
- **Save:** `SaveSystem` through a prefixing `StorageLike` passed as `customStorage`, so the Quest
  uses its own keys (`mouthlife_quest_…`); the same audit for `VoiceCoach`, hints and controls,
  which write `window.localStorage` directly. A desk fixture comes from `createDefaultSave()`.
- **Audio:** `SoundEngine` unlocks on DOM events that controllers do not send; resume it inside the
  Enter VR click handler.
- **Text:** world panels draw text to a canvas texture through the existing `t()` translations
  (covers Japanese and Chinese). Quest-only strings live in a Quest namespace that the native apps
  never load; `i18n-extract.mjs` learns `src/quest/` at Q9.
- **Session modes:** `immersive-vr` (the made world, default) and `immersive-ar` (passthrough,
  transparent background; no camera images reach the app). Switching keeps the run. Q0 feature-
  detects both and requests from a user gesture.
- **Not used:** the DOM overlays in `src/ui/`, `GlowPass` and `SunShadowPass` at first (if they
  return, `renderer.xr.enabled = false` around their render-target passes), Capacitor, the watch
  link, Sync Codes, the brush-along, the web service worker.

### 3.4 Input

- **Forward is the bearing from the head to the board centre**, latched when the stick leaves the
  dead zone and held until it returns, so glancing aside never steers HYDRA-1. Aim rays are mapped
  into cartridge space through the rig.
- Handed `XRInputSource.gamepad` samples; button presses latch across frames with zero sim steps and
  are consumed once across multiple steps; held input clears when a source is lost.
- Surge is `fireRinseRequested` when the meter is full, as on the web.

### 3.5 Testing without a headset

- Pure logic in vitest (`npm test`): rig and board maths (a table point maps to the right grid cell
  for every cartridge), the input mapping, the fixed-step loop, pause and resume.
- Browser checks as a script, not part of `npm test`: Playwright from outside the repo through the
  existing `scripts/ms-store/browser.mjs` pattern (`PLAYWRIGHT_DIR`), software WebGL, failing on any
  console or shader error. **Meta's IWER** (Immersive Web Emulation Runtime, pinned `iwer@2.8.0`, a
  dev dependency) emulates a Quest in that script and in `dev:quest` only; a check fails if it
  reaches `dist-quest/`. With it, Q0 tests that a session starts, renders stereo frames, ends and
  recovers; Q2 tests real `XRInputSource.gamepad` reads; Q3 tests `visibilitychange`.
- A rendered check that scrubbing one grid patch cleans that patch, with the rig turned and scaled.

### 3.6 Finale (Q8; larger than a camera swap)

`FinaleStage3D` owns its renderer and PMREM environment, moves its camera in `renderCity` and
`renderEnding`, projects effects through that camera (point sizes, the ray-marched fractal), uses
`GlowPass` for its look, head-locks the molar during the credits, and calls `forceContextLoss()` on
dispose (which would end an XR session). `CityFinaleOverlay` supplies the host, score text, fades,
Skip, pause and song changes on a 2D canvas. The show is a diorama (relief bent at radius 70), so
the flight stays in front of it. Plan:

- **Clock owner:** `src/quest/finale/QuestFinaleDirector` owns the show's elapsed time from the XR
  frame clock, drives the extracted scene's update, the song and cue playback, and the rig along the
  flight, and pauses all of them together on XR `visibilitychange` or headset removal. The lead-in
  hands off to the shared show at cue zero; the ending's song yields to the lullaby at 60 s as
  `endingNotePlaysOverSong` requires.
- Extract scene construction and the time-driven update from the camera; each host keeps its own
  renderer; the Quest moves the rig along the flight and never calls `forceContextLoss()` on the XR
  renderer. `finale3d.ts` and `cityFinale.ts` (Swift checksum twins) do not change.
- **The 30-second show (60 s song / 72 s ending) stays exactly as AGENTS.md fixes it.** The Quest
  adds a lead-in before it and a glide after it, on a looped song until the owner's VR music
  exists; the shared show's timing is untouched.
- XR versions of the host, text, fades, Skip and pause; nothing head-locked; Lookouts selectable
  before the first camera movement, including on a player's first seal; exit and replay in the
  same session tested.

## 4. Slices

> **Q3 onward is replaced** by the slice order in [`docs/quest-cockpit.md`](quest-cockpit.md) §6 (Q3a cockpit core, Q3b street look, Q3c session life, Q4 headset day in the cockpit, Q5 engine comparison from the seat, Q6 cockpit complete, Q7–Q10 as before). Q0–Q2 below are done.

Each slice: acceptance checks written first, pre-code review, a separate coder, a Sonnet 5.6 review of
the exact diff, independent QA, then merge into `quest`. Desk slices need no headset. The engine
decision moves forward (Q5) so less work is built before it.

| # | Slice | Where | Exit |
| --- | --- | --- | --- |
| Q0 | **Quest build skeleton.** §3.2 isolation; `quest.html`, `src/quest/main.ts`, `dev:quest` / `build:quest`, `public-quest/`, `dist-quest/` ignored; WebGL2 renderer with XR enabled; Enter VR / passthrough buttons only where supported; desktop preview camera otherwise; IWER in dev and the browser script only. | desk | `tsc` clean; all existing tests pass; import-walk guard; `dist/` file list unchanged and `dist-quest/` has no web `sw.js`, manifest or IWER; browser script: preview loads with no errors, an emulated session starts, renders, ends and the preview recovers. |
| Q1 | **Made world, rig and tabletop city.** Sky, table, XR lighting; any cartridge at identity with the rig fitted from its extents (Pulp Rescue's 32×32 board under Toronto's 64-wide skyline; a city with no art falls back cleanly); the Quest stage presenter (plaque visible); city picker in the preview. | desk | Unit tests: rig fit for all six cartridges plus a synthetic future one; table point → grid cell. Browser script: each city renders with plaque visible, no errors; front, oblique and rear views checked; the city is not fogged or flat from the seated view (the Quest presenter sets its own `uDepthCue` and `uHeadlamp` for the giant-scale rig). |
| Q2 | **Driving.** Fixed-step loop; §3.4 input (gamepad, keyboard in preview); scrub, Floss Zip, rinse, Disclose, Surge; HYDRA-1 and entities; zone bar and goal line as a world panel; Quest save keys; `mission:complete` handling. | desk | Unit tests for §3.4 (rotated table, opposite sides, looking down, latch/consume, source loss) and the loop. Browser script with IWER: drive Toronto to a seal through emulated gamepad input, observing `district:sealed` and the visible zone, skyline and goal change; scrubbing one patch cleans that patch. |
| Q3 | **Session life.** Recenter, exit, pause on XR `visibilitychange`, no time jump on return, audio follows, VR ↔ passthrough switch keeps the run. | desk, then headset | Unit tests; IWER `visibilitychange`; a refused second session request (VR ↔ passthrough needs a fresh gesture) leaves the run paused, not lost; on headset: enter, exit, re-enter twice. |
| Q4 | **Headset day 1–2** (owner unboxes the Quest). HTTPS preview in the Quest browser; table height and scale; frame times on Quest 3 (`updateTargetFrameRate(72)` checked); storage behaviour (eviction, reinstall) checked early because the save depends on it. | headset | Run log. |
| Q5 | **Engine comparison, early.** A Toronto "beauty corner" and a short flight passage in WebXR and in a Unity URP slice, Quest 3S after a 15-minute warm-up. | headset | Frame times (72 fps, 13.9 ms) and the owner's choice by eye. Decides the engine before Ride inside, Practice and the finale. |
| Q6 | **Ride inside** with the comfort rules, blink zips, tight-space narrowing, dash city model, return to table. | desk + headset | Comfort ladder; no roll, pitch or shake in code (test). |
| Q7 | **Practice**: brush and floss pick, See inside (temporary per-surface contact data), Free modes, Practice Ritual, badges. Mirror convention stated (the wearer's upper right is on their right, as in the coach); hand motion maps so a short real stroke is a short stroke on the model; rinse a separate exercise; a dental reviewer checks the animations. | desk + headset | Coach timing reused unchanged (test); practice never writes brushing records (test). |
| Q8 | **Finale flight** per §3.6. | desk + headset | Existing finale tests unchanged on both editions; every city yields a safe flight path (test); the lead-in hands off at cue zero and the ending song yields to the lullaby at 60 s (test); pause on visibility loss stops visuals and audio together; owner flies Toronto. |
| Q9 | Every city through Ride inside and the flight; Home, settings, all languages, accessibility; shared stage-presenter extraction if the web route won. | desk + headset | Full campaign on headset; translations complete. |
| Q10 | Store package: own manifest and offline scope, installed offline, storage survives an update, Mixed Ages launch age-category handling, listing, comfort rating. | headset | Store submission checklist. |

**Engine branch at Q5.** Q6 to Q10 as written assume the web route wins. If Unity wins, a Unity
plan (data export from the shared sources, the C# sim port against the TypeScript fixtures, the
importer for new cities, Unity versions of Q6 to Q10 and Unity store packaging) replaces them and
goes through the same review before Q6 starts.

Q4 onward needs the Quest. Q5 also needs a Quest 3S (borrow or buy). Comfort testing needs four
to six testers of different ages, with their or their family's agreement.

## 5. Accessibility

Seated or standing; one hand or two; controllers or hands; left-handed swap; table height and
distance adjustable; snap-turn size; Porthole glass; Lookouts for the finale; Reduce Motion stills
the stardust and skyline motion as in the other editions; captions for spoken cues; panel text
size; every language the apps ship.

Until Q7 the Quest app is controllers only: the session does not request `hand-tracking`, and when
no usable controller is present (put down, so the headset switched to hands) the run pauses and the
panel asks the player to pick up the controllers (docs/quest-cockpit.md §3).

## 6. Risks

| Risk | Test |
| --- | --- |
| The web build cannot hold 72 fps on a Quest 3S with a rich look | Q4 readings, Q5 comparison |
| Ride inside makes people queasy | Q6 comfort ladder with testers; the table stays the default |
| The flight's motion lowers the store comfort rating | Q8 and Q10; Lookouts kept; owner decides at Q10 |
| Extracting the finale camera disturbs the shipping editions | Q8 is a shared change with the full review protocol and both editions' finale tests |
| An installed web package loses its save on update or is evicted | Q4 (early check), Q10 |
| Hand tracking too imprecise for Practice | Q7: controllers are the default, hands guided |
| The stage presenter copy drifts from the web's | Copy names its source; shared extraction at Q9 if the web route wins |

## 7. Open items

- O1. Exact store comfort rating, decided at Q10 with the owner.
- O2. Whether Pulp Rescue gets Ride inside in the first release (its 90-second clock at cab speed).
- O3. Practice reward balance (badges agreed; whether practice also pays ions or boosts a city run).
- O4. VR music from the owner (loops until then).
- O5. The Quest's language. The world panel translates through the shared `uiTranslator`, and the
  Quest build ships its nine locale packs, but nothing in the Quest sets the language yet: a headset
  shows English until the Q9 settings add a language choice (today only the test hook calls
  `setLanguage`).
- O6. Erasing the Quest save. Done (2026-12-11): the Quest page has its own Erase Save
  (`src/quest/eraseSave.ts`): the grown-up question, then a second tap, as on the web and in the app.
  It erases the save and its kept copies under `mouthlife_quest_…` (`src/quest/save.ts`) and mounts
  the city again on the fresh save; sound settings stay. The web's Erase Save still never touches
  the Quest's keys, and the Quest's never touches the web's. `tests/questEraseSave.test.ts` checks
  both; `tests/questSave.test.ts` checks that no other storage key is named under `src/quest/`.
  A headset Home (Q9) may add the same erase inside VR.
