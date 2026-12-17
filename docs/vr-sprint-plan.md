# MouthLife VR: full sprint plan

Version 5, 17 December 2026, checked against `8d78c3d`; reviewed and rehearsed by the agent that will code it. It
replaces the build order in `docs/vr-plan.md` §7. The budgets (§5), standards (§6) and look (§4) there still hold
unless this plan says otherwise.

**Goal.** A world-class Quest app. A player of about 10 or older on a **Quest 3S** is comfortable, finds the
controls easy, loves the cleaning, can read everything, and wants to show it to a friend.

**How it is built.** One coding run, all sprints, A to J. Claude Sonnet reviews every task. Nothing waits for a
headset: the owner tests on a Quest 3S once everything is coded (section 14).

## 1. Rules for every task

1. Read `AGENTS.md`, then the task, then the files it names. Line numbers drift: find code by its names.
2. One task, one commit, on `master`, in the order given; message `VR <task>: <what the player gets>`. QA fixes
   are follow-up commits, `VR <task> QA: …`. **Never push, tag, rebase or force anything.**
3. **The flat apps do not change.** Outside `src/quest/`, `scripts/quest/`, `tests/`, `docs/`, `quest.html` and
   `public-quest/`, edit only files a task lists under **Shared files**. Those edits are optional inputs the flat
   game never sends, so its behaviour stays the same. Never touch `native-apple/`, Android or Windows code.
4. **Budget, both eyes together:** at most 120 draw calls and 400,000 triangles in every city and flight, 56 shader
   programs, none compiled after the warm-up. No full-screen effects, no real-time shadows, no memory allocated
   every frame. Section 3 gives each feature its share.
5. **Fixed design rules.** Gaps between teeth always need the floss. The view never rolls or pitches by itself. A
   city cannot be lost. Nothing flashes more than three times a second. Stars have five points, never four. No
   accounts, analytics or requests to other sites. VR keeps its own save and has no Sync Codes. The 2-Minute Brush
   stays out of VR. Music, art and characters are our own.
6. **Privacy.** Hand and head positions stay in memory for at most one second and are never stored or sent.
7. Player text is plain and short, suits all ages, and never says the game is for children.
8. Never read, print or copy keys, or anything in `~/Documents`. Never buy or generate paid assets. Use the art in
   the repo, or make it in code.
9. UTF-8 without BOM. Never use the word "dummy". Before removing dead code, write down what it was for.
10. **Numbers that need a headset** are marked *start value*. They all live in `src/quest/tuning.ts` (task A1),
    never in the middle of other code. **Files** lists the main files of a task: its tests, `tuning.ts` and
    `scripts/quest/smoke.mjs` are always allowed as well.
11. Storage keys in `src/quest/` use the Quest prefix through `prefixedStorage`. Never add a field to the shared
    `MouthLifeSaveV2`, and never write a quoted `'mouthlife.…'` string there (`tests/eraseSave.test.ts` collects
    them). Erase Save must clear every new key.
12. In this plan a path that starts with `assets/`, `cockpit/`, `finale/`, `input/`, `panel/`, `places/` or `stage/`,
    and a bare file name such as `main.ts` or `save.ts`, is inside `src/quest/`. `src/main.ts` is the flat game: never
    edit it.
13. A change to a test's expected value needs its reason in the commit message. Never weaken, skip or delete a check
    to make it pass.

## 2. How the run works

**For each task**

1. Build it, with the tests it names.
2. Run the checks:
   ```
   npx tsc --noEmit
   npx vitest run
   npm run build:quest:test
   npm run build:quest
   node scripts/i18n-extract.mjs --check
   node scripts/quest/smoke.mjs --only <group>
   ```
   The browser scripts need `PLAYWRIGHT_DIR`, a folder with Playwright installed; the start message names it. Run the
   browser group the task names; if it names none, run `prewarm`, `iwer` and `budget` (about five minutes together).
   `cab` takes over 25 minutes, so leave it to the sprint's whole check unless the task names it.
3. Commit.
4. Have Sonnet review it: `scripts/quest/sonnetQa.sh <task> <commit before the task>`. It is read-only and
   prints findings and a verdict. Exit 0 is a pass, 1 is a fail, 2 means the review did not finish.
5. Check each finding in the code. Fix every real BLOCKER and MAJOR, and MINORs that are quick. Answer a wrong
   finding with file and line in the log. Commit, then review again **from the same base**. At most three rounds;
   what is still open goes in the log as open. After a restart the base is still the commit before `VR <task>`, and
   `VR <task> QA` commits already there count as rounds.
6. Exit 2: wait a few minutes and try twice more. If it still fails, log `QA NOT RUN`, go on, and run it at the
   end of the sprint. Never record a pass that did not happen, and never review your own work in its place.
7. Add a line to the log and commit it on its own: `VR log: <task>`. A task that changed no code is only logged, not
   reviewed.

**After each sprint**

- The whole browser check, alone on the machine (about 40 minutes): `smoke.mjs` with no `--only`, then `--dist-test` and
  `--dist`.
- `npm run build:pages`, `node scripts/quest/pagesCheck.mjs`, `node scripts/quest/webParity.mjs`, then
  `npm run build:quest`, because `build:pages` leaves the web page's own VR build in `dist-quest/`.
- The unit tests once on Node 20, which GitHub uses: `npx -y node@20 node_modules/vitest/vitest.mjs run`.
- `scripts/quest/sonnetQa.sh sprint-<letter> <commit before the sprint>` over the whole sprint, then fixes.
- A sprint entry in the log: done, how it was checked, what failed, what was not checked. Commit it on its own:
  `VR log: sprint-<letter>`.

**Which rules win.** For this work the owner has agreed that sections 1 to 3 win over `AGENTS.md`, `CLAUDE.md` and
`docs/vr-plan.md` on these points only:

- The Swift tests and Xcode builds `AGENTS.md` asks for before a commit are not needed, because nothing here touches
  `native-apple/`. Do not regenerate native cities or text either: the shared ones do not change.
- VR's endings, coach, Home and levels may differ from the other editions. "Both editions" rules bind the flat game.
- `docs/vr-plan.md` still mentions walking, milestones, another build order and 250,000 triangles. This plan wins.

- The Safari check `AGENTS.md` asks for after a change to `public/sw.js` is the owner's, before publishing: put it in
  `docs/vr-headset-test.md` and go on.

Everything else there still applies, above all its safety, privacy and wording rules.

**The log** is `docs/vr-build-log.md`. One line per task: task, commit, checks, QA rounds and verdict, what is open.

**To resume after a stop,** read the log, `git log` and `git status`. Finish or revert your own half-done work first;
never revert changes you did not make. A task committed but not in the log still needs its review. If every task of a
sprint is in the log but its `sprint-<letter>` entry is not, do that sprint's checks before the next sprint. Remove a
left-over `mouthlife-parity-*` worktree (from `webParity.mjs`); it is not another agent. Then go on with the first task
that is not done.

**When something does not fit.** If names or numbers in a task are out of date but its purpose is clear, do what the
purpose needs and log the difference. If a task truly cannot be built, log why, skip it and anything that needs it,
and go on. Stop the run only if the flat game's tests fail and you cannot fix it, or if the repo is damaged.

**Known in advance.** The emulator cannot show comfort, sharpness, reach or frame rate. Tasks marked **[H]** are
"built, not proven on a headset" in the log, never "works in VR".

## 3. Decisions and budget shares

| Question | Decision |
| --- | --- |
| Device | Quest 3S first: 72 frames a second, controllers and hands. PC VR and Vision Pro come after it |
| Walking and teleport | Not in the game. The cockpit is the game |
| City look | Stays the default. The museum look stays as it is and gets no new work |
| Songs | The recordings stream online; the built-in synth plays offline |
| Speech | Captions and sound, no voice acting |
| Triangle limit | 400,000, up from 250,000. Today's worst view is 248,806, and the street's 3D buildings (G1) alone can add 100,000. `docs/vr-plan.md` §5.2 proposed 750,000 for the 3S; 400,000 is the careful step until the owner's test |

