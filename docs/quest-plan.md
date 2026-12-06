# MouthLife for Meta Quest: final design and coding plan

Status, 5 December 2026: **design final, pending review; no Quest code yet.** Branch `quest`, cut
from `codex/mouthlife-controls` at `0279eee`. Background: [XR research](xr-plan.md), the earlier
trial outline in the owner's local `xr-implementation-plan.md`, and the three design rounds by Fable
and Astra kept outside the repo (`reports/vr-design/` in the owner's checkout). Rules that hold
everywhere: [`AGENTS.md`](../AGENTS.md).

## 1. Owner decisions (fixed)

| Topic | Decision |
| --- | --- |
| Product | **A standalone Quest app** with its own Horizon Store listing, for Quest 3 and Quest 3S. Separate from the phone, Mac, web and Windows apps. |
| Save | One save on the headset. **No Sync Codes, no backup file, no link to the other apps.** Uninstalling loses progress; accepted. |
| City game | **Drive HYDRA-1.** Default: steer it around a tabletop city like a remote-control car. Option: **Ride inside** its cockpit. |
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
Sparkle and the climb up the crystal mountain, on the existing 30 s song and cue times (looped to
cover a longer VR flight until the owner's VR music exists). The flight path is computed from the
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
detailed reward balance is settled at slice Q8 (open item O3). No streaks, missed days or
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

- **A separate entry, not a mode of the web app.** `quest.html` and `src/quest/` (new). Built by
  `vite build --mode quest` into `dist-quest/`; served by `npm run dev:quest`. The existing web
  build, its output and its tests do not change, and nothing under `src/quest/` is imported by
  `src/main.ts`.
- **Shared, used as is:** `WorldSession` (renderer-free sim: `step(dt, SessionInputCommand)`),
  cartridges and `worldRegistry.ts`, `buildCartridgeStageGroup`, `EnamelBiophysicsMaterial`,
  `CitySkylineBackdrop`, scoring, chemistry, audio, translations (`src/i18n/`), the coach.
- **New in `src/quest/`:** the XR renderer and loop (`renderer.xr`, `setAnimationLoop`, fixed sim
  step), the made world (sky, table, lighting tuned for XR, no post passes at first), the board
  transform (city ↔ table), controller and hand input mapped to `SessionInputCommand`, panels in
  the world (menus, goal line, zone bar), the save (its own storage key, the existing save shape
  where it fits, no import/export), Ride inside, the finale flight, Practice.
- **Finale:** `FinaleStage3D` draws its own canvas with its own camera today. The flight needs its
  scene drawn by the XR renderer with the head as the camera. Slice Q6 extracts the scene build and
  the cue timeline from the screen camera (a shared change, reviewed for both editions) rather than
  forking the finale.
- **Not used:** the DOM overlays in `src/ui/` (rebuilt as world panels), `GlowPass` and
  `SunShadowPass` at first (post passes are costly in stereo; add back only if the 3S budget
  allows), Capacitor, the watch link, Sync Codes, the brush-along.
- **Store packaging:** an installed PWA package for the Horizon Store (slice Q10), proven offline
  and with local storage surviving updates.
- **Unity route (if chosen after the trial):** cartridges, skylines, cue sheets and sim fixtures
  exported once from the shared sources; the sim ported to C# against the TypeScript fixtures; new
  cities enter through the importer. Planned separately if the trial picks it.

## 4. Slices

Each slice: acceptance checks written first, pre-code review, a separate coder, a Sonnet review of
the exact diff, independent QA, then merge into `quest`. Desk slices need no headset.

| # | Slice | Where | Exit |
| --- | --- | --- | --- |
| Q0 | **Quest build skeleton.** `quest.html`, `src/quest/main.ts`, `dev:quest` / `build:quest`, `dist-quest/` ignored. A WebGL2 renderer with XR enabled, an Enter VR button that appears only when `navigator.xr` supports `immersive-vr`, a desktop preview camera otherwise. | desk | `npm run build` output unchanged in file list; `build:quest` succeeds; `tsc` clean; all existing tests pass; a headless Chromium smoke test loads the preview with no console errors. |
| Q1 | **Made world and tabletop city.** Starry sky dome, a table, XR lighting. Any cartridge mounted on the table from its extents (`boardTransform`), with its skyline. City picker in the preview. | desk | Unit tests: every cartridge in the registry fits the table (bounds, scale, skyline inside), world ↔ table round trip. Smoke test renders each city with no errors. |
| Q2 | **Driving.** Fixed-step `WorldSession` loop; XR gamepad (and the desktop keyboard in preview) mapped to `SessionInputCommand`, "forward = away from the player" by head yaw; scrub, Floss Zip, rinse, Disclose; HYDRA-1 drawn on the table; the zone bar and goal line as a world panel. | desk | Unit tests for the input mapping (stick + head yaw → move vector, dead zone, button edges) and the loop (fixed step, max steps per frame). Preview: drive Toronto to a seal with the keyboard. |
| Q3 | **Session life.** Recenter, exit, pause on XR `visibilitychange` and headset removal, resume without a jump, audio follows. | desk, then headset | Unit tests for pause/resume state. On headset: enter, exit, re-enter twice. |
| Q4 | **Headset day 1–2** (owner unboxes the Quest). Private HTTPS preview to the Quest browser; table height and scale; first frame-time readings on Quest 3. | headset | Run log: versions, refresh rate, frame times, comfort notes. |
| Q5 | **Ride inside** with the comfort rules, blink zips, tight-space narrowing, dash city model and return to table. | desk + headset | Comfort ladder tried by the owner; no roll/pitch/shake in code (test). |
| Q6 | **Finale flight.** Shared extraction of the finale scene and cue timeline from its screen camera (both editions reviewed); flight path from city bounds; Fly and Lookouts; looping song; replay from Home. | desk + headset | Existing finale tests unchanged; new tests that every city yields a safe flight path; owner flies Toronto. |
| Q7 | **Engine comparison.** The same Toronto "beauty corner" (enamel, lit waterfront, a flight passage) in WebXR and in a Unity URP slice, on a Quest 3S after a 15-minute warm-up. | headset | Frame times (72 fps target, 13.9 ms) and the owner's choice by eye. Decides the engine. |
| Q8 | **Practice**: brush, floss pick, See inside, Free modes, Practice Ritual, badges. | desk + headset | Coach timing reused unchanged (test); practice never writes brushing records (test). |
| Q9 | Every city through Ride inside and the flight; Home, settings, all languages, passthrough option, accessibility. | desk + headset | Full-campaign run on headset; translations complete. |
| Q10 | Store package: installed offline, storage survives an update, Mixed Ages and age handling, listing, comfort rating. | headset | Store submission checklist. |

Q4 onward needs the Quest. Q7 also needs a Quest 3S (borrow or buy). Comfort testing needs four
to six testers of different ages, with their or their family's agreement.

## 5. Accessibility

Seated or standing; one hand or two; controllers or hands; left-handed swap; table height and
distance adjustable; snap-turn size; Porthole glass; Lookouts for the finale; Reduce Motion stills
the stardust and skyline motion as in the other editions; captions for spoken cues; panel text
size; every language the apps ship.

## 6. Risks

| Risk | Test |
| --- | --- |
| The web build cannot hold 72 fps on a Quest 3S with a rich look | Q4 readings, Q7 comparison |
| Ride inside makes people queasy | Q5 comfort ladder with testers; the table stays the default |
| The flight's motion lowers the store comfort rating | Q6 and Q10; Lookouts kept; owner decides at Q10 |
| Extracting the finale camera disturbs the shipping editions | Q6 is a shared change with the full review protocol and both editions' finale tests |
| An installed web package loses its save on update | Q10 |
| Hand tracking too imprecise for Practice | Q8: controllers are the default, hands guided |

## 7. Open items

- O1. Exact store comfort rating, decided at Q10 with the owner.
- O2. Whether Pulp Rescue gets Ride inside in the first release (its 90-second clock at cab speed).
- O3. Practice reward balance (badges agreed; whether practice also pays ions or boosts a city run).
- O4. VR music from the owner (loops until then).