Today the cockpit draws at most 92 calls. Shares for what this plan adds, both eyes together:

| Feature | Calls | Triangles |
| --- | --- | --- |
| Two pointing rays and their dots (A6, B3) | 6 | 400 |
| Captions (C6) | 2 | 100 |
| Gloves, stick and lever (D4) | 4 | 6,000 |
| Wrist panel (D5) | 2 | 100 |
| Floss strand (F3) | 2 | 1,000 |
| 3D buildings (G1), in place of the drawn blocks | 0 | 100,000 |
| Germ faces (G4) | 2 | 12,000 |
| Moments (G5) | 4 | 8,000 |
| Ghost glove, first city only (H4) | 2 | 3,000 |
| **Worst case, everything at once** | **116** | **about 379,500** |

Rays show only with a card or Home open, so they never really meet the floss strand or the moments.

## 4. Order

| Sprint | Outcome for the player |
| --- | --- |
| A. Trust | Gentler flights, sharp text, nothing reacts behind a system menu, the right city opens |
| B. Groundwork | Nothing visible: input, menus and text become safe to extend |
| C. Interface | Menus that look designed, read easily and speak ten languages |
| D. Hands and reach | Tracked hands, left-handed and one-handed play, controls you can hold |
| E. Sound | Real songs, sound that comes from places |
| F. Cleaning | Brushing, flossing and pouring with your own hands |
| G. Graphics | Livelier germs, better light and contact, richer moments |
| H. Arrival | A VR Home, the crystal prologue, a taught first city |
| I. Replay | Reasons to come back |
| J. Proof | Look-and-pinch, standards, a long run, and the owner's test kit |

---

## 5. Sprint A: trust

### A0. Plaque with folds and ridges — small **[H]**
**Why.** Near the cab, plaque is flat colour. This gives it soft folds that catch the light. It is written and tested.
**Files.** `docs/vr-patches/A0-plaque-film.patch`.
**Change.** `git apply --index docs/vr-patches/A0-plaque-film.patch`, then the checks of section 2 and the commit. Change
nothing in it unless a check fails. It adds one small picture (17 KB), read once per pixel and only on plaque near the
eye: no new draw calls, triangles or programs.

### A1. One file for the numbers — small
**Why.** Everything is coded before anyone wears the headset, so tuning must be quick.
**Files.** new `src/quest/tuning.ts`, `src/quest/main.ts`.
**Change.** A typed object, `TUNING`, with a name, unit, safe range and one-line reason for every *start value* in
this plan; tasks add theirs. In the test build only (`TEST_HOOKS`), `?tune=strokeCm:5,pinchCloseCm:1.8` overrides
them, clamped to the range, and a wrong name shows an error on the page.
The page's status line is rewritten while the app starts: show the error after that.
**Tests.** Every default lies in its range; parsing; the release build has no `?tune` (run `smoke.mjs --dist` too). Add
new test-only names to `TEST_ONLY_NAMES` in `smoke.mjs` here and in every later task that adds one.

### A2. Budget in every city, in the suite — medium
**Why.** The check only looks at Toronto. Four cities once broke the limit unnoticed.
**Files.** `scripts/quest/smoke.mjs` (new `--only citybudget`), `scripts/quest/webParity.mjs`, `docs/vr-plan.md`;
`main.ts` and `finale/finaleSession.ts` under `TEST_HOOKS`: hooks to start any city's flight or the grand ending, to
jump to a time in it, and to add 40 objects.
**Change.** For all six levels (five cities and Pulp Rescue): 12 fixed places inside `playableMaskBoxes` by 4
headings, with germs alive, foam and a Dye Scan running. Also each city flight and the grand ending, sampled every
half second. Fail over the limits; print the worst view and what is drawn in it. `BUDGET_MAX` and
`ENDING_MOST` both become 400,000 triangles, and the `250000` written out in the budget report uses `BUDGET_MAX`.
**Web parity:** set both `BASE` and `INDEX_BASE` to the commit just before "VR sprint plan, ready to code", so work on
the other
editions that landed before this run counts as the starting point. Add a table `SHARED_EDITS`, empty for now: each later
task with **Shared files** adds its own row, the file and the built files it changes (`sw.js`, `assets/index-*.js`).
A built file in the table may differ only once one of its shared files has really changed since the base. Every other
built file must still match byte for byte, and any other changed shared file still fails. Add `vite.config.ts` to the
files it compares (E1 edits it).
**Done when** it passes today and fails when a `TEST_HOOKS` hook adds 40 objects.

### A3. Draw the comfort edge in flights — small
**Why.** The flight works out a vignette and never shows it: `shell.overlay` is in the city's scene, but a flight
draws `finaleSession.activeScene`.
**Files.** `finale/finaleSession.ts`, `finale/FinalePlaques.ts`, `main.ts`.
**Change.** Add `comfortOverlay: THREE.Object3D` to `FinaleSessionDeps` and pass `shell.overlay`. It joins the finale
scene in `moveRigToFinale()`, with the rig and not before: until then the city still draws and needs it for its fades.
`restoreRigToGameplay()` returns it, so `withGameplayRig()` keeps working. `restoreRigToGameplay()` does nothing when the
rig never moved, so `disposeWorldOnly()` also puts the overlay back in `gameplayScene` itself, before it clears. In
`main.ts`, once the ending owns the picture (`finaleOwnsRender`, so not during the curtain, when the city still draws
and `seatCab()` eases its own vignette) and `rideSpeedMps` is null, set `cab.vignette = 0` and call
`shell.setOverlay(0, 0)`. Draw order: vignette 1000, the ending's HUD 1002, its black veil 1005; cards stay at 920,
or 1010 over fades. Apply the test hook `held.hideOverlay` on the finale's render path too: that path returns early
today.
**Edge cases.** `exit()`, a second `begin()` or a failed compile during the curtain. Leaving VR in mid-flight. An ending
watched twice. Porthole glass draws no vignette (`CabShell.setOverlay`): keep that.
**Tests.** `tests/questFinaleVictory.test.ts`: the overlay's parent in each stage and after `exit()`. Browser: new
`--only flight`; in mid-flight each eye's edge is darker than with the overlay hidden and the centre is not; the
veil closes fully; no shader compiles in flight.

### A4. Nothing acts while a system menu is up — small
**Why.** The card block (`if (overlayMode !== 'none')`) runs while the session is `visible-blurred`, so a trigger
pulled in the headset's own menu can press a game button.
**Files.** `main.ts`, `finale/finaleSession.ts`, `finale/finaleDirector.ts`, `panel/victoryModel.ts`.
**Change.** While presenting and `life.isAway`: no card input, no pointer highlight, no `ride.poke`, no haptics, and
`reportSec` and `victoryRevealSec` stand still. Add `OverlayInputGuard.suspend()`: it keeps the arming time, marks every
button as held and unreleased, and sets `navArmed = false`. Call it every away frame. The card stays drawn. In a flight,
do the same for `FinaleDirector`: while away its A, B and X count as held and not yet let go, so a button held in the
headset's menu starts or skips nothing afterwards.
**Edge cases.** `life.isAway` is also true after leaving VR (`exited`): the rule applies only while presenting, or the
report's veil would stay black on the desktop page. A missing controller alone is not "away". Enter and Escape on
the desktop keep working.
**Tests.** Guard: a button or stick held through a suspend does nothing until let go. Browser `q3c`: blur, press A
and trigger, unblur; the card has not moved. Leave VR during the report: its veil still opens.

### A5. A gentler flight — medium **[H]**
**Why.** The route peaks at about 4.9 m/s² near 24 s; the usual advice is under 4.
**Files.** `finale/ridePath.ts`, `finale/RideWorld.ts`, `tests/questRidePath.test.ts`.
**Change.** Use these points in `CITY_RIDE`; each yaw stays as it is. They measured 3.52 m/s² and 12.39 m/s on the
real `RidePath`, pass 12 rings at 2.5 a second, and move no point by more than 1.4 m.

| t | x, y, z | t | x, y, z | t | x, y, z |
| --- | --- | --- | --- | --- | --- |
| 0 | 0, 3, 0 | 13.5 | 0, 24, −106 | 26 | −4.5, 38.8, −165.5 |
| 2.5 | 0, 3.6, −9.5 | 16.5 | 0, 23.5, −124 | 28 | 0.2, 43, −186.4 |
| 5.5 | 1, 11, −37.2 | 19.5 | 0.1, 22, −134 | 30.75 | 2.5, 41.9, −218 |
| 8 | 3, 13, −60.9 | 22 | −2.7, 22.3, −141 | 33.5 | 0.5, 41.1, −249.2 |
| 10.5 | 3, 19, −83 | 24 | −7.6, 29.3, −152 | 36 | 0, 41, −260 |

Set `RIDE_COMFORT` to `maxSpeed 12.5, maxAccel 3.6, maxYawRate 15` (rings unchanged). `main.ts` sizes the vignette from
`maxSpeed`, which then follows by itself. The grand ending flies the same route at two thirds of the speed: nothing more
to do. Export `SIGN`, `TOOTH`, `PEAK` and `BURSTS` from `RideWorld.ts` for the tests.
**Tests.** The sampled limits. A unit check that the `RIDE_STILLS` places made for `SIGN`, `TOOTH` and `PEAK` still have
them inside the view (the others show the city, the rings or the portal), and that each of `RideWorld`'s `BURSTS` opens
ahead of the rider. `--only flight` saves a picture every 2 s of each city's flight; look at them: nothing cuts through
a building.

### A6. Sharp, steady text on cards — small **[H]**
**Why.** `OverlayCard` and `FinalePlaques` use `LinearFilter` with no mipmaps, at about 1.7 texels per screen pixel,
so small text shimmers.
**Files.** `panel/OverlayCard.ts`, `finale/FinalePlaques.ts`.
**Change.** Mipmaps, `LinearMipmapLinearFilter`, anisotropy `min(8, max)`, as `DashPanel` has. Move the pointer dot off
the canvas onto its own small quad, so a moving ray never redraws the card; it draws just over the card (`renderOrder` +
1), which moves between 920 and 1010. Redraw at most 20 times a second, and at once when a button's state changes.
**Tests.** Texture settings; moving the pointer causes no canvas upload. Browser `prewarm`.

### A7. Ask for the right frame rate — small **[H]**
**Files.** `xrGraphics.ts`, `main.ts`, `xrSupport.ts`.
**Change.** After `beginXrSession`, if `supportedFrameRates` and `updateTargetFrameRate` exist, ask for 72 (*start
value*). `pickFrameRate(supported, wanted)`: an exact match, else the lowest rate above it, else the highest there is,
else null. A refusal is logged with `console.warn` and nothing else: never `report(err)`, which would put an error on
the page. Add `'layers'` to the optional features.
**Tests.** `pickFrameRate`: `[72, 90]`, `[90]`, `[60]`, `[]`, undefined. `tests/questXrSupport.test.ts` gains `'layers'`.

### A8. A frame timer in the test build — medium
**Why.** Nothing has ever been timed on a headset. This is how the owner's test gets numbers.
**Files.** new `src/quest/frameTimer.ts`; `main.ts` and `panel/OverlayCard.ts`, under `TEST_HOOKS` only. `drawFrame`
returns early during a flight: end the timing in a `finally`.
**Change.** A fixed ring buffer of frame intervals and of our own JavaScript time: median, 95th and 99th percentile,
longest, and missed frames against the session's rate, per scene. With `?timer=1`, its own small strip beside the dash
(the dash is full), updated twice a second, and one extra line at the foot of the score card. The page outside VR
shows the last run's table with a **Copy** button. Memory only.
**Tests.** Percentiles and missed frames on made-up series, with the first frame and a pause. No hook in
`dist-quest/`.

### A9. Offline at `/vr` without the slash — small
**Shared files.** `public/sw.js`.
**Change.** Let navigations to `VR_PATH` without its slash pass untouched as well (`url.pathname + '/' === VR_PATH`).
Nothing else changes; never rename `CACHE_NAME`. Then test what happens offline: the VR worker's scope is `vr/`, so a
browser may show its own offline page. That is right: a wrong page is worse. Log which it is.
**Tests.** The worker's unit tests gain `/vr`, `/vr/` and `/vrsomething`, which is not VR.

### A10. Start in the right city — small
**Why.** The page always mounts `CITIES[0]`, and a win offers the next city in the list even when it is finished.
**Files.** `run.ts`, `main.ts`.
**Change.** In `recordQuestMission`, on the save as it is after recording: if every campaign city is finished, the
next city is null; else it comes from the shared `cityAfterWin` (`src/ui/hudHelpers.ts`). On load, mount the first
unfinished campaign city, or the first city if all are done.
**Tests.** Win 1 with 2 done gives 3; win 5 with 2 open gives 2; win 4 last of all gives null and "All 5 Cities
Cleared!"; a loss and Pulp Rescue give none. Update the browser checks that expect Toronto after a saved win.

---

## 6. Sprint B: groundwork

No visible change, except the pointing ray in B3. Browser pictures stay the same.

### B1. Take the card logic out of `main.ts` — medium
**Files.** new `panel/overlayController.ts`, `main.ts`.
**Change.** Move the card state and its per-frame block (`overlayMode`, `overlaySelected`, the victory, settings and
cities branches, `openCitySelector`, `executeVictoryAction`) into a class with injected dependencies and a
`step(input)` method. A4's rules move with it.
**Tests.** New `tests/questOverlayController.test.ts` with fakes: every button in every card, by A, B, X, Y, trigger
and stick.

### B2. One input router — large
**Why.** `readControllers` reads left and right gamepads only, and only the right one can point.
**Files.** new `input/router.ts`, `input/QuestInput.ts`, `main.ts`.
**Change.** The router reads `session.inputSources` and returns:

```ts
interface RoutedInput {
  drive: PadLike | null;          // the hand that steers (left by default)
  tool: PadLike | null;           // the hand that cleans (right by default)
  hapticDrive: HapticPadLike | null;
  hapticTool: HapticPadLike | null;
  rays: UiRay[];                  // at most 4, pooled
  grips: { drive: GripPose | null; tool: GripPose | null };
  modality: 'controllers' | 'hands' | 'gaze' | 'none';
}
interface UiRay { id: number; hand: 'left' | 'right' | 'none'; origin: Vec3; direction: Vec3; selecting: boolean }
```

`drive` and `tool` are **virtual pads**: hands, gaze, left-handed and one-handed play all become a `PadLike` with the
same axes and buttons. So `QuestInput`, its press latching and its wait-for-rest rules keep working and keep their
tests. **Classify each source in this order:** `transient-pointer` first, then `source.hand`, then `gamepad`. A
tracked hand also reports a gamepad on Quest, even with no `source.hand` when `hand-tracking` was not asked for or was
refused, and must never be read as a controller: the last branch takes only what `isUsableController` accepts. Here
only controllers are wired. Either hand may point at a card; the last to pull its trigger leads. The floss aim stays
on `tool`.
**Edge cases.** No pose this frame; a source that changes hand; two sources for one hand; objects reused, no garbage.
**Tests.** New `tests/questInputRouter.test.ts` with fake sources. The existing input tests, unchanged.

### B3. A pointing ray you can see — small **[H]**
**Why.** There is no ray in the game: a player sees a dot only once they already point at a card.
**Files.** new `input/pointerRay.ts`, `main.ts`.
**Change.** A thin fading ray from each pointing hand, and the dot from A6 where it lands. Shown only while something
can be pointed at (a card, Home). The leading hand's ray is brighter. Never shown for look-and-pinch. A target under
the ray lights up, with a light haptic tick when it changes.
**Tests.** When it shows and hides; one tick per change; hidden in play and in flights.

### B4. Settings that can grow — small
**Files.** `comfortPrefs.ts`, `panel/victoryModel.ts`.
**Change.** Add, with safe defaults and a check per field so an old save loads: `vignette: 'off' | 'normal' | 'strong'`
(normal), `glass: 'canopy' | 'porthole'` (canopy), `hand: 'right' | 'left'` (right), `oneHanded` (false),
`fullSpeed: 'hold' | 'toggle'` (hold), `textSize: 1 | 1.2 | 1.4` (1), `highContrast` (false), `captions` (true),
`mono` (false), `language: 'auto' | CoachLanguage` (auto; the type is in `src/config/brushCoach.ts`), `quality:
'standard' | 'high'` (standard), `seatHeightM` (0, from −0.25 to 0.25). Rows become grouped data. A row shows only
once its task has wired it.
**Tests.** Old saves, junk values, round trip; every shown row changes its own field and no other.

### B5. VR text goes through translation — large
**Why.** VR's words are not extracted, and nothing in VR picks a language. Adding them to the shared catalogue would
grow the flat app's language packs.
**Shared files.** `scripts/i18n-extract.mjs`, `scripts/i18n-translate.mjs`: a `--set vr` option. With no option both
behave exactly as today.
**Files.** new `src/quest/i18n/vrText.ts`, `src/quest/i18n/strings.en.json`, `src/quest/i18n/locales/vr-<lang>.json`;
`scripts/quest/allowedFiles.mjs`.
**Change.** `vrT(english, ...slots)` looks in the VR pack, then the shared translator, then returns the English. The
extractor's `vr` set scans `src/quest/`, skips words the shared catalogue has, and skips error messages for
developers. It reads only `.ts` files, so the words of `quest.html` move into a table, `src/quest/pageText.ts`, that
fills the page at start; the HTML keeps its English so the page reads before the script runs. Every `fillText`, dash
line, plaque, status line and page label goes through `vrT`. Text is measured after translation. The translate tool's
`vr` set reads the shared glossaries, `src/i18n/locales/<lang>.glossary.json`, and never writes them. Packs are named
`vr-de.json` and so on, so their built names cannot collide with the shared ones; add that pattern to
`allowedFiles.mjs`. `auto` uses `detectCoachLanguage` (`src/config/brushCoach.ts`).
**Edge cases.** Numbers and city names in slots; a pack that arrives after a card is drawn must redraw it (put the
language in every `drawnKey`); the offline worker stores the packs; `pagesCheck.mjs` waits for "Ready to play
offline.", which stays the English text.
**Tests.** Fail if a `fillText` gets a bare English literal, or a slot is lost. `--check` and `--check --set vr` both
run from here on, after every task. `src/i18n/strings.en.json` is unchanged.

### B6. Translate — medium
Run the translation tool on the VR set for all nine packs: plain words, Japanese in standard form with kanji, the
existing glossaries. Read German, Japanese and all three Chinese packs (`zh`, `zh-Hant`, `zh-HK`) against the English.
If the tool is unavailable, leave the missing words in English, log it, and go on. **Run it again at the end of every
later sprint** for the words that sprint added. List the packs in `docs/vr-qa.md` as "not read by a native speaker".

---

## 7. Sprint C: interface

**Direction.** One visual language: dark glass, one accent per city, real depth, few words. Cards are objects in the
cockpit, not web pages in the air. Draw text with the canvas, as now. No `troika-three-text` and no font files: ten
languages include Chinese, Japanese and Korean, whose fonts weigh many megabytes, and system fonts already cover them.

### C1. Type and layout rules — small
**Files.** new `panel/uiKit.ts`.
**Change.** Shared sizes, spacing, colours, button and pill drawing, and `fitText` (shrinks to a floor, then wraps,
never cuts). **Smallest text on any card: 32 px of 1,088** (about 14 mm at one metre); body 38; titles 60 or more.
Buttons at least 96 px high with 16 px between them. All sizes multiply by `textSize`. Contrast at least 4.5 : 1,
or 7 : 1 with `highContrast`.
**Tests.** Every language's longest string at 1.4 stays inside its box on every card: a stub measure in unit tests,
then real canvas checks in the browser.

### C2. Score card, rebuilt — large
**Why.** It holds about 25 separate pieces of text, down to 18 px. It reads like a web page.
**Files.** `panel/OverlayCard.ts` (split into `panel/cards/victoryCard.ts` and others), `panel/victoryModel.ts`.
**Change.** Three short views. **Result:** city, stars, score, one line of praise, new best. **Details:** the four
scores, time, ions, upgrade earned. **Did you know:** the dental fact. Stick left and right, or pressing a page dot,
changes the view. The buttons are the same on every view: the main one (**Next city**; **Try Pulp Rescue** when all
are done; **Try again** after a lost rescue), **Replay**, **More**. More opens a short list: Watch the flight again,
All cities, Map Room, Home (after H2), Back. A or trigger presses the selected button, B goes back, X watches the
flight again as today. Stars land one by one with sound and haptics; under Reduce Motion everything is there at once.
The one-second arming delay stays.
**Edge cases.** Lost Pulp Rescue, campaign finished, no next city, upgrade earned, opened in the Map Room, opened in
the flight's report scene, leaving VR.
**Tests.** A view model for each case; hit boxes never overlap; update `tests/questFinaleVictory.test.ts` and the
browser's `endingRound`, which looks for the `cities` button on the card.

### C3. Pause you can find — medium
**Why.** Pause is a hidden 0.65 s press of the left stick.
**Files.** `input/QuestInput.ts`, `panel/overlayController.ts`, a new dash button in `cockpit/`.
**Change.** A lit pause button on the dash, merged into the cab's existing mesh, with its own pictogram. In this task
it shows where pause is and lights up; D3 makes it pressable. Keep the stick hold. The pause card offers **Resume,
Restart city, Cities, Settings, Home** (Home after H2). Restart asks once. In the first run a line says how to pause.
**Tests.** Each way opens it once; the run is frozen; buttons held at the time do nothing on return.

### C4. Settings in four tabs — medium
**Files.** `panel/cards/settingsCard.ts`, `panel/victoryModel.ts`, `main.ts`, `quest.html`.
**Change.** At most six rows per tab:

| Play | Comfort | Sound | Access |
| --- | --- | --- | --- |
| Hand (D1) | Turning | Music volume | Text size |
| One-handed (D1) | Comfort edge | Effects volume | High contrast |
| Full speed: hold or toggle | Glass | Mono (E3) | Captions (C6) |
| Drive speed | Ending: flight or still views | Mute | Language |
| Quality | Seat height (D6) | Vibration | |
| City look | Reset my seat (D6) | | |

**Quality:** Standard is today's setting, picture scale 1.0 and shader detail 1; High is 1.2 (*start value*) and
detail 2. `DEFAULT_GRAPHICS` in `xrGraphics.ts` stays as it is. Standard's scale goes into `TUNING` (0.8 to 1.0), so the
owner can try 0.9 on the headset. The scale changes the next
time the player enters VR, and the row says so. Every row is also on the page, and the other way round. No existing
setting is lost.
**Tests.** Each row changes what it says, live where possible, and survives a reload.

### C5. A launch page that looks like a game — medium
**Why.** The first thing a player sees is a form with about ten controls.
**Files.** `quest.html`, `main.ts`, `public-quest/`, `tests/questIsolation.test.ts`, `scripts/quest/*.mjs`,
`src/quest/offlineWorker.js` if needed.
**Change.** Title art from the live 3D scene, one large **Enter VR**, a smaller **Passthrough** when offered, and one
**Options** button that opens the rest. State in plain words: no headset, no WebXR, storing for offline, ready. Erase
Save stays behind its existing steps. Add a manifest and icons so it can be installed. Their names must not match any
file in `public/`: use `quest.webmanifest`, `quest-icon-192.png` and `quest-icon-512.png`, flat in `public-quest/`
(the build does not read folders there). Add them to `ALLOWED_QUEST_FILES` and `.webmanifest` to
`TEXT_FILE` in the same file.
**Tests.** Keyboard and screen-reader order; 360 px wide. The browser helpers that use `#quest-city` and
`#quest-sound-mute` open Options first.

### C6. Captions — medium
**Files.** new `panel/captions.ts`, `cabAudio.ts`.
**Change.** A strip of its own above the dash (the dash's canvas is full; do not change its shape) for sounds that
carry meaning: zone sealed, helper awake, Surge ready, acid rising, gum sore, germ close (with left or right). One
line at a time, at least 2 s, most important first, the same line never twice within 6 s. On by default.
**Tests.** Priority, timing, repeats, language change, silence while paused.

---

## 8. Sprint D: hands and reach

Buttons that can be pressed, and the stick that can be held, come before playing with hands alone.

### D1. Left-handed and one-handed controllers — medium **[H]**
**Files.** `input/router.ts`, `cockpit/cabControls.ts`, and the control labels in `panel/victoryModel.ts`,
`panel/DashPanel.ts` and `finale/FinalePlaques.ts`.
**Change.** Left-handed swaps `drive` and `tool`, their haptics, and the drawn stick and lever. One-handed puts both
on whichever controller is present:

| Action | One hand |
| --- | --- |
| Drive / turn | Stick / grip + stick sideways |
| Scrub | Trigger |
| Floss / Surge | A or X / B or Y, tap |
| Dye Scan | Grip + A or X |
| Map / Pause | Grip + B or Y / hold B or Y 0.65 s |
| Full speed | Press the stick: on or off |

Surge fires on release here, so a hold is never both. That rule is for city play only: in flights and on cards B or Y
goes straight through, because "Hold B to skip" needs to see it held. The Pause hold has its own path in the router: it
fires at 0.65 s whatever the stick is doing, not through the stick-click hold, which needs a centred stick
(`SETTINGS_HOLD_MAX_TILT`) and has its own wait. With one-handed off, one missing controller still lets the other
do its half, as today, and the pause card offers one-handed play.
**Tests.** Every action from each single hand; no chord fires two actions; nothing sticks when a hand leaves. Labels
name the button the player really has.

### D2. Read tracked hands — large **[H]**
**Files.** new `input/hands.ts`, `input/router.ts`, `xrSupport.ts`, `sessionLife.ts`.
**Change.** Ask for `hand-tracking` as an optional feature. Read joints with `frame.fillPoses` into one fixed array.
Recognise pinch (thumb to index: closes under 1.5 cm, opens over 3 cm, *start values*) and grab (three fingertips near
the palm). Smooth joints with a One-Euro filter. A hand that loses tracking lets go after 0.15 s, its glove fades, and
it gives a soft cue when it is back. **Quest's system gesture:** while the palm faces the head (within 45°, *start
value*), pinches do nothing in the game. `hasUsableController` becomes `hasUsableInput`; the "pick up a controller"
pause shows only when nothing usable is present, and its words cover hands.
**Edge cases.** Switching between hands and controllers in mid-run; both at once.
**Tests.** Joint sets made by a script, not from a person: pinch, grab, palm to face, lost tracking. Source order from
B2. In the emulator, a pinch presses a card's button.

### D3. Press things with a finger — medium **[H]**
**Files.** new `input/poke.ts`, `cockpit/cabParts.ts`, `panel/cards/*`.
**Change.** A fingertip or controller tip presses when it crosses a button's face from the front, and the press ends
when it comes back. Cards and dash buttons (Pause, Dye, Surge, Map) share it. A button lights as the finger nears,
sinks as it is pressed, and gives a click and a tick. Cards open within reach: closer than 0.7 m when hands are in
use. Surge's button lights only when the meter is full.
**Edge cases.** From behind, sliding between buttons, resting a finger on one, two hands at once.
**Tests.** Pure geometry tests for each; one press gives one action.

### D4. Hold the stick — medium **[H]**
**Files.** `cockpit/cabControls.ts`, new `input/grabStick.ts`, `input/router.ts`, `tests/questCabControls.test.ts`.
**Change.** The gloves leave the controls and follow the player's hands. Today each glove is part of the stick or
lever; make them separate meshes, hidden while there is no hand pose. Close a grip, or a grab, within 10 cm of the
stick and the glove snaps to it: 6 cm of hand movement is full tilt, 1 cm does nothing (*start values*). Letting go
centres it. Away from the stick, grip is still Full speed and the thumbstick still steers. Both hands may hold: stick
and scrub lever. A haptic notch on grab, at full tilt and on release.
**Edge cases.** Leaning (the cab is the reference, not the head); tracking lost in mid-hold; recentre; a card that
opens while holding lets go.
**Tests.** Tilt maths; dead zone; a held stick and a thumbstick never add up; the neutral rule still applies. The test
file expects exactly two children and two disposals: update it, and keep its rule that resting controls stand more
than 36° off the nose.

### D5. Wrist panel, and a whole city by hand — medium **[H]**
**Files.** new `panel/WristPanel.ts`, `input/router.ts`, `main.ts`.
**Change.** On the steering hand, shown when the inside of the wrist faces the eyes for 0.3 s: Surge meter, zone
progress, and Dye, Surge, Map and Pause buttons. D2's palm rule stops that hand's pinches meanwhile; the other hand
presses by touch. Hidden while a card is open. One small texture, redrawn only on change. Then finish the hand
mapping: the held stick drives, pinch on the tool hand scrubs, a quick pinch near an offered gap flosses (under
0.25 s), dash and wrist do the rest, and the held stick twisted sideways turns the cab.
**Tests.** The facing rule, with a gap between on and off so it cannot flicker. Browser, new `--only hands`: the
emulator's hands play Toronto until the first zone seals.

### D6. Seat, height and standing — small **[H]**
**Files.** `main.ts`, `rig.ts`, settings.
**Change.** "Reset my seat" and the height slider in Comfort. Standing players get the same cockpit at their own eye
height: the calibration already takes the eye from the first pose, so check 1.1 m, 1.6 m and 1.9 m and fix what
breaks. The headset's own recentre (`reset` on the reference space) keeps the chosen height.
**Tests.** Rig maths at each height; the leaning fade still right; a `reset` keeps the offset.

---

## 9. Sprint E: sound

### E1. The real songs — medium
**Shared files.** `src/engine/audio/SoundEngine.ts` (option), `vite.config.ts`.
**Files.** `cabAudio.ts`, `main.ts`, `finale/finaleSession.ts`, `scripts/quest/pagesCheck.mjs`.
**Change.** New option `recordings?: { baseUrl: string; files: readonly string[] }`, used instead of the built-in
address and list in all three places that build `${import.meta.env.BASE_URL}music/`. `bundledMusic(false)` still gives
an empty list, as its test demands. A separate build value, `QUEST_STREAM_MUSIC`, is filled only when
`MOUTHLIFE_VR_PAGE` is `1`, and holds `../music/` and the file names. `cabAudio.ts` sets `disableRecordings` from
whether there are recordings. Every other VR build plays the synth. No audio is copied into `vr/`. Offline,
flights keep today's notes. Settings shows "Music: songs" or "Music: built-in (offline)". A song that fails or stalls
hands over to the synth, as `MusicTrackDeck` already does.
**Flights** play the same recordings as the flat endings; copy how `src/main.ts` and `CityFinaleOverlay.ts` do it. Load
the song when its city is mounted (`preloadFinaleTrack`; index −1 for the ending when one city is left) and make it
ready during the curtain (`prepareFinaleTrack`). `playFinaleTrack` is silent unless the song is loaded, so decide once, at
the start, with `hasFinaleTrack`. With a song: send no instrument notes to the synth, but keep effects, the ring
chimes and the notes `endingNotePlaysOverSong` allows. Use `setFinaleDucked`, and turn it off at the end. The song runs on
while the flight is paused, so stop it on pause, skip, the report and `exit()`, and start it again on resume from the
flight's own clock.
**Edge cases.** `unlockOnGesture` must prime the sound inside the Enter VR click, before any `await`. With
`navigator.onLine` false, VR does not request a song, so the offline page logs no error; when the network returns, the
next city gets its song. Headset off and on.
**Tests.** Option unit tests; the flat sound tests unchanged; `pagesCheck` sees a song answer 200 from `../music/` and
a clean offline page; a flight with its song plays no synth tune, and pausing it for 10 s leaves song and picture in
step; `dist-quest/` holds no audio; the VR worker never stores songs.

### E2. Sound from places — medium **[H]**
**Shared files.** `SoundEngine.ts`: `getAudioContext()` and `getSfxBus()`, both null until the first gesture, and
`playAt(dest: AudioNode, play: () => void)`.
**Change.** `run()` may wait for the sound to resume, so swapping the output and swapping it back does not work.
Instead `playAt` sets a target that `run()` reads at once and keeps in its closure; the effect then plays into a copy
of the voice output whose `dest` is the target. Placed effects use no stereo pan of their own, and only a little
shared reverb. The VR side keeps a pool of 8 `PannerNode`s into the effects bus, the nearest 4 HRTF and the rest
equal-power, and places germs, helpers waking, zone seals, sugar and springs. The listener follows the head. The brush
and the music are not placed.
**Edge cases.** Pool full: reuse the quietest. No `PannerNode`: today's panning. Pause silences all. A sound asked for
while suspended still lands in its place.
**Tests.** Pool reuse; node counts after 1,000 sounds; positions after a turn; the suspended case; flat tests
unchanged.

### E3. Mono and mix — small
**Shared files.** `SoundEngine.ts`: `setMono(on)`, off by default.
**Change.** One switch that folds everything to both ears equally, and a pass over levels so captioned events are heard
over the songs. **Tests.** Both channels equal with mono on; the flat mix unchanged.

### E4. Cockpit sound — small **[H]**
**Shared files.** `SoundEngine.ts`: an optional `bite?: number` for `updateScrub`, so there is one brushing sound and
not two.
**Change.** An engine hum that follows speed, brushing pitch that follows how much is coming off, a soft tick on
buttons. Made in code on E2's context and bus, quiet, off with effects volume.
**Tests.** Nothing plays while paused; no node leaks over ten minutes of emulated play.

---

## 10. Sprint F: cleaning by hand

The point of the game. Buttons always keep working, for everyone, with the same score.

### F1. Let brushing count as movement — small
**Shared files.** `src/engine/sim/WorldSession.ts`, one optional field.
**Files.** `cabAudio.ts`.
**Change.** `SessionInputCommand` gains `brushSpeed?: number` (units a second). In the bristle step `isMoving` uses
`Math.max(this.probeSpeed, input.brushSpeed ?? 0)`. Nothing else in the simulation reads it. `cabAudio` gives
`updateScrub` the larger of the two speeds.
**Tests.** Without the field, recorded runs of every city give the same state and score as before. With 2.0 and
HYDRA-1 parked: the moving rate, and no sore gums in New Orleans.

### F2. Brush strokes — large **[H]**
**Files.** new `input/gestures.ts`, `input/QuestInput.ts`, `cockpit/CabShell.ts` (`setBoom`), `haptics.ts`.
**Change.** With the trigger, or a pinch, held, the tool hand's motion relative to the cab drives the bristles. A
**stroke** is either a move of at least 4 cm followed by a turn back (the dot product of the two directions is under
−0.4), or, for circles, 12 cm of path that turns through 180° within 0.5 s. Two strokes a second or more give
`brushSpeed` 2.0; it eases to 0 over 0.3 s (all *start values*). The boom sways up to 0.35 m with the hand. The
cleaned patch stays where the simulation puts it. Haptics follow plaque coming off; a light tick marks each good
stroke.
**Edge cases.** Shaking fast is not better than steady. Driving while brushing takes the larger speed. Leaning or
turning is not a stroke. Holding still behaves as today.
**Tests.** Made-up traces: steady, shaky, slow, circular, still, dropped tracking; the same result at 72 and 90 Hz.

### F3. Pull the floss — medium **[H]**
**Files.** `input/gestures.ts`, `input/QuestInput.ts`, `cockpit/reticle.ts`.
**Change.** Near a gap the reticle offers it. Close both hands within 20 cm of each other, then pull them 25 cm apart
within 1.2 s: one floss press, with the aim from when it began. One hand: close, and pull 20 cm back (*start values*).
A bright strand stretches between the hands and snaps. A hand holding the stick lets go of it only if the other hand
closes within 20 cm of it while a gap is offered.
**Rule.** It only ever sends `fireFlossRequested`. The simulation decides the zip, so no gap can be skipped.
**Tests.** Each gap in each level still needs it (extend `questCrossingBot`); slow pulls, crossed hands and lost hands
do nothing.

### F4. Pour the rinse — medium **[H]**
**Files.** `input/gestures.ts`, `input/QuestInput.ts`, `stage/bursts.ts`.
**Change.** With the meter full, both hands within 25 cm and tipped past 60° for 0.4 s fire the Surge (*start values*).
One-handed: tip the one hand. Dash, wrist and B keep working. A wave rolls past both sides and ends in a calm moment.
**Tests.** An empty meter does nothing; brushing and holding the stick never pour.

### F5. Feel pass — medium **[H]**
**Files.** `scrubFeel.ts`, `haptics.ts`, `panel/panelModel.ts`, `stage/bursts.ts`. Not the mounds: that is G2.
**Change.** A patch that finishes gives one distinct sound, tick and glint. The dash shows "85% clean" for the zone in
reach. Foam bubbles rise with each stroke, from existing pools. The last bit of a zone is easy to find: below 5% left,
the remaining patches glint softly in turn.
**Tests.** Pools never grow; `citybudget` with everything on.

### F6. VR clock for Pulp Rescue — small
**Why.** In the automated run at the default speed it was won at 86.5 of 90 seconds.
**Shared files.** `src/engine/types.ts`: optional `rescueDurationSec` on `WorldCartridge`. `WorldSession.ts`: use it, or
the constant, in `getRemainingRescueSec` and the time-out check.
**Files.** `stage/QuestStage.ts`, `panel/panelModel.ts`, `tests/questRun.test.ts`.
**Change.** VR hands its session a copy of each level's data with a 120 s rescue and 1.15 × `parTimeSec` (*start
values*). The shared files in `src/worlds/` stay as they are. The dash's gauge divides by the session's own duration.
**Tests.** The flat clock and scores unchanged; the VR clock, its 20 s warning and its scoring. The time-out test stops
looking after 100 s: let it run to 130.

---

## 11. Sprint G: graphics

### G1. Real buildings on the street — large **[H]**
**Why.** The flights have detailed 3D buildings; the street still shows drawn blocks, and the owner finds them dull.
**Files.** `docs/vr-patches/G1-street-buildings.patch` (adds `stage/cabCity.ts`), `stage/QuestStage.ts`, `main.ts`,
`stage/cabSkyline.ts`, `stage/skyGlow.ts`, `stage/skyLife.ts`, `stage/horizonHaze.ts`, `finale/rideKit.ts`,
`finale/RideWorld.ts`, `finale/finaleSession.ts`.
**Change.** Apply the patch: the models, places and night light the owner liked. It is a trial, not finished code; tidy
it. Keep the look; places may move as far as the points below need.
- **Loading.** Load the city's kit before the prewarm, and compile and upload it there; then hide `cab-skyline-batch` and
  draw this instead. A host with no list in `CAB_CITY` (the test city), the museum look, or a kit that fails keeps the
  drawn blocks: mark the city settled so it is not tried in a loop, `console.warn`, never `report(err)`, and go on with
  the prewarm. A city changed in mid-load is dropped.
- **One kit, one texture.** Count users in `rideKit.ts` (acquire and release; a load in progress is shared). The picture
  closes only when nobody uses it, `grand` included. `finaleSession.ts` closes it today when a start is cancelled: it
  must release it instead, or it would close the street's. Both worlds share one GPU texture.
- **Culling.** As `MouthArch` does: `sortObjects` false, `perObjectFrustumCulled` off at first, and a `setCulling(on)`
  that `QuestStage.setCulling` calls, also right after attaching. Buildings out of view must really not be drawn in a
  headset session. If a view still passes the limit, use the light far copies for the back row only: up close they look
  crumpled.
- **Windows.** The trial reads each district's first stepped dial, which jumps. Spread the buildings over the district's
  four steps (`step` 0 to 3), which every city has. Not the smooth dial: Station Aurora has none. Windows start dim in a
  dirty district and brighten clearly as it is cleaned.
- **Places.** Every vertex north of the arch (`z` under −2.5); today Station Aurora's pieces reach over the board. No
  building cuts into another by more than a sliver. The CN Tower's top stays within 20° of north from (32, 16), so move
  it east. Shift x by `(worldWidth − 64) / 2`, for Pulp Rescue's narrower board. Feet stay hidden behind the teeth.
- **What stands round them.** The sky glow (z = −18) and the searchlights (z = −11) go behind the rearmost building. The
  beacons and the foot haze follow the new roofs and fronts (`roofs`, `footFaces`): `haze` and `beacons` are read-only
  today, so make them replaceable, dispose of the old ones and do it before the prewarm. The table view, the flat
  backdrop and the museum look stay as they are. `update()` gets the eye every frame.
- **Hooks and checks that read the old blocks.** `hideLayer('cabSkyline')`, `cabSkylineBlocks()` and
  `cabSkylineLights()` in `main.ts`; `hazeChecks` (its `probeZ`, and names that start with `cab-skyline`),
  `skyLifeChecks` and the window-light check in `smoke.mjs`. Keep what each proves. City changes there must wait for
  `prewarmState` to be done, not for eight frames.
**Tests.** Every model named is in its city's kit; every district of all five cities has a live dial; the place rules
above, from the real vertices; the fallback; one load
for two users; a cancelled ending leaves the street's picture open; memory returns after ten city changes; context loss
and return. `--only citybudget`, `cab`, `haze` and `life`. Pictures of all five cities and Pulp Rescue facing north and
north-east, looked at.

### G2. Plaque that gives way — medium **[H]**
**Files.** `stage/mounds.ts`, `stage/streetShader.ts`, `scrubFeel.ts`.
**Change.** Plaque thins, cracks and lifts in step with strokes, and clean enamel shines wet for a moment. Same pools
(`MOUND_CAP`), same draw calls, no extra texture reads beyond A0's.
**Tests.** `tests/questStreet.test.ts`; pools never grow; before and after pictures of the same spot in two cities.

### G3. Contact and light — medium **[H]**
**Files.** `stage/mouthModels.ts`, `stage/gumShader.ts`, `stage/skyLook.ts`, `stage/cabSky.ts`, `stage/streetProps.ts`.
**Change.** Soft darkening where tooth meets gum, where props meet the street, and between teeth: worked out when the
meshes are built, in vertex colours, as `buildWallTeeth()` already does for its feet.
`buildMouthArch()` and its `ARCH_VERT` have no such attribute yet: add one. `streetProps.ts` already darkens the foot of
each prop: adjust that, do not add a second layer. The model files (`.mlk`, `.mlp`) have no colours, and their format
stays as it is. Each city gets a time of day: sunrise, lamplight, neon dusk, sea sun, Earthlight. Those values are a
VR-only table by city in `skyLook.ts`, passed to `cabSky.ts`, whose `skyStops` knows
no city today. Nothing in `src/worlds/` changes.
**Tests.** Programs and draw calls unchanged; a picture of each city; dash, reticle and needle stay readable in each.

### G4. Germs with character — medium **[H]**
**Files.** new `stage/germLook.ts`, `stage/QuestStage.ts`. Not `EntityBatchRenderer.ts`, which already wobbles and
squashes them.
**Change.** Germs have no faces today: four plain balls. Add one instanced mesh of eyes (2 stereo calls), placed from
`session.mutans` each frame: they look at the player, blink one at a time, squeeze shut when stunned
(`stunRemaining`), and widen before a hop. A bright rim on the germ material, patched on VR's copy. Helpers wake with a
stretch and a ring of bubbles from the existing pools, when a site turns `restored`.
**Edge cases.** Still under Reduce Motion. Blinks are not flashes. Nobody looks frightening.
**Tests.** At most 2 more calls; no memory per frame; the shared file unchanged; warm-up covers the new programs.

### G5. Four moments — medium **[H]**
**Files.** `stage/bursts.ts`, `stage/QuestStage.ts`, `cabAudio.ts`.
**Change.** Zone sealed (light runs block by block for 2 s), city won (a still breath before take-off), Surge (a wave
with a foam edge), Dye Scan (a sheet of light that leaves colour behind). Each has one sound cue, one haptic pattern
and a calm version.
**Tests.** Budget during each; no region flashes over 3 times a second, measured from frames.

### G6. First view of each city — medium
**Files.** `stage/propPlacement.ts`, new `stage/startViews.ts` (VR start headings), `main.ts`.
**Change.** From the first seat the player sees teeth that read as teeth, the landmark and the way in. Move props and
the starting heading for it; the simulation's start place does not move. Save one picture per city to
`docs/vr-captures/` for the owner, under 400 KB each.
**Tests.** Browser rounds that assume Toronto's heading 0 place the cab themselves.

### G7. Quality for stronger machines — small
**Files.** `xrGraphics.ts`, `main.ts`, settings.
**Change.** Standard on any Quest. High is chosen by itself only when the device is clearly a PC, and the player can
always change it. Never guess High when unsure. **Tests.** The choice rules; Standard unchanged.

---

## 12. Sprint H: arrival

### H1. A stage for places that are not cities — medium
**Files.** new `src/quest/places/PlaceSession.ts`.
**Change.** Generalise what `FinaleSession` does with the rig (borrow, anchor, recentre, veil, give back) so Home and
the prologue reuse it. Flights keep their behaviour. Only one place holds the rig at a time.
**Tests.** Borrow and give back in every order, including leaving VR half way.

### H2. Home in orbit — large **[H]**
**Files.** new `places/HomeWorld.ts`, `panel/overlayController.ts`, `smoke.mjs`.
**Change.** A quiet room with a window on the Earth. The globe is in front, within reach, with a pin per city: point or
touch, see its name, best result and finish, then travel through the existing fade. The Starlight Sparkle hangs above
with one cusp lit per finished city. Settings to one side, results to the other. Entering VR opens here, or the
prologue the first time; an unfinished run offers **Continue**. Build the globe for VR: the shared
`OrbitalEarthBackdrop` has no `dispose()` and a fixed size. Reuse its pure helpers, such as `latLonToUnitVec3`. At most
110 calls and 250,000 triangles.
**Edge cases.** Pulp Rescue's place; all cities done; passthrough; a save that cannot be written; opening VR with a
flight waiting.
**Tests.** New `--only home`: every city reachable by each input type; back to Home from pause and the score card;
memory returns after ten trips. The other rounds expect to start in a city: give the test build `?start=city`, and
let the release build's round go through Home.

### H3. The crystal — large **[H]**
**Shared files.** `src/ui/CosmicIntroOverlay.ts`: export `COSMIC_BEATS` and `MOHS_SPECIMENS`, nothing else.
**Files.** new `places/PrologueWorld.ts`.
**Change.** The enamel crystal floats within reach. Take it, turn it, pass it between hands. Each beat changes what it
shows. Beat 2 says "Compare the samples": five small samples (gold, iron, enamel, quartz, diamond) float in order of
hardness, and touching one shows its line. Nothing advances by itself; **Next** and **Skip** are always in view. The
last beat names the sink brush: in VR it ends on "Then take the same care at the sink" instead. Played once, replayed
from Home. The shared module must not bring page code into VR: check the bundle's size.
**Tests.** New `--only prologue`: each input type finishes it; skip at each beat; still under Reduce Motion.

### H4. A first city that teaches — medium **[H]**
**Files.** new `src/quest/coach.ts`, `main.ts`. (`guide.ts` only steers the needle.)
**Change.** Use the flat game's coach rules (`src/config/firstCityCoach.ts`: `newCoachState`, `coachAdvance`,
`coachCurrentStep`, `coachApplies`) with VR's own lines, one set per input type. One thing at a time, shown where it
happens: a ghost glove demonstrates, the player copies. Done is remembered under its own Quest key. Skippable. Aim:
under four minutes from Enter VR to the first zone sealed.
**Tests.** The steps from real session events; never on a second visit; nothing to do with a step already done.

---

## 13. Sprints I and J

### I1. Results worth keeping — medium
**Files.** `places/HomeWorld.ts`, new `places/shelf.ts`.
A shelf in Home: per city the best grade, score and time, and the earned star as an object to pick up and turn. Read
from the existing VR save; anything new gets its own Quest key. **Tests.** Empty, partly full and full; an old save.

### I2. Acid Rush — large
**Files.** new `src/quest/modes/acidRush.ts`, `stage/QuestStage.ts`, `run.ts`, Home's globe.
**Change.** An opt-in harder visit to a finished city, offered on its pin. It is a changed copy of the level's data, as
in F6, so no shared file changes. *Start values:* a sweet sip every 18 s (12 s in Tokyo, whose own is 22) through
`stephanSipIntervalSec`; two more sugar crystals, at places from a fixed list per city that the test bot can reach;
1.0 × the VR par time. It still cannot be lost. It keeps a personal best under its own Quest key, and gives no ions,
stars or upgrades, so normal progress is untouched. Its rules are three short lines on the card before it starts.
**Tests.** The test bot wins every rush at Gentle speed; normal scores and the save's other fields stay byte for byte
the same; erase clears the bests.

### I3. Flow — medium
**Files.** new `src/quest/flow.ts`, `cabAudio.ts`, `stage/ambientMotes.ts`.
**Change.** A quiet chain for brushing well. It grows by one for each second in which plaque comes off, survives a
1.5 s gap, and ends softly after that (*start values*). It warms the light and the music a little and adds bubbles from
the existing motes; the shared enamel shader's 12 foam slots stay as they are. The longest chain shows on Details. It
never ends with a bad sound and adds no score. **Tests.** Chain rules; under Reduce Motion only the count.

### J1. Look and pinch — medium **[H]**
**Why.** On Vision Pro a pinch arrives as a short-lived `transient-pointer` source with no buttons. It comes last
because the Quest comes first.
**Files.** `input/router.ts`, `sessionLife.ts`, `main.ts`.
**Change.** Use `selectstart` and `selectend`, aiming with the ray from the first frame. What a pinch does is decided
once, at its start, in this order: (1) on a card or button, it presses on release; (2) with a gap offered and under the
ray, a tap under 0.25 s that moves less than 3 cm flosses; (3) anything else steers once the hand has moved 3 cm, and
brushes whatever plaque is in reach while it is held. A second hand's pinch only brushes. Between pinches there are no
sources at all: once a session has seen a `transient-pointer`, an empty list is not a missing controller, so it must
not pause. Nothing may depend on hover, because the page never learns where the eyes look.
**Edge cases.** A pinch that began on a card never steers when the card closes; a cancelled pinch; no sources before the
first pinch, where the card says "Look and pinch to start".
**Tests.** Fake transient sources through the router, and the pause rule. `docs/vr-qa.md` says that no Vision Pro was
tried.

### J2. Standards pass — medium
Walk through the W3C XR Accessibility User Requirements and Meta's and Apple's guidance line by line in
`docs/vr-qa.md`: met, or not met and why. Add a flash check for every effect, and a test that gesture code never
touches storage or the network. Run the translation tool for the last words, and both `--check`s.

### J3. Long run — medium
Automated: an hour through every city, flight, Home, prologue and pause. Memory, textures, programs and audio nodes
end where they began.

### J4. The owner's test kit — small
**Files.** `docs/vr-headset-test.md`, `docs/vr-qa.md`, `docs/vr-plan.md`.
Turn section 14 into a checklist with boxes, checked against what was really built: each step, what should happen, and
the `TUNING` name to change if it feels wrong. The exact commands to build the test build, serve it on this Mac and
open it on a Quest 3S by cable (`adb reverse`, then `localhost`, which WebXR accepts). Bring `docs/vr-plan.md` up to
date. End the log with every open finding, everything not proven, and everything skipped.

---

## 14. The owner's headset test, once all is coded

On a Quest 3S, with the test build and `?timer=1`. Write down the headset's software version.

**1. Comfort and frame rate (20 minutes).** Toronto for five minutes, its flight twice, still views once. Then the
worst view `citybudget` printed, for two minutes. Pass: 72 frames a second in 99% of frames; the edge closes in
flights; discomfort never over 2 out of 10; card text reads without leaning. Open the headset's menu on the score card
and press buttons: nothing happens.

**2. Hands (40 minutes).** Toronto and New Orleans by controller, by hand, left-handed and one-handed. Brush, floss,
pour, pause. Is brushing by hand better than the button? Did the arm tire? Does the palm-up system gesture leave the
game alone? Change `?tune` values on the spot and note the ones that feel right.

**3. First time (60 minutes).** Someone who has never seen it: prologue, Home, one city, one flight. Watch, do not
explain. Pass: under four minutes from Enter VR to the first zone sealed, and they ask for another city.

**Decided by the results:** the final `TUNING` values, 72 or 90 frames a second, the triangle limit, picture scale for
Standard, and whether wider rings in the flight feel better.

## 15. Left out, and why

| Idea | Why |
| --- | --- |
| Walking, teleport | Section 3. The flat game never had it, and the cockpit is the game's strength |
| A practice bench with large teeth | Needs new cutaway models and repeats what F teaches. Worth a later plan |
| KTX2 textures | A flight's one picture takes about 22 MB, far under the 128 MB limit, and the files would download larger |
| Tilting the cockpit in turns | Even a tilted frame suggests a tilted horizon |
| `troika-three-text` and font files | Section 7 |
| Hand or head recordings, online scores, sharing | Privacy rules |
| Unity or Unreal | The web reaches every headset with no install and shares the game's rules |
| A store package | Web first; a later plan |
| Voice control, screen reader in VR | WebXR offers neither today; recorded as not met in J2 |
