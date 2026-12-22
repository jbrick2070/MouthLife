# MouthLife VR: full sprint plan

**Version 7, 19 December 2026: section 16 is the plan for everything from G1 on.** Where it differs from the sections
before it, section 16 wins. `docs/vr-patches/APPLY-V7.md` has the start message, the patches and the commands.

Version 5, 17 December 2026, checked against `8d78c3d`; reviewed and rehearsed by the agent that will code it. It
replaces the build order in `docs/vr-plan.md` §7. The budgets (§5), standards (§6) and look (§4) there still hold
unless this plan says otherwise.

Version 6, 18 December 2026, two changes to make the run faster after sprints A and B. Section 2's checks run in a
new order: "What version 6 changed" there lists every check that moved, and none was removed. And every task from C5
to J4 has **Code notes** under it, read from the code at `9097b2a`. Two tasks are new, C7 and C8: fixes and frame-time
clean-up from a read of the code built so far. No other task's goal changed; where a note makes
a task smaller (D3's sinking caps and click, I3's light) it says so. Nobody has run the version 6 order, and
nobody has built or run anything the code notes describe: they come from reading only.

**Goal.** A world-class Quest app. A player of about 10 or older on a **Quest 3S** is comfortable, finds the
controls easy, loves the cleaning, can read everything, and wants to show it to a friend.

**How it is built.** One coding run, all sprints, A to J. Claude Sonnet 5.6 reviews every task. Nothing waits for a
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
2. Run the quick checks, in this order:
   ```
   node scripts/i18n-extract.mjs --set vr
   npx tsc --noEmit
   npm run build:quest:test
   npm run build:quest
   npx vitest run
   ```
   The unit tests come last because some of them read `dist-quest/`.
   `npx vitest run` already runs both `i18n-extract --check`s (`tests/questVrText.test.ts`); run them by hand only to
   read why that test failed. If that test fails because a VR pack has a stale key or covers 95% or less, run
   **Translate** (below) now and add the packs to the task's commit. Otherwise new words wait for the end of the
   sprint, in English until then.
3. Commit.
4. Start these two together, and wait for both:
   - The task's browser checks from **Browser checks by task** (below), one after another:
     `node scripts/quest/smoke.mjs --only <group>`. They need `PLAYWRIGHT_DIR`, a folder with Playwright installed; the
     start message names it. A task with "none" runs no browser check here.
   - Sonnet 5.6's review: `scripts/quest/sonnetQa.sh <task> <commit before the task>`. It is read-only and prints
     findings and a verdict. Exit 0 is a pass, 1 is a fail, 2 means the review did not finish.

   Edit no file and make no commit while either runs. A browser check that failed while the review was running is
   run once more alone; only a failure alone counts. A real failure is fixed like a review finding, in the same
   `VR <task> QA` commit, and its group is run again.
5. Check each finding in the code. Fix every real BLOCKER and MAJOR, and MINORs that are quick. Answer a wrong
   finding with file and line in the log. Commit, then review again **from the same base**. At most three rounds;
   what is still open goes in the log as open. After a restart the base is still the commit before `VR <task>`, and
   `VR <task> QA` commits already there count as rounds.
6. Exit 2: wait a few minutes and try twice more. If it still fails, log `QA NOT RUN`, go on, and run it at the
   end of the sprint. Never record a pass that did not happen, and never review your own work in its place.
7. Add a line to the log and commit it on its own: `VR log: <task>`. A task that changed no code is only logged, not
   reviewed.

**After each sprint**

In this order:

1. **Translate** (below) for the words the sprint added. Read German, Japanese and the three Chinese packs against the
   English, as in B6. Commit: `VR sprint-<letter>: translate`. With no new words there is no commit.
2. The quick checks of a task: `npx tsc --noEmit`, `npm run build:quest:test`, `npm run build:quest`, `npx vitest run`.
3. The whole browser check, alone on the machine, nothing else running:
   - **Sprint C and sprint J:** `smoke.mjs` with no `--only`, then `--dist-test`, then `--dist` (about 40 minutes).
     In sprint C, also log each check the dev run has and `--dist-test` lacks. Today that is the `ending` round,
     which only `runDev` calls, and the one-line "hook is read-only" check.
   - **Sprints D to I:** `smoke.mjs --dist-test`, then `--dist`, then on the dev server `--only ending`,
     and `--only <group>` for any other round that `runDistTest` does not call. The built bundle is
     what the player gets, and the tasks' own browser checks already ran on the dev server.
   - A new round (`hands`, `home`, `prologue` and any other) goes into both `runDev` and `runDistTest` in the task
     that adds it.
   - If a check fails here that a task's own checks did not run, find the cause with `git log` and `git diff` over
     the sprint's commits and fix it at HEAD as `VR sprint-<letter> QA: …`. Never check out an older commit in this
     folder. Run the failed run again, whole.
4. `npm run build:pages`, `node scripts/quest/pagesCheck.mjs`, then `npm run build:quest`, because `build:pages`
   leaves the web page's own VR build in `dist-quest/`. Then `node scripts/quest/webParity.mjs`.
5. Then these together: `scripts/quest/sonnetQa.sh sprint-<letter> <commit before the sprint>` over the whole sprint,
   beside the unit tests once on Node 20, which GitHub uses: `npx -y node@20 node_modules/vitest/vitest.mjs run`.
   Edit no file and make no commit while they run. A test that failed while the review was running is run once
   more alone; only a failure alone counts. Then the fixes.
6. A sprint entry in the log: done, how it was checked, what failed, what was not checked. Commit it on its own:
   `VR log: sprint-<letter>`.

**Translate.** The seven base packs at once, then the two that read another pack, in this order:

```
for l in es fr de pt ja ko zh; do node scripts/i18n-translate.mjs $l --set vr > /tmp/vr-i18n-$l.log 2>&1 & done; wait
node scripts/i18n-translate.mjs zh-Hant --set vr --reference zh
node scripts/i18n-translate.mjs zh-HK --set vr --from zh-Hant
```

Each run writes only its own `vr-<lang>.json`, and the tool exits 0 even when it fails, so read the last line of each
log: a pack that did not say "finished: all strings translated" is run again alone, up to twice. `zh` must be
complete before `zh-Hant` starts, and `zh-Hant` before `zh-HK`: each takes its words from the one before. If the
seven at once fail in a way one alone does not, run them one after another from then on and log it. A key that was
only deleted from the English stays in the packs as a stale key: `node scripts/i18n-translate.mjs <lang> --set vr
--fix-only` removes it, for each of the nine. After the first run of seven at once, look at the new
words in every pack, Spanish, French, Portuguese and Korean too: each must be in its own language. If the tool is
unavailable, B6's rule holds.

**Browser checks by task.** These run after the commit, on the dev server. The list is the least to run: add a group
whenever the task changed something that group checks, and never leave one out. `cab` takes over 25 minutes; only G1
runs it in a task. "+ pages" means `npm run build:pages`, `node scripts/quest/pagesCheck.mjs`, then
`npm run build:quest` again. "+ parity" means `node scripts/quest/webParity.mjs`, with the task's `SHARED_EDITS` row.
"+ dist" means `node scripts/quest/smoke.mjs --dist`. "+ pages" and "+ parity" write build folders
that unit tests read, so they start only after the review has ended; "+ dist" only reads and runs with the groups.
Read only your own task's row; the plan's text for a later task still waits until you get to it.

| Task | Run | Why |
| --- | --- | --- |
| C4 | as version 5 said: `prewarm`, `iwer`, `budget` | It was under way when version 6 arrived |
| C5 | `iwer`, `g4`, `citybudget`, + dist, + pages | `g4Round`, `pickCity` and the release rounds use `#quest-city` and `#quest-sound-mute`, which move behind Options; new files join the build; the status words change. `cityRounds` has no `--only`: the sprint's whole run covers it |
| C6 | `prewarm`, `budget` | A new strip: 2 calls |
| C7 | `iwer`, `flight`, `ending`, `prewarm`, + parity | Flight fixes, card presses, the parity script itself |
| C8 | `iwer`, `q3c`, `budget`, `citybudget`, `prewarm` | Same pictures and counts as before; the probe's numbers in the log |
| D1 | `iwer`, `controls` | Which hand drives; the drawn stick and lever swap |
| D2 | `iwer`, `q3c` | Session features; a pinch presses a card |
| D3 | `q3c`, `lamps`, `prewarm` | Buttons that light and sink |
| D4 | `controls`, `budget`, `prewarm` | Gloves become their own meshes: 4 calls |
| D5 | `hands`, `budget`, `prewarm` | Named by the task; 2 calls |
| D6 | `iwer` | Where the eyes sit |
| E1 | `flight`, `g4`, + dist, + pages, + parity | A flight with its song; no audio in the build; shared files |
| E2, E3 | + parity | Sound only, but a shared file |
| E4 | none | The sprint's end runs parity straight after it |
| F1 | + parity | A shared file |
| F2 | `iwer` | The scrub path |
| F3 | `iwer`, `budget`, `prewarm` | The strand: 2 calls |
| F4 | `budget`, `prewarm` | The wave |
| F5 | `citybudget`, `prewarm` | Named by the task |
| F6 | none | Clock and score, in the unit tests; the sprint's end runs parity straight after it |
| G1 | `citybudget`, `cab`, `haze`, `life`, `prewarm` | Named by the task |
| G2 | `prewarm`, `budget` | Same calls and pools |
| G3 | `prewarm`, `budget`, `gum`, `sky` | Programs and calls unchanged |
| G4 | `prewarm`, `budget` | Eyes: 2 calls (`g4` is an older round with the same name, already in the whole run) |
| G5 | `prewarm`, `citybudget` | Budget during each moment |
| G6 | `iwer`, `budget`, `citybudget` | Start headings move |
| G7 | `iwer` | Quality on entering VR |
| H1 | `flight`, `ending` | Flights borrow the rig through the new code |
| H2 | `home`, `iwer`, `prewarm`, + dist | Named by the task; the release build goes through Home |
| H3 | `prologue`, `prewarm`, + parity | Named by the task; a shared file |
| H4 | `iwer`, `budget`, `prewarm` | Ghost glove: 2 calls |
| I1 | `home`, `prewarm` | A shelf in Home |
| I2 | `home` | Offered on the pin |
| I3 | `prewarm`, `budget` | Warmer light, more motes |
| J1 | `iwer`, `q3c` | A new input source |
| J2, J4 | none | Documents and unit tests |
| J3 | its own hour-long run, the full hour | The one exception to "edit no file": write J4's files under `docs/` while it runs, nothing else. Commit J3 first, then J4 |

Any task that changes how a card is laid out also runs `uikit` (quicker than the keyboard round that holds it).

**Code notes under the tasks.** From C5 on, each task ends with code notes: what the code holds today, the steps
in order, the names to use for new things, the tests that change, and what to keep. They were written by reading
the code at `9097b2a`, before C4 and everything after it existed, and nobody has built or run them.
- The task's own text is the goal. The notes are one way to reach it, chosen so that nothing has to be decided
  mid-task. Follow them unless the code says otherwise.
- A name the notes give to something an earlier task was to build may differ from what that task really built: use
  what is in the code. If a note does not fit the code, reach the task's goal the simplest way and log one line.
- A file the notes name inside `src/quest/`, `tests/` or `scripts/quest/` may be edited by that task, whether or
  not its **Files** line lists it. A shared file may be edited only if the task or its notes name it, and each one
  needs its row in `SHARED_EDITS` in `scripts/quest/webParity.mjs`.
- A task that adds a browser group (`hands`, `home`, `prologue`, `vg1`, `vg5`, `long`) also runs it.
- New numbers marked *start value* go into `tuning.ts` with a range, as rule 10 says.

**A second coder.** Another agent works on the flat game and the Apple app in its own folder and branch
(`.claude/worktrees/apple-models`, branch `apple-models`) and pushes to GitHub. It never touches this `master`.
- Never pull, fetch into, or merge `origin/master` during this run. The flat game there has moved on from
  `8d78c3d`, and the parity check and `tests/questVrText.test.ts` both compare against `8d78c3d`. The owner does
  one merge after J4 (the steps are in J4's notes).
- That agent has changed `src/engine/render/CartridgeMeshBuilder.ts` and `EnamelBiophysicsMaterial.ts`, which VR
  reads. No VR task edits either file.
- It has also changed `tests/eraseSave.test.ts`. New erase tests for VR go in `tests/questEraseSave.test.ts`.
- Both run on this Mac. A browser check that fails on a timeout while another build is running is run once more,
  alone, before it counts as a failure.

**What version 6 changed, and what each change gives up.**

| Before | Now | What is given up |
| --- | --- | --- |
| `prewarm`, `iwer`, `budget` on every task that named no group | The groups in the table | A break in an unlisted group shows at the end of the sprint, not in its task |
| Browser check, then commit, then review | Commit, then browser check and review together | Nothing checked less; a check may need a second run alone |
| Translation run whenever words changed | Only when the pack test fails, and at the end of the sprint; seven packs at once | New words stay English inside a sprint; a translation too long for its card shows at the end of the sprint |
| Whole dev run at the end of every sprint | Whole dev run in sprints C and J; D to I run the built bundle whole plus the dev-only rounds | Code that only the dev server runs is checked whole twice, not eight times; so is "hook is read-only" |
| Sprint review after the Node 20 tests | Beside them | Nothing |
| Unit tests before the two builds | After them | Nothing: they read the fresh build |

Sonnet still reviews every task. In sprints A and B it found a real MAJOR in three tasks (A8, B3, B5), and the two
sprint reviews found none, so the task review stays.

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

**Code notes** (read from the code, not built or run).
- **Today.** `quest.html` holds every control inside `#quest-bar`: `#quest-settings` (with `#quest-city`, `#quest-look`,
  `#quest-turn`, `#quest-speed`, `#quest-haptics`, `#quest-sound-mute`, `#quest-music-vol`, `#quest-sfx-vol`,
  `#quest-erase`), then `#quest-buttons` (`#quest-enter-vr`, `#quest-enter-ar`), `#quest-status`, `#quest-save-status`,
  `#quest-offline`. `main.ts` reads `quest-canvas`, `quest-enter-vr`, `quest-enter-ar`, `quest-status` and `quest-city`
  with no null check, so Options hides controls and never removes one. `#quest-canvas` is already the full-screen live
  scene: that is the title art. `public-quest/` holds only `quest-icon.svg`; `questPage()` in `vite.config.ts` lists
  that folder flat into the worker's `FILES`. C4 will have changed `quest.html` just before: read it again first.
- **Steps.** (1) Add the three files to `public-quest/`; the manifest has `start_url` and `scope` `./`, `display`
  `fullscreen`, colours `#050b16`, both icons. (2) Link the manifest and the 192 icon in the head; drop the "Q10"
  comment. (3) Order inside `#quest-bar`: title, `#quest-buttons`, `#quest-status`, a new
  `<button id="quest-options" aria-expanded aria-controls="quest-settings">`, then `#quest-settings`, which starts
  `hidden`. (4) Add the title and `quest-options` to `QUEST_PAGE_TEXT` in `pageText.ts`. (5) In `main.ts` the button
  toggles `hidden` and `aria-expanded`; close it when a session starts. It stays usable in a session: the browser
  rounds change city in VR through `#quest-city`. (6) In
  `allowedFiles.mjs` add `/^quest-icon-(192|512)\.png$/` and `/^quest\.webmanifest$/` to `ALLOWED_QUEST_FILES`, and
  `webmanifest` to `TEXT_FILE`. (7) In `smoke.mjs` add one `openOptions(page)`, which clicks `#quest-options` only when
  `#quest-settings` is hidden; call it first in `pickCity`, `checkPickerTakesPointer` and `g4Round` (its
  `#quest-sound-mute` click). (8) New `tests/questPage.test.ts`: order Enter VR, Options, settings; the three files
  exist; the manifest's icons exist. A 360 px check in the `iwer` round of `smoke.mjs`:
  `scrollWidth <= innerWidth`.
- **Keep.** Every id; `#quest-enter-vr` visible; `<title>MouthLife VR</title>`; "Ready to play offline." in
  `#quest-offline` (`pagesCheck.mjs` waits 20 s for it); `id="quest-erase"` (`tests/questEraseSave.test.ts`); no
  file named like one in `public/` (`tests/questIsolation.test.ts`).
- **Done when** `dist-quest/sw.js` lists the three new files and the task's browser checks pass with Options closed at
  the start.
- **Status words.** `idleStatus` keeps 'Enter VR or Passthrough' and a line starting 'Preview only':
  `tests/questXrSupport.test.ts` reads both. A changed line goes through `i18n-extract`, which drops its old key.

### C6. Captions — medium
**Files.** new `panel/captions.ts`, `cabAudio.ts`.
**Change.** A strip of its own above the dash (the dash's canvas is full; do not change its shape) for sounds that
carry meaning: zone sealed, helper awake, Surge ready, acid rising, gum sore, germ close (with left or right). One
line at a time, at least 2 s, most important first, the same line never twice within 6 s. On by default.
**Tests.** Priority, timing, repeats, language change, silence while paused.

**Code notes** (read from the code, not built or run).
- **Today.** `DashPanel.ts` makes its canvas and mesh with the private `canvasTexture` and `panelMesh`
  (`MeshBasicMaterial`, no depth test, `renderOrder` 900); `placeFacingEye` is exported. `DASH` is 0.5 m wide, 1024 px,
  0.75 m away, 20° below. `CabAudioController.attach` in `cabAudio.ts` already raises each sound, inside its `live`
  guard: `playDistrictSealed`, `playSiteRestored` (helper awake), `playSurgeReady`, `playAcidWarn` (acid rising),
  `playGumTender`, `playGermApproach(pan)` with `pan` −1 left to +1 right. `comfortPrefs.captions` exists, default true,
  and nothing reads it. The prewarm's `textures:` list in `main.ts` `startPrewarm` names each canvas texture.
- **Steps.** (1) `tuning.ts`: `captionBelowDeg` 10.5 and `captionTextPx` 52 (*start values*). (2) New
  `panel/captions.ts`: `CaptionKind` (`zoneSealed`, `helperAwake`, `surgeReady`, `acidRising`, `gumSore`,
  `germClose`); `captionLine(kind, pan?)`, left under −0.35 and right over 0.35; a pure
  `CaptionQueue` with `raise(kind, pan, nowSec)`, `current(nowSec)`, `clear()`; `CaptionStrip` with `mesh`,
  `canvasTextures`, `show(line, textSize, highContrast)`, `invalidate()`, `dispose()`. (3) Importance, highest first:
  gum sore, acid rising, germ close, zone sealed, Surge ready, helper awake. A lower one waits and is dropped after
  3 s. (4) The strip copies the dash's canvas and material options: 0.5 m by 0.0625 m, 1024 by 128 px, 0.75 m away;
  text through `vrT` and `fitText`, never under 46 px. (5) `CabAudioController` gets two optional properties,
  `onCue(kind, pan?)` beside the six `play…` calls and `onSilence()` in `setLive(false)` and `detach()`. Its
  constructor and `CabAudioCounters` do not change (`tests/questCabAudio.test.ts`). (6) `main.ts`: add the strip to
  `cabFrame`, hide it when not in the cab, when a card is open, or when `comfortPrefs.captions` is off; add its texture
  to the prewarm list; `invalidate()` on language change. (7) New `tests/questCaptions.test.ts` for the card's five
  test points.
- **Keep.** The dash's canvas (1024 by 352) and its notices; every sound call and its order.
- **Done when** the strip adds at most 2 calls, `prewarm` shows no new program, and a cab picture shows it above the
  dash.

### C7. Fix what a read of the code found — medium
**Why.** Four reviewers read all of `src/quest/` at `9097b2a`, and the planner checked each point below in the code.
Nobody has reproduced any of them: each fix starts with a test that fails first. If a test cannot be made to fail,
the point is wrong: log it and leave the code alone.
**Files.** `finale/RideWorld.ts`, `finale/finaleSession.ts`, `finale/rideKit.ts`, `main.ts`,
`panel/overlayController.ts`, `panel/OverlayCard.ts`, `i18n/vrText.ts`, `stage/closeUp.ts`, `stage/cabSkyline.ts`,
`stage/ambientMotes.ts`, `guide.ts`, `scripts/quest/webParity.mjs`.
**Change.**
1. **Water under the space flight.** `RideWorld`'s constructor hides `mirror`, `quay` and `water` when `look.space`,
   but `step` starts by making every child of `root` visible, and in space `shore` holds only the city. `step` hides
   the three again when `look.space`. Test first: after `step(1, 1)` on `orbit_aurora`, all three are hidden.
2. **The ending's sky drifts to Toronto.** `next` is `LOOKS[CITY_ORDER[(CITY_ORDER.indexOf(city) + 1) % …]]`; for
   the grand ending `indexOf` is −1, so `next` is Toronto. When the city is not in `CITY_ORDER`, `next` is its own
   look. Test first: a small pure `nextLookKey(city)`, exported for the test, gives the grand ride its own key.
3. **A failed flight build keeps its picture.** In `FinaleSession.begin`, `build` closes `kit.picture` on a stale
   start but not when `new RideWorld(name, kit)` throws; `loadRideKit` leaves a decoded bitmap open when
   `decodeRideKit` or the other half of its `Promise.all` fails. Close it on each of those paths. `RideWorld.dispose()`
   closes its own bitmap, and `closePic` in `disposeWorldOnly`, which reaches into a private field, goes. G1 later
   moves this behind `acquireRideKit`. Test first: a kit whose model is missing, with a `close` that counts.
4. **A frame that keeps failing.** The `setAnimationLoop` callback calls `report(err)` on every failing frame, 72
   times a second. Report the first of a run of failures and stay quiet until a frame succeeds. Pull the counting
   into a small pure helper so it can be tested.
5. **Progress is written only on `pagehide`.** Also call `saves.flushIfChanged` when the page's `visibilitychange`
   goes hidden and in the session's `visibilitychange` handler when it leaves `visible`.
6. **A press on a button that is no longer there.** `btns[this.selected] ?? btns[0]` is used three times in
   `OverlayController.step` and twice in `handleEnter`, so when a list gets shorter while open, a press runs button 0 (Next city, or Resume). Clamp
   `selected` to the list in all five places, and a press outside the list does nothing.
7. **Old text on the score card.** `showVictory`'s keys leave out fields it draws (`subtitle`, `heroBadge`,
   `pillars`, `lesson`, `cleanText`, `timeText`, `ionsText`, `upgradesText`, `newBest`, `sparkleSummary` and the
   rest). Build the key from every drawn field, in one helper beside the drawing code.
8. **A language that fails to load.** In `vrText.ts`, when the pack loader throws, `installCatalog` still sets the
   new language with empty tables. `setLanguage` loads the VR pack first and switches the shared language only when
   that worked; on failure both stay as they were. A slot whose value is undefined becomes an empty string, never
   the word "undefined"; a `{n}` outside the line's slots stays as it is today.
9. **Smaller ones.** `CabSkyline`'s constructor disposes its geometries if it throws. `hookBasicNearFade` in
   `closeUp.ts` throws when any of its replacements changes nothing. `QuestStage.update` calls `motes.update` before
   `bubblesAt`, so the first pops of a frame are not lost; `bubblesAt` itself does not change. `DirtyPatchCache.mount` builds its
   bin id with 1024 in place of 64. `mountChoice` and `onSessionEnd` clear `finaleNeedsRecenter`. `drawFrame` reads
   the eye before `syncBeacons`.
10. **The parity check.** `compareFrames` in `webParity.mjs` fails when the two frames differ in length (today a
    shorter one compares as equal). `norm()` fails when two built files end up under one name. Correct the stale
    "Empty until such a task lands" comment.
**Not here.** Settings rows that do nothing yet are C4, D1, D6 and E3. Anything that only saves time is C8.
**Tests.** One per point from 1 to 8, written to fail before the fix. Points 9 and 10 share tests where one fits.

### C8. Nothing made new every frame — medium
**Why.** Rule 4 says no memory is allocated every frame, and a comment in `main.ts` claims it. A read of the code
found about thirty small objects, closures and strings made on each frame or simulation step, and card repaints
that measure text thousands of times. On a Quest that is collected garbage and dropped frames. Nobody has measured it.
**Files.** `main.ts`, `loop.ts`, `rig.ts`, `cabAudio.ts`, `input/QuestInput.ts`, `input/keyboard.ts`,
`cockpit/reticle.ts`, `cockpit/tightSpace.ts`, `cockpit/cabMotion.ts`, `cockpit/cabLamps.ts`,
`finale/RideWorld.ts`, `finale/FinalePlaques.ts`, `panel/uiKit.ts`, `panel/OverlayCard.ts`,
`panel/overlayController.ts`, `i18n/vrText.ts`, `stage/QuestStage.ts`, `stage/closeUp.ts`,
`stage/streetProps.ts`, `stage/mounds.ts`.
**Change.** Behaviour and pictures stay exactly as they are. The pattern is always the same: a scratch object made
once and written into, a result cached until its inputs change, an upload only when the data changed.
1. **Measure first.** Add a `TEST_HOOKS` hook `allocProbe`, in `TEST_ONLY_NAMES`: a new `allocCount.ts` with `countAlloc(name)`, called under
   `TEST_HOOKS` only, at the place each of these makes a new object today: `readViewer`, `cabRigPose`,
   `headingVector`, `KeyboardControls.levels`, `QuestInput.command`, `FixedStepLoop.frame`, `reticleFor`,
   `streetHit`. The hook reports the total over 300 frames in the cab. Log it before any change.
2. **Input.** `QuestInput.sampleFrame` writes into objects it keeps; `command(out?)` fills `out` when given one
   and returns a new object otherwise, as tests that keep several commands expect; `main.ts` passes one; `padLevels` uses fixed arrays
   in place of built strings; `KeyboardControls.levels(out)` fills one object and makes no closure.
3. **The frame loop in `main.ts`.** `readViewer`, the callback given to `clock.frame`, the `before` and `after`
   objects of each step, `cabRigPose`, `headingVector`, `cab.lastSeat`, the reticle target and the options given to
   `reticleFor` and `flossStepCommand` all become scratch objects or functions made once. `FixedStepLoop.frame`
   returns one reused object. `CabAudioController.afterStep` reuses one `ScrubState`. `reducedMotionQuery.matches`
   is read once in its `change` listener. `firstRunPauseHint.isActive` is not called once the hint is dismissed.
4. **Cockpit.** `streetHit` and `wallEntry` in `reticle.ts` march with plain numbers and use each wall's top worked
   out once. `TightSpaceDetector.findEntry` makes no object per passage. `CabMotion.frame` reuses its
   objects, and `CabLamps.toCab` works out its inverse matrix once a frame, not twice.
5. **Stage.** `CabCloseUp` works out `pickColonyBeaconTint` and each colony ring's pose once at mount, and uploads
   ring data only when it changes. `QuestStage.update` and `syncDistrictSeals` reuse their arrays, and write the
   ripple, splat and rinse zeros once at mount. `StreetProps.updateCrumbs` skips its writes and uploads when the
   picked set is the same as last frame. `PlaqueMounds.update` keeps writing every frame (mounds sink with
   distance) but uploads only the part of each buffer in use.
6. **Flight.** `RideWorld.step` uses `for` loops in place of `forEach`, and skips the ring and sign matrices only
   while paused or under Reduce Motion, when nothing moves.
   `FinalePlaques` compares numbers before it builds a key string.
7. **Cards.** `getUiPalette` is cached by accent, second colour and contrast. `fitText` is cached by its inputs and
   searches the size by halving, not one pixel at a time. `vrT` caches lines without slots until the catalogue
   changes. When a card repaints and what its keys hold do not change:
   `tests/questCardText.test.ts` checks both.
8. **The claim.** After the work, the "zero per-frame allocations" comment in `main.ts` is true or is removed.
**Smaller version.** If time is short, do 1, 2, 3 and 7: those run on every frame for every player.
**Keep.** Every existing test passes without a changed expected value. No draw call or shader program is added.
**Tests.** The probe's count after is lower than before, and both numbers are in the log. `fitText` and
`getUiPalette` return the same values as before for a table of inputs. Dead code the reviewers listed
(`rigPose`, `poseRight`, `getVrTextRevision`, `lastSeenFrame`) is removed only where rule 9's
note is written first.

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

**Code notes** (read from the code, not built or run).
- **Today.** `InputRouter` (`input/router.ts`) fixes the left controller as `drive` and the right as `tool`, and
  `main.ts` reads those two roles everywhere, so all remapping happens inside the router's virtual pads;
  `QuestInput.ts` and `PAD_PRESSES` stay as they are. `SETTINGS_HOLD_SEC` (0.65) and `SETTINGS_HOLD_MAX_TILT` (0.2)
  are in `QuestInput.ts`: import them, never copy them. `comfortPrefs.hand` and `.oneHanded` exist; their rows in
  `SETTINGS_GROUP_DEFINITIONS` say `wired: false`. In `cabControls.ts` the glove is part of each mesh.
- **Steps.** (1) `InputRouter.setPrefs({ hand, oneHanded })`, default right and off, and `beginFrame(dt,
  inCityPlay)`; `sample` keeps its four inputs. (2) In `sample` the tool is the hand `prefs.hand` names; `toolRay`,
  `grips`, haptics and the first `leadHand` follow the role. (3) A pure `mapOneHanded(raw, state, dt, inCityPlay,
  drive, tool)` fills both pads from one controller as the card's table says: Surge is a one-frame
  `tool.secondary` at release under 0.65 s; a hold of 0.65 s sets a new `RoutedInput.pauseRequest` once, which
  `main.ts` adds to `acts.menu`; the stick click latches `drive.squeeze`; never set `drive.thumbstick`. With both
  controllers present, one-handed uses the `prefs.hand` one. (4) `router.releaseLatches()` beside every
  `input.holdUntilNeutral()` and `input.releaseAll()` in `main.ts`. (5) `CabControls.setHanded(left)` swaps the two
  meshes and the glove side; `CONTROLS` does not change. (6) New pure `input/controlLabels.ts`:
  `controlNames({ hand, oneHanded, soloHand })` gives each action its letter; every line that names a button
  (`unwedge.ts`, `FinalePlaques.ts`, the four cards' footers, `FIRST_RUN_PAUSE_LINE`) becomes a `vrT` line with a
  slot. (7) `buildPauseButtons` gets an optional `oneHandedOffer`. (8) Set both rows `wired: true`;
  `applyComfortPrefs` in `main.ts` calls `setPrefs` and `setHanded`.
- **Tests that change.** `tests/questComfortPrefs.test.ts` "hides unwired rows": `hand` and `oneHanded` move from
  `unwiredIds` to `shownIds`; say why in the commit. `tests/questInputRouter.test.ts` must pass untouched with the
  default prefs.
- **Look at.** Left-handed puts the lever 0.175 m from the pause button (`tests/questPause.test.ts` measures it for
  the right-handed places only): check it in a picture and log it.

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

**Code notes** (read from the code, not built or run).
- **Today.** `sessionInit()` in `xrSupport.ts` returns `['local-floor', 'layers']`. The router's `considerSource`
  only sets `seenHand` for a hand, and `sample` returns early without a controller. `RouterFrameLike` has only
  `getPose`. `TUNING` already has `pinchCloseCm` 1.5, `pinchOpenCm` 3.0 and `palmToHeadDeg` 45.
  `NO_CONTROLLER_LINE` is 'Pick up your controllers' (`sessionLife.ts`). `smoke.mjs` has no hand input at all, and
  nobody has checked what the IWER emulator offers for hands.
- **Steps.** (1) Add `'hand-tracking'` to `sessionInit()`. (2) `hasUsableInput(sources)` in `xrSupport.ts`: a
  usable controller or any source with `.hand`; `syncControllerPresence` in `main.ts` uses it.
  `hasUsableController` stays. (3) New `input/hands.ts`: `HAND_JOINTS = 25`; class `HandTracker` with
  `update(hand, source, frame, space, headRef, dt): HandState`; `HandState` has `tracked`, `pinching`,
  `grabbing`, `palmYield`, `gloveAlpha`, and poses for `indexTip`, `thumbTip`, `palm`, `wrist`. (4) One
  `frame.fillPoses` per hand into one `Float32Array(25 * 16)` made once; add an optional `fillPoses` to
  `RouterFrameLike`. (5) Measure in the reference space's metres, before the rig's scale. Pinch: joints 4 and 9.
  Grab: tips 14, 19 and 24 near the middle of joints 0 and 10. (6) One-Euro filter on those joints only. (7) In
  `sample`, hands are read with or without controllers; each tracked hand gives a `UiRay` whose `selecting` is
  `pinching && !palmYield`; `RoutedInput` gains `hands` and `handSelect`. The pads stay empty for hands until D5.
  (8) `main.ts` adds `handSelect` to the card's trigger and the finale's `aHeld`. (9) The glove's fade is only
  the number `gloveAlpha` here: D4 builds the glove.
- **Values** (*start values*, `tuning.ts`): `handLostLetGoSec` 0.15, `grabCloseCm` 6, `grabOpenCm` 8,
  `oneEuroMinCutoffHz` 1.5, `oneEuroBeta` 4.0.
- **Tests that change.** `tests/questXrSupport.test.ts` 'asks for a floor-level space…' expects the new list;
  `tests/questSessionLife.test.ts` expects the new words. `tests/questInputRouter.test.ts` "never populates
  drive/tool from hands" still passes.
- **If the emulator has no hands,** the "pinch presses a card" check runs in Vitest with made-up joints; log it.

### D3. Press things with a finger — medium **[H]**
**Files.** new `input/poke.ts`, `cockpit/cabParts.ts`, `panel/cards/*`.
**Change.** A fingertip or controller tip presses when it crosses a button's face from the front, and the press ends
when it comes back. Cards and dash buttons (Pause, Dye, Surge, Map) share it. A button lights as the finger nears,
sinks as it is pressed, and gives a click and a tick. Cards open within reach: closer than 0.7 m when hands are in
use. Surge's button lights only when the meter is full.
**Edge cases.** From behind, sliding between buttons, resting a finger on one, two hands at once.
**Tests.** Pure geometry tests for each; one press gives one action.

**Code notes** (read from the code, not built or run).
- **Today.** The pause button is the only dash button: `PAUSE_BUTTON`, `pauseButtonFaceCentre()`,
  `pauseButtonNormal()` and `pressDepthM` 0.008 in `cockpit/cabPauseButton.ts`, its pieces merged into the cab at
  `pauseButtonPieces` in `CabShell.ts`, its pictogram in `cabLamps.ts`. Dye, Surge and Map buttons do not exist.
  `OverlayCard.hitTest(ray)` gives `{ u, v, buttonIndex }`; `OVERLAY_CARD.cabDistance` is 1.56.
- **Steps.** (1) New pure `input/poke.ts`: `createPokeState()` and `pokeStep(state, tipLocal, { halfW, halfH },
  dt)` giving `{ phase, depthM, pressed, justPressed, justReleased }`, the tip in the button face's own space, +z
  towards the player. A press starts only on a crossing from the front and belongs to the button it started on.
  (2) New `cockpit/cabDashButtons.ts`, copied from `cabPauseButton.ts`: a `DASH_BUTTONS` table for pause, dye,
  surge and map, pieces merged into the cab's mesh and pictograms into `CabLamps`, so no draw call is added.
  Their places are *start values* and must pass a clearance test like the pause button's in
  `tests/questPause.test.ts`: under 0.70 m reach, outside the brush column, clear of stick, lever and gauges.
  (3) Cards: `OverlayCard.hitTestLocal(x, y)`; `main.ts` makes a ray along the card's normal from the fingertip and
  sets the card's trigger level from `justPressed`, so `OverlayController` does not change. (4) Fingertip:
  `HandState.indexTip` (D2); controller: grip pose plus `pokeControllerTipM` forward. (5)
  `OVERLAY_CARD.reachDistance`: with hands in use the card sits there, scaled so it looks the same size.
- **Values** (*start values*): `pokeNearM` 0.05, `pokeReleaseM` 0.012, `pokeRearmM` 0.03, `pokeControllerTipM` 0.08,
  `cardReachM` 0.65.
- **Sink and sound.** The caps are part of the cab's one mesh and do not move. Near and pressed are shown by the
  button's lamp, through a new `CabLamps.setButtonState(id, near, pressed)` beside `setPauseState`. The tick is
  `haptics.pulseUiTap()`. No click yet: E4 brings the sound. Both are less than the task's text asks; log it.
- **Smaller version.** If no place for three more buttons passes the clearance test, only Pause is pressed on the
  dash and D5's wrist panel carries Dye, Surge and Map. Log it.
- **Keep.** Ray-and-trigger presses; `PAUSE_BUTTON` and its tests; the card's one-second arming.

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

**Code notes** (read from the code, not built or run).
- **Today.** `CabControls` (`cockpit/cabControls.ts`) has two meshes, `stick` and `lever`; `stickGeometry()` and
  `leverGeometry()` build the glove in through `gloveGeometry(at, inner)`. `TUNING` already has `stickGrabCm` 10,
  `stickFullTiltCm` 6 and `stickDeadZoneCm` 1. `routed.grips` holds each controller's grip pose and nothing uses it.
- **Steps.** (1) Take the glove out of both geometries; add two meshes, `cab-glove-drive` and `cab-glove-tool`,
  to `CabControls.group`, and dispose of them. (2) A glove follows its hand's pose: `HandState` (D2), or the
  controller's grip pose. With no pose it is hidden. (3) New pure `input/grabStick.ts`: `stepGrab(state, handPos,
  gripClosed, stickPivot, dt)` giving `{ held, tiltX, tiltY }`, all in the cab's frame. (4) In the router a held
  stick writes `drive.axes[2..3]` in place of the thumbstick, never added to it. A held lever drives the scrub
  trigger. (5) Let go and centre on lost tracking, a card opening, or a recentre. (6) Haptic notch on grab, at
  full tilt and on release: `gripNotchStrength`, `gripNotchMs` (*start values*).
- **Tests that change.** `tests/questCabControls.test.ts`: the children become four and the disposals follow; its
  "more than 36° off the nose" rule now covers the resting controls without gloves.
- **Keep.** The thumbstick path, `holdUntilNeutral`, `CONTROLS`, and the shape of the `controlState` hook, which
  `cabControlChecks` in `smoke.mjs` reads.
- **Done when** `controls` and `budget` pass with 2 more calls and the unit tests show 1 cm gives nothing and 6 cm
  gives full tilt.

### D5. Wrist panel, and a whole city by hand — medium **[H]**
**Files.** new `panel/WristPanel.ts`, `input/router.ts`, `main.ts`.
**Change.** On the steering hand, shown when the inside of the wrist faces the eyes for 0.3 s: Surge meter, zone
progress, and Dye, Surge, Map and Pause buttons. D2's palm rule stops that hand's pinches meanwhile; the other hand
presses by touch. Hidden while a card is open. One small texture, redrawn only on change. Then finish the hand
mapping: the held stick drives, pinch on the tool hand scrubs, a quick pinch near an offered gap flosses (under
0.25 s), dash and wrist do the rest, and the held stick twisted sideways turns the cab.
**Tests.** The facing rule, with a gap between on and off so it cannot flicker. Browser, new `--only hands`: the
emulator's hands play Toronto until the first zone seals.

**Code notes** (read from the code, not built or run).
- **Today.** No wrist panel. `DashPanel.ts` and `uiKit.ts` show how a small canvas panel is drawn and keyed.
  `QuestInput` snap-turns from `tool.axes[2]`. `cab.assists.guidance` is non-null when a gap is offered.
- **Steps.** (1) New `panel/WristPanel.ts`: one canvas texture, redrawn only when its key changes (the key holds
  `vrTextKey()`). (2) A pure `wristFacing(state, angleDeg, dt)`: on after `wristShowSec` inside `palmToHeadDeg`,
  off past `wristOffDeg`. (3) Its four buttons are pressed through D3's `pokeStep`. (4) In the router, hands now
  fill the pads: D4's held stick drives; the tool hand's pinch holds scrub; a pinch under `quickPinchSec` with a
  gap offered is floss; "twisted sideways" is a roll of the held hand past `stickTwistDeg`, written to
  `tool.axes[2]`. (5) `smoke.mjs`: `handsRound` in `runDev` and in `runDistTest`; hooks `wristState` and
  `handState` in `TEST_ONLY_NAMES`.
- **Values** (*start values*): `wristShowSec` 0.3, `wristOffDeg` 60, `quickPinchSec` 0.25, `stickTwistDeg` 30.
- **Tests that change.** `tests/questInputRouter.test.ts` "never populates drive/tool from hands": hands now do;
  the transient-pointer part stays.
- **If the emulator cannot move hands,** `handsRound` drives made-up joints through a `TEST_HOOKS` hook into the
  router and still plays to the first seal. Log which way it ran.

### D6. Seat, height and standing — small **[H]**
**Files.** `main.ts`, `rig.ts`, settings.
**Change.** "Reset my seat" and the height slider in Comfort. Standing players get the same cockpit at their own eye
height: the calibration already takes the eye from the first pose, so check 1.1 m, 1.6 m and 1.9 m and fix what
breaks. The headset's own recentre (`reset` on the reference space) keeps the chosen height.
**Tests.** Rig maths at each height; the leaning fade still right; a `reset` keeps the offset.

**Code notes** (read from the code, not built or run).
- **Today.** `comfortPrefs.seatHeightM` exists (0, within ±0.25 m), with `cycleSeatHeightM` and
  `TUNING.seatHeightStepM` 0.05; its row says `wired: false`. There is no "Reset my seat" row. `cabRigPose` in
  `rig.ts` already puts the eye on the seat whatever the head's height. `main.ts` takes `cab.calib` from the first
  cab frame and sets `cab.needsCalib` in `onReferenceSpaceReset`; the leaning fade measures from `cab.calib`.
- **Steps.** (1) `rig.ts`: a pure `seatCalibration(raw, seatHeightM)` that lowers `y` by the offset. (2) `main.ts`
  keeps `cab.calibRaw` and derives `cab.calib` from it at the calibration site and when the setting changes.
  (3) Leaning is measured from `calibRaw`, or the offset would eat the margin. (4) `SettingsRowCommand` gains
  `'resetSeat'` and `OverlayControllerDeps` an optional `resetSeat()`, which does what `onReferenceSpaceReset`
  does. (5) Set the `seatHeight` row `wired: true`; on the page it is a range input, −25 to 25 cm in steps of 5.
- **Tests.** `tests/questRig.test.ts`: eye heights 1.1, 1.6 and 1.9 m, with and without an offset; a `reset` keeps
  the offset. `tests/questComfortPrefs.test.ts`: `seatHeight` leaves `unwiredIds`.
- **Keep.** `cabRigPose`, `PREVIEW_CALIB`, `LEAN_FADE_START_M` and `LEAN_FADE_FULL_M`. With offset 0 the picture is
  today's.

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

**Code notes** (read from the code, not built or run).
- **Today.** `SoundEngineOptions` has `disableRecordings` and no `recordings`. The three places are `buildGraph()`
  (the `MusicTrackDeck`), `loadFinaleBuffer(file)` and `preloadOpeningMusic()`. `createQuestSoundEngine` in
  `cabAudio.ts` passes `disableRecordings: true`. `vite.config.ts` reads `MOUTHLIFE_VR_PAGE` only for
  `VITE_VR_PAGE`; `listMusicFiles()` lists the songs. `FinaleDirector` (`finale/finaleDirector.ts`) builds
  `cityScore` and `endingScore` once, with no notion of a song. The flat game's pattern to copy is `playFinale`
  and `launchPlayableStage` in `src/main.ts` and `finaleScore()` in `src/ui/CityFinaleOverlay.ts`.
- **Steps.** (1) `SoundEngine.ts`: `recordings?: { baseUrl; files; isOnline?: () => boolean }`; one private
  `musicBase` used in the three places; offline, no song is asked for and no failure is remembered. (2)
  `vite.config.ts`: `import.meta.env.QUEST_STREAM_MUSIC`, empty unless `MOUTHLIFE_VR_PAGE` is `1`. Declare its
  type in a new `src/quest/questEnv.d.ts`, not in the shared `src/virtual-modules.d.ts`. (3) New
  `src/quest/streamMusic.ts`: `readStreamMusic(raw)` and `musicSource(recordings, online)`. (4) `cabAudio.ts`
  passes them on. (5) `FinaleDirector.useSongs({ city, ending })` keeps only effects, ring chimes and what
  `endingNotePlaysOverSong` allows. (6) New `finale/finaleSong.ts`: class `FinaleSong`, `decide(index)` once and
  `sync({ part, partT, waiting, paused, away })` each frame. (7) `finaleSession.ts` prepares the track in
  `begin()` (1500 ms, the flat game's wait) and stops it in `enterSanctuaryStage()` and `exit()`. (8)
  `mountChoice` in `main.ts` preloads the city's track, and −1 when one city is left. (9) A read-only row
  `musicSource` in the Sound group. (10) `pagesCheck.mjs`: a 200 from `/music/` online, none asked for offline,
  none in the worker's store. (11) Two `SHARED_EDITS` rows: `SoundEngine.ts` with `assets/index-*.js`, and
  `vite.config.ts` with nothing built.
- **Tests that change.** Both `soundEngine` mocks in `tests/questFinaleVictory.test.ts` gain `hasFinaleTrack`,
  `prepareFinaleTrack`, `playFinaleTrack`, `stopFinaleTrack`. `tests/questIsolation.test.ts` gains the two
  `QUEST_STREAM_MUSIC` cases. The flat sound tests do not change.
- **When the song is shorter than the flight** (30 s against `RIDE_END_SEC`): nothing loops and no second song
  starts; the ring chimes and effects carry the rest. Log both lengths.
- **Also changes.** `tests/questComfortPrefs.test.ts`: its exact lists of shown rows gain `musicSource`.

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

**Code notes** (read from the code, not built or run).
- **Today.** `run(fn)` in `SoundEngine.ts` is private and calls `fn(this.sfxOut, t)`; `ctx` and `sfxBus` are
  private. `playGermApproach(pan)` makes its own stereo panner, and `tests/questSoundEngineDefaults.test.ts` pins
  that. There is no "helper waking" sound: use `site:restored`. `district:sealed` carries no place: use the middle
  of `cartridge.districts[i].bounds`. `cartridgeToCab(pose, p)` is in `rig.ts`.
- **Steps.** (1) `SoundEngine.ts`: `getAudioContext()`, `getSfxBus()`, and `playAt(dest, play)`, which sets a
  target, calls `play()` at once, and clears it in a `finally`. (2) `run()` reads the target once on entry and
  keeps it; a placed effect plays into a copy of the voice output with that `dest`, no pan of its own, and two
  new trim gains for reverb and delay. Make every new node after `masterGain`: tests take `gains[0]` as the
  master. Do not edit `SynthVoices.ts`. (3) New `src/quest/placedSound.ts`: class `PlacedSoundPool` with
  `setListener(pos, forward, up)`, `place(pos, loudness01, play)`, `releaseAll()`, `stats()`; 8 panners made once,
  the nearest 4 HRTF. (4) `cabAudio.ts`: `setPlacement(pool | null)`; every new `CabSound` member is optional,
  because the test's recording mock lists them. `GermApproachCue` in `germApproach.ts` gains `pos`. (5) `main.ts`
  sets the listener from the head each frame and calls `releaseAll()` on pause.
- **Values** (*start values*): panner `refDistance` 1, `maxDistance` 60, `rolloffFactor` 1; placed reverb 0.35,
  delay 0.2.
- **Keep.** Without `playAt`, `run` is today's. The brush and the music are never placed.
- **Order of nodes.** Every new gain node is made at the end of `buildGraph` or later:
  `tests/questSoundEngineDefaults.test.ts` takes `gains[0]` as the master and `gains[1]` as the music bus.

### E3. Mono and mix — small
**Shared files.** `SoundEngine.ts`: `setMono(on)`, off by default.
**Change.** One switch that folds everything to both ears equally, and a pass over levels so captioned events are heard
over the songs. **Tests.** Both channels equal with mono on; the flat mix unchanged.

**Code notes** (read from the code, not built or run).
- **Today.** No `setMono`. `comfortPrefs.mono` exists and its row ('Mono Audio', already in the catalogue) says
  `wired: false`. The output chain in `buildGraph` ends `comp → ctx.destination`. `setVoiceDucked(b)` exists.
- **Steps.** (1) `SoundEngine.ts`: `setMono(on)` and `getDebugInfo().mono`; one gain node between `comp` and the
  destination, with `channelCount` 1 and `channelCountMode` `'explicit'` when on; a call before the graph exists
  is remembered. (2) Set the row `wired: true`; `applyComfortPrefs` in `main.ts` calls `setMono`. (3) Mix: when a
  captioned event sounds (C6's `onCue`), `CabAudioController` ducks the music with `setVoiceDucked` for
  `captionDuckSec` 1.2 (*start value*). `TRACK_SCALE`, `MUSIC_SCALE` and `SFX_SCALE` do not change.
- **Tests that change.** `tests/questComfortPrefs.test.ts`: `mono` leaves `unwiredIds`. New: the fake context shows
  the channel settings flip.
- **Order of nodes.** `tests/questSoundEngineDefaults.test.ts` takes `gains[0]` as the master and `gains[1]` as the
  music bus. Make the mono node as the last thing in `buildGraph`, then move `comp`'s connection through it.

### E4. Cockpit sound — small **[H]**
**Shared files.** `SoundEngine.ts`: an optional `bite?: number` for `updateScrub`, so there is one brushing sound and
not two.
**Change.** An engine hum that follows speed, brushing pitch that follows how much is coming off, a soft tick on
buttons. Made in code on E2's context and bus, quiet, off with effects volume.
**Tests.** Nothing plays while paused; no node leaks over ten minutes of emulated play.

**Code notes** (read from the code, not built or run).
- **Today.** `ScrubState` has no `bite`; `ScrubFeel.bite` (0 to 1) is in `scrubFeel.ts`. `cab.lastSpeedMps` is in
  `main.ts`. The only button cue is `haptics.pulseUiTap()`.
- **Steps.** (1) `SoundEngine.ts`: `ScrubState.bite?`, which raises the brush filter by up to 300 Hz; no second
  brush sound. (2) `CabAudioStepInput.bite?`, passed on from `main.ts`. (3) New `src/quest/cockpitSound.ts`: class
  `CockpitSound` on E2's `getAudioContext()` and `getSfxBus()`, with `setSpeed(mps)`, `tick()`, `setLive(on)`,
  `dispose()`. It makes its nodes once (a hum voice and a tick voice) and none per tick. (4) `setLive` follows
  `cabAudio.setLive`; `tick()` sits beside `haptics.pulseUiTap()`.
- **Values** (*start values*): hum 55 Hz, up 40 Hz at full speed, gain 0.012 to 0.03; tick 1800 Hz, 25 ms, gain
  0.05; `brushBiteDepth` 1.0.
- **Tests.** The node count is the same after 1,000 ticks; nothing plays while paused or with effects at 0.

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

**Code notes** (read from the code, not built or run).
- **Today.** `SessionInputCommand` in `WorldSession.ts` has seven fields. The line to change is `const isMoving =
  this.probeSpeed >= PROBE_SWEEP_SPEED_THRESHOLD` (1.5). `CabAssists.replace()` in `cabAssists.ts` copies only the
  fields it knows into its `out` object, so a new field is lost on glide, ready-floss and unwedge steps unless it is
  added there.
- **Steps.** (1) Add the field and the `Math.max` as the card says. (2) `cabAssists.ts`: `brushSpeed: 0` in `out`, and
  `replace` copies `cmd.brushSpeed ?? 0`. (3) `cabAudio.ts`: `CabAudioStepInput.brushSpeed?`; `afterStep` gives
  `updateScrub` the larger speed. (4) `main.ts`: `brushSpeed` in `audioStepScratch`, set beside `dt`. (5) One
  `SHARED_EDITS` row in `webParity.mjs` for `WorldSession.ts` with `assets/index-*.js` (E1 shows the shape); add
  `sw.js` to its list only if the parity check names it.
- **Tests.** New `tests/worldSessionBrushSpeed.test.ts`: `runCompletionBot` over all six stages gives the same steps,
  care bonus, warnings and gum total with `brushSpeed: 0` as without the field; parked with 2.0, the moving rate
  (`BRUSH_MOVING_RATE` over `BRUSH_STATIONARY_RATE`) and no `gum:tender` in `world_2`. One case in
  `tests/questCabAssists.test.ts`: the field survives `replace`.
- **Keep.** `tests/completionBot.test.ts` and `tests/fixtures/controlBindings.json` pass with no edit. `native-apple/`
  is not touched: its Swift twin has no such field, and no test compares the two.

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

**Code notes** (read from the code, not built or run).
- **Today.** No `input/gestures.ts`. `InputRouter` gives `grips.tool` and `grips.drive` (`GripPose`, with `refMatrix`
  in the reference space's metres). `CabShell.setBoom(collar)` exists and is called from `seatCab` in `main.ts`;
  `tests/questCabShell.test.ts` fails if it calls `Vector3.clone`. `QuestInput.command(dt)` builds the command. Every
  number on the card is already in `TUNING`. This card and F3 to F5 also edit `main.ts`: the wiring is there.
- **Steps.** (1) New `input/gestures.ts`: `HAND_MEMORY_SEC = 1` (rule 6); `interface GestureHand { present, closed, x,
  y, z, tiltDeg }` in the cab's frame, metres; `writeGestureHand(out, refMatrix, closed, calib)`, take the
  calibration's position away, then turn by minus `calib.yaw` about y (`rig.ts` has only the other direction); class `HandTrail`, a ring of 128 over arrays made once, the only place positions are kept,
  dropping anything older than `HAND_MEMORY_SEC` on every push; class `StrokeBrush` with `step(dt, nowSec, tool, held,
  blocked)`, `brushSpeed`, `takeStroke()`, `sway`, `reset()`; class `HandGestures` holding `brush` and a private list
  of parts that `reset()` walks. F3 and F4 add their part to that list. (2) Stroke rules as the card says, all in
  time, none in frames. `blocked` is: a card open, the view switching, a zip under way, or leaning past
  `LEAN_FADE_START_M`. (3) `QuestInput.ts`: `InputSample.brushSpeed?`; `command()` sets `cmd.brushSpeed` only above 0,
  so today's `toMatchObject` tests hold. (4) `haptics.ts`: `pulseStroke()`. (5) `CabShell.setBoom(collar, sway?)`
  adds the sway with a scratch vector. The sway moves the boom and collar only. (6) `main.ts`: one `HandGestures`;
  each frame fill the tool hand from `routed.grips.tool`, step, pass `brushSpeed` into `clock.sample`; `reset()` on
  pause, city mount and view change.
- **Tests.** New `tests/questGestures.test.ts`: the six traces at 72 and 90 Hz give the same stroke count; a trail
  never holds a sample older than 1 s.
- **Needs.** D5 made a hand's pinch hold the tool pad's trigger, so `held` is the same for hands and controllers. If
  D2 gave hands no 4×4 matrix, `writeGestureHand` takes D2's wrist pose instead.

### F3. Pull the floss — medium **[H]**
**Files.** `input/gestures.ts`, `input/QuestInput.ts`, `cockpit/reticle.ts`.
**Change.** Near a gap the reticle offers it. Close both hands within 20 cm of each other, then pull them 25 cm apart
within 1.2 s: one floss press, with the aim from when it began. One hand: close, and pull 20 cm back (*start values*).
A bright strand stretches between the hands and snaps. A hand holding the stick lets go of it only if the other hand
closes within 20 cm of it while a gap is offered.
**Rule.** It only ever sends `fireFlossRequested`. The simulation decides the zip, so no gap can be skipped.
**Tests.** Each gap in each level still needs it (extend `questCrossingBot`); slow pulls, crossed hands and lost hands
do nothing.

**Code notes** (read from the code, not built or run).
- **Today.** `QuestInput` sets `pending.floss` only from buttons and latches `flossAim` and `flossDest`.
  `CabAssists.guidance` is a `ZipGuidance` whose `kind` is `'ready'`, `'glide'`, `'recharge'` or `'approach'`.
  `flossStepCommand` in `reticle.ts` spreads the command, so new fields pass through.
- **Steps.** (1) `reticle.ts`: `flossOffered(reticle, guidance)`, true when the reticle is shown or the kind is
  `'ready'` or `'glide'`. (2) `QuestInput.ts`: `beginFlossGesture()` copies the aim and destination,
  `fireFlossGesture()` sets `pending.floss` with that latch, `cancelFlossGesture()`. (3) `gestures.ts`: class
  `FlossPull`, `step(dt, nowSec, drive, tool, offered, stickHolder)` giving `{ event: 'none' | 'began' | 'fired' |
  'cancelled', progress, letGoOfStick }`. Crossed hands: the line between the hands at the end must point the same
  way as at the start, or it cancels. (4) Rule 6 and the 1.2 s window: `FlossPull`
  keeps no positions of its own. From the start it keeps only the time, the distance between the hands and the
  direction between them, and compares them with the hands as they are now. (5) With controllers,
  "closed" is the squeeze. The left squeeze is also Full speed: from `began` until the pull ends, `main.ts` holds
  Full speed off. (6) New `cockpit/flossStrand.ts`: class `FlossStrand` with `show(a, b, stretch)`, `snap()`,
  `hide()`; at most 2 calls and 1,000 triangles, on `cabFrame`. (7) `letGoOfStick` calls D4's release.
- **Tests.** `FlossPull` alone: a fast pull fires; slow, crossed, lost and not offered do nothing.
  `tests/questCrossingBot.test.ts`: a second run where the press comes from `FlossPull` on every gap in all five
  cities, with `fireFlossRequested` the only command field that differs.
- **Keep.** `tests/questReticle.test.ts` "A latches the aim and destination…" and the A button.

### F4. Pour the rinse — medium **[H]**
**Files.** `input/gestures.ts`, `input/QuestInput.ts`, `stage/bursts.ts`.
**Change.** With the meter full, both hands within 25 cm and tipped past 60° for 0.4 s fire the Surge (*start values*).
One-handed: tip the one hand. Dash, wrist and B keep working. A wave rolls past both sides and ends in a calm moment.
**Tests.** An empty meter does nothing; brushing and holding the stick never pour.

**Code notes** (read from the code, not built or run).
- **Today.** Surge comes only from `pending.surge` (B). The simulation fires it only at `SURGE_MAX`. `wireBursts` in
  `stage/bursts.ts` makes one burst on `rinse:surged`.
- **Steps.** (1) `QuestInput.ts`: `pressSurge()` sets `pending.surge`. (2) `gestures.ts`: class `PourTilt`,
  `step(dt, a, b, meterFull, oneHanded, blocked)` returning true once; it must see a level pose before it can fire
  again. "Tipped" is `GestureHand.tiltDeg`, the hand's up axis from vertical. `blocked` is: scrub held, stick held,
  or a card open. (3) `bursts.ts`: on `rinse:surged`, two more `fx.spawnBurst` calls to the left and right of the
  probe's heading, and one slow, long one (speed 0.8, life 1.6, *start values*) as the calm end. This is for every
  Surge, whatever fired it. (4) `main.ts` steps it with `session.surgeMeter >= SURGE_MAX`.
- **Tests.** The card's three, plus: one pour gives `fireRinseRequested` once; the particle pool does not grow.

### F5. Feel pass — medium **[H]**
**Files.** `scrubFeel.ts`, `haptics.ts`, `panel/panelModel.ts`, `stage/bursts.ts`. Not the mounds: that is G2.
**Change.** A patch that finishes gives one distinct sound, tick and glint. The dash shows "85% clean" for the zone in
reach. Foam bubbles rise with each stroke, from existing pools. The last bit of a zone is easy to find: below 5% left,
the remaining patches glint softly in turn.
**Tests.** Pools never grow; `citybudget` with everything on.

**Code notes** (read from the code, not built or run).
- **Today.** `scrubFleckBurst` writes into the `particles` pool of `EntityBatchRenderer` and adds no draw call.
  `panelModel(session, mode, t)` gives `segments` and `goal`, no percentage. `DashPanel.paint` redraws on its key,
  and a test fails on text that does not go through `vrT`. `DirtyPatchCache` in `guide.ts` keeps 16×8 dirty bins
  per zone, refreshed ten times a second. `SoundEngine.playGlassHarpNote(step)` exists; `CabSound` does not offer it.
  This card also edits `guide.ts`, `cabAudio.ts`, `panel/DashPanel.ts` and `main.ts`.
- **A "patch"** is one bin of `DirtyPatchCache`. **"Below 5% left"** is the zone's bar at 95% or more of the way to
  its seal, until it seals: a zone seals at 90% clean, so 5% of its plaque can never be left.
- **Steps.** (1) `panelModel.ts`: optional `zoneClean: { pct }` from `getDistrictCleanRatio` of the zone HYDRA-1 is
  in. (2) `DashPanel.ts`: one line, `vrT('{0}% clean', pct)`, at 46 px or more, with `pct` in the key. (3)
  `bursts.ts`: `foamStrokeBurst` (2 or 3 pale slots that rise) and `patchGlintBurst`. (4) `scrubFeel.ts`:
  `LAST_BIT_FRACTION` 0.05, `LAST_BIT_GLINT_INTERVAL_SEC` 0.5, and a pure class `LastBitGlints` whose `step` names
  the next patch at most once every 0.5 s. (5) `guide.ts`: `DirtyPatchCache.drainFinished(districtIdx, out, max)`
  and `dirtyBins(districtIdx, out, max)`. (6) `haptics.ts`: `pulsePatch()`. `cabAudio.ts`: an optional
  `playGlassHarpNote?` on `CabSound` and `CabAudioController.playPatchDone()`. (7) `main.ts`: at the ten-a-second
  tick, drain and fire sound, tick and glint; on F2's `takeStroke()`, foam, at most 6 a second.
- **Keep.** `mounds.ts` and the mound pops (G2), the thresholds in `tests/questScrubFeel.test.ts`.

### F6. VR clock for Pulp Rescue — small
**Why.** In the automated run at the default speed it was won at 86.5 of 90 seconds.
**Shared files.** `src/engine/types.ts`: optional `rescueDurationSec` on `WorldCartridge`. `WorldSession.ts`: use it, or
the constant, in `getRemainingRescueSec` and the time-out check.
**Files.** `stage/QuestStage.ts`, `panel/panelModel.ts`, `tests/questRun.test.ts`.
**Change.** VR hands its session a copy of each level's data with a 120 s rescue and 1.15 × `parTimeSec` (*start
values*). The shared files in `src/worlds/` stay as they are. The dash's gauge divides by the session's own duration.
**Tests.** The flat clock and scores unchanged; the VR clock, its 20 s warning and its scoring. The time-out test stops
looking after 100 s: let it run to 130.

**Code notes** (read from the code, not built or run).
- **Today.** `getRemainingRescueSec()` and the time-out in `evaluateMissionCompletion` use
  `PULP_RESCUE_DURATION_SEC` (90). `gaugeModel` in `panelModel.ts` divides by the same constant. `QuestStage.mount`
  passes the level's own object to `build` and to `closeUp.mount`. `TUNING.rescueDurationSec` (120) and
  `vrParTimeScale` (1.15) exist.
- **Steps.** (1) `types.ts`: the optional field. (2) `WorldSession.ts`: a getter `rescueDurationSec` (the level's, or
  the constant), used in both places. (3) `QuestStage.ts`: export `vrCartridge(c)`, a copy with the two values read
  from `TUNING` at mount; `mount` passes the copy to `build` and `closeUp.mount`. I2 builds on this name. (4)
  `gaugeModel` divides by `session.rescueDurationSec`. (5) Two `SHARED_EDITS` rows: `WorldSession.ts` (already
  there after F1) and `src/engine/types.ts` with nothing built.
- **Tests.** New `tests/questRescueClock.test.ts`: the flat session ends at 90 s with par 90; a `vrCartridge` one ends
  at 120 s, par 103.5, urgent from 100 s; `PLAYABLE_CARTRIDGES.pulp_rescue` has no new field. A VR gauge case in
  `tests/questDash.test.ts`: 1 at the start, 0.5 at 60 s. `tests/questRun.test.ts`: the guard becomes `60 * 130`.
- **Keep.** `src/worlds/`, the flat 90 s, `tests/questCityRoutes.test.ts`, `tests/completionBot.test.ts`, the Swift
  code.
- **Copy without reading.** `vrCartridge` copies by property descriptors (`Object.defineProperties({},
  Object.getOwnPropertyDescriptors(c))`), not by spread: 'a city that fails to build…' in `tests/questStage.test.ts`
  uses a level whose `hostId` getter throws, and expects the throw only after the first parts are built.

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

**Code notes** (read from the code, not built or run).
- **Today.** `docs/vr-patches/G1-street-buildings.patch` adds one new file, `stage/cabCity.ts`, and touches nothing
  else. Every model it names is in the five `.mlk` files. `finale/rideKit.ts` has `loadRideKit` and no counting of
  users; `RideWorld` makes and frees its own picture texture; `finaleSession.ts` closes the picture in two places.
  `CabSkyline` cannot hide only its batch. `buildHorizonHaze` and `beaconAnchors` take a whole `CabSkyline`.
  `smoke.mjs` already has old groups named g1 to g4: new groups in this sprint are `vg1` (here) and `vg5` (G5).
- **Steps.** (1) `rideKit.ts`: `acquireRideKit(city, load = loadRideKit)` and `releaseRideKit(city)`: a counted
  store, one shared promise while loading, one shared texture; the texture and the bitmap are freed only at zero
  users. (2) `RideWorld` takes the shared texture and no longer frees it; `finaleSession` releases where it closed
  the picture. (3) Bring `stage/cabCity.ts` in from the patch; name its mesh `cab-skyline-city`, so the checks that
  filter on `cab-skyline` still find it. (4) Windows: each building gets `(step, district)` by `setColorAt`, step
  being `floor(i * 4 / n)` over its district's buildings from left to right; the dial uniform is filled from
  `cabSkyline.lights` whose `step` is 0 or more. (5) The mesh is made with `sortObjects` and
  `perObjectFrustumCulled` off, and `CabCity.setCulling(on)` is called from `attachCity`. (6)
  `CabSkyline.setDrawn(on)` hides only the batch. (7) `buildHorizonHaze` and `beaconAnchors` take `{ footFaces }` and
  `{ roofs }`, which `CabCity` also offers. (8) `buildSearchlights` and `buildSkyGlow` each gain an optional z shift that is 0 unless given; with a city
  attached, beam feet stand at `rearZ - 1` and the glow at `rearZ - 8` (*start values*). (9) `QuestStage.attachCity(kit, release)`, called from `startPrewarm` in `main.ts`
  after the props. A failed load, the museum or a test city warns once and keeps the drawn blocks. (10) Hook
  `cabCity`, group `vg1`, and both in `TEST_ONLY_NAMES`; `'quest-cab-city'` in `G2_PROGRAM_MATERIALS`.
- **Values.** Every vertex at z under −2.5; x moved by `(worldWidth − 64) / 2`. The CN Tower's top must be within 20°
  of north from (32, 16): the patch's x 14 gives about 23°, so start near x 22 and let the new test decide.
- **Tests that change.** `tests/questSkyLife.test.ts` "stand behind every block…" uses the new rear z in a city;
  the `rideKit` mock in `tests/questFinaleVictory.test.ts` gains the two functions; `tests/questStage.test.ts`
  still finds every geometry, material and texture freed on a city change. `hazeChecks` and `seenLightPixels` in
  `smoke.mjs` read places behind the old blocks: move their probes.
- **Where it hangs.** The city mesh is a child of `cabSkyline.group`, with a bounding sphere around all its
  buildings, so `setCabView`, `hideLayer('cabSkyline')` and `setCulling` treat it like every other mesh there
  (`tests/questCulling.test.ts` expects every mesh in the group to follow `setCulling`). With a
  city attached, the `cabSkylineBlocks` hook reports the buildings' bounds. `tests/questSkyGlow.test.ts` and the
  plain case of `tests/questSkyLife.test.ts` pass unchanged, because the shifts default to 0.
- **Dials.** The patch's `uDial[6]` becomes `uDial[24]`, read at `district * 4 + step` from the instance colour
  (r is the step, g the district).
- **Rebuilt on attach.** `skyGlow` and `searchlights` are built at mount with no shift. `attachCity` replaces them
  (and `haze` and `beacons`) and disposes the old ones, so all four become writable on `MountedCity`.

### G2. Plaque that gives way — medium **[H]**
**Files.** `stage/mounds.ts`, `stage/streetShader.ts`, `scrubFeel.ts`.
**Change.** Plaque thins, cracks and lifts in step with strokes, and clean enamel shines wet for a moment. Same pools
(`MOUND_CAP`), same draw calls, no extra texture reads beyond A0's.
**Tests.** `tests/questStreet.test.ts`; pools never grow; before and after pictures of the same spot in two cities.

**Code notes** (read from the code, not built or run).
- **Today.** `ENAMEL_STREET_PATCHES` in `stage/streetShader.ts` reads A0's film once (`qfUv`, `qfHeight`, `qfOn`).
  `tests/questStreet.test.ts` counts that read as exactly 1, needs every block after the first two to sit inside
  `if (qsNear > 0.0)` or `if (qsGround > 0.0)`, and depends on the order of the list. `StageFrame.bite` already
  reaches `QuestStage.update`. `MOUND_CAP` is 256.
- **Steps.** (1) No new entry in `ENAMEL_STREET_PATCHES` and no new anchor: add lines inside three blocks that are
  there, each inside its `qsNear` or `qsGround` gate. Thin and crack go in 'grain', which runs just before
  `baseColor` is mixed; lift goes in 'fine normal', where the film is read; wet shine goes in 'film and enamel
  specular'. `qfHeight` is already in scope in all three. (2) Two new uniforms in `StreetUniforms` and `applyStreetPatch`: `uQuestGive` (bite, crack strength, lift
  on or off, `giveWetSec`) and `uQuestGiveTune` (`giveThin`, `giveCrackLo`, `giveCrackHi`, `giveLiftM`), so `?tune=`
  reaches all five. (3) Thin: plaque fades by `giveThin` times the bite near the cab's seat, which is `uQuestLamp.xy`. Crack:
  darker where `qfHeight` is between `giveCrackLo` and `giveCrackHi`. Lift: the normal tilts within `giveLiftM` of the same place.
  Wet: more shine where a `uFoam` sample is younger than `giveWetSec`. (4) `QuestStage.update` sets it from
  `frame.bite`; under Reduce Motion the lift is 0. (5) Mounds shrink through the scale they already write.
- **Values** (*start values*, `tuning.ts`): `giveThin` 0.35, `giveCrackLo` 0.15, `giveCrackHi` 0.5, `giveLiftM` 1.2,
  `giveWetSec` 1.0.
- **Keep.** One film read, 60 triangles a mound, one mound draw, the shared enamel file, the table's look.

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

**Code notes** (read from the code, not built or run).
- **Today.** The foot darkening is not in `streetProps.ts`: it is `footShade`, `FOOT_M` 0.3 and `FOOT_SHADE` 0.68 in
  `stage/propShapes.ts`. `plainGeometry` in `stage/mouthModels.ts` has position and normal only. `stage/skyLook.ts`
  has `skyStops(hex)`, `horizonGlow`, `skyColourAt`, and knows no city. The gum bed's shading comes from the shared
  `CartridgeMeshBuilder`, which no VR task edits.
- **Steps.** (1) `skyLook.ts`: `CITY_SKY_TIME`, keyed by `hostId`, each `{ horizonWarm, zenithHex, sunHex }`, and
  `skyTimeFor(hostId)`. (2) `skyStops`, `horizonGlow` and `skyColourAt` take an optional second input, the time;
  without it they are today's. (3) `cabSky.setMuseumGallery(on, hex, time?)`, with `main.ts` passing the city's time,
  and `buildHorizonHaze` the same, so haze and sky agree. (4) `propShapes.ts`: change the one foot layer in place.
  (5) `mouthModels.ts`: `plainGeometry` gains a `color` attribute, darkest at a tooth's base and sides;
  `ARCH_VERT` multiplies it in. Tooth-to-gum darkening is on the arch only.
- **Values** (*start values*): `contactFloor` 0.62, `betweenTeethFloor` 0.75. Every zenith stays under lightness 0.1.
- **Tests that change.** `tests/questSky.test.ts` and `tests/questHaze.test.ts` pass the time. The sky hook in
  `main.ts` and `SKY_MID_HUE` in `smoke.mjs` compare against the same function: pass the time there too.
- **Pinned.** The middle of every city's sky stays between hue 182 and 202 (`MID_HUE`, and `SKY_MID_HUE` in
  `smoke.mjs`): the times of day change the horizon and the sun's colour, not the middle.

### G4. Germs with character — medium **[H]**
**Files.** new `stage/germLook.ts`, `stage/QuestStage.ts`. Not `EntityBatchRenderer.ts`, which already wobbles and
squashes them.
**Change.** Germs have no faces today: four plain balls. Add one instanced mesh of eyes (2 stereo calls), placed from
`session.mutans` each frame: they look at the player, blink one at a time, squeeze shut when stunned
(`stunRemaining`), and widen before a hop. A bright rim on the germ material, patched on VR's copy. Helpers wake with a
stretch and a ring of bubbles from the existing pools, when a site turns `restored`.
**Edge cases.** Still under Reduce Motion. Blinks are not flashes. Nobody looks frightening.
**Tests.** At most 2 more calls; no memory per frame; the shared file unchanged; warm-up covers the new programs.

**Code notes** (read from the code, not built or run).
- **Today.** Germs are `mutansInst` in the shared `EntityBatchRenderer.ts` (16 at most), set each frame from
  `session.mutans`. `CabCloseUp` in `stage/closeUp.ts` already patches that mesh's shaders for the near fade, so it
  has its own program. In `smoke.mjs`, `g4` is an old sound round, not this task.
- **Steps.** (1) New `stage/germLook.ts`: pure `eyeState(germ, nowSec, eyeXZ, reducedMotion, out)` and
  `blinkingId(nowSec, ids)`; `buildGermEyes(max = 16)`, one instanced mesh of two discs with material
  `quest-germ-eyes` and an `aEye` attribute (blink, squeeze, widen), never culled, with the same near fade. (2)
  `QuestStage` owns it and, after `entities.update`, copies the germs' matrices and writes `aEye`, allocating
  nothing. (3) The rim is a patch on `mutansInst`'s fragment source (`LIT_PROP_FRAG`), just before its
  `gl_FragColor = vec4(col, uOpacity);` line and using the `NdotV` already there, beside the near-fade patch: no
  new program. (4) On `site:restored`: a ring of bubbles by `spawnBurst`, and a
  0.9 s stretch written by `QuestStage` to that helper's matrix after `entities.update`. (5)
  `'quest-germ-eyes'` in `G2_PROGRAM_MATERIALS`; any hook in `TEST_ONLY_NAMES`.
- **Values** (*start values*): blink every 3.2 s, 0.14 s long; widen 1.25 for 0.25 s before a hop; rim 0.35.
- **Keep.** `EntityBatchRenderer.ts` unchanged; at most 2 more calls and 1 more program.
- **Near fade.** The eyes fade with their germ, as one whole: `cabStreetChecks` in `smoke.mjs` puts a germ at 0.5 m
  and expects no pixel of it.

### G5. Four moments — medium **[H]**
**Files.** `stage/bursts.ts`, `stage/QuestStage.ts`, `cabAudio.ts`.
**Change.** Zone sealed (light runs block by block for 2 s), city won (a still breath before take-off), Surge (a wave
with a foam edge), Dye Scan (a sheet of light that leaves colour behind). Each has one sound cue, one haptic pattern
and a calm version.
**Tests.** Budget during each; no region flashes over 3 times a second, measured from frames.

**Code notes** (read from the code, not built or run).
- **Today.** `wireBursts` in `stage/bursts.ts` handles `district:sealed`, `rinse:surged` and `disclose:pulsed`.
  `CabAudioController` forwards those and `mission:complete`. `QuestHaptics` has `pulseZoneSeal`, `pulseVictory`,
  `pulseRinse` and no pulse for the Dye Scan.
- **Steps.** (1) `bursts.ts`: a pure `momentLook(kind, ageSec, reducedMotion)` for the four moments, with the calm
  form. (2) Zone sealed: light runs along G1's buildings from left to right over 2.0 s, through the step and
  district each building carries. (3) City won: 0.8 s of stillness before `finaleSession.begin` in the
  `mission:complete` handler in `main.ts`. (4) Surge: a foam edge on the rinse wave, as lines inside the 'light pool' block of
  `ENAMEL_STREET_PATCHES`, after `baseColor` is mixed; no new entry (G2's rules). (5) Dye Scan: the tint fades out over time, not at once. (6) `CabSound`
  gains an optional `playMomentCue?(kind)`; `QuestHaptics` gains `pulseDyeScan()` and calm patterns. (7) Group
  `vg5`: brightness in an 8 × 8 grid over the frames of each moment; no cell may change direction more than 3 times
  a second.
- **Keep.** Today's bursts, the haptics queue of 12, sound only while live.

### G6. First view of each city — medium
**Files.** `stage/propPlacement.ts`, new `stage/startViews.ts` (VR start headings), `main.ts`.
**Change.** From the first seat the player sees teeth that read as teeth, the landmark and the way in. Move props and
the starting heading for it; the simulation's start place does not move. Save one picture per city to
`docs/vr-captures/` for the owner, under 400 KB each.
**Tests.** Browser rounds that assume Toronto's heading 0 place the cab themselves.

**Code notes** (read from the code, not built or run).
- **Today.** `main.ts` sets `cab.heading = session.probeFacingRad` at mount. Only three levels set
  `probeSpawnFacingRad` (`world_2` π, `world_3` −π/2, `world_5` π); the others face 0. `LANDMARKS` is in
  `stage/propPlacement.ts`. There is no `docs/vr-captures/` folder.
- **Steps.** (1) New `stage/startViews.ts`: `START_HEADINGS` by level id, and `startHeadingFor(cartridge)`, which
  falls back to the level's own facing. (2) `main.ts` uses it for `cab.heading` only; the simulation's facing stays.
  (3) Move `LANDMARKS` entries only as far as `landmarkProblems` allows. (4) A Vitest: landmark and first route leg
  within 60° of the start heading in every city. (5) One picture per city in `docs/vr-captures/`, 400 KB at most,
  with a size test. (6) Browser rounds that assume Toronto faces 0 place the cab themselves.
- **Keep.** The start place, the routes, `tests/questProps.test.ts` "every city with art has its landmark placed by
  the rules".

### G7. Quality for stronger machines — small
**Files.** `xrGraphics.ts`, `main.ts`, settings.
**Change.** Standard on any Quest. High is chosen by itself only when the device is clearly a PC, and the player can
always change it. Never guess High when unsure. **Tests.** The choice rules; Standard unchanged.

**Code notes** (read from the code, not built or run).
- **Today.** `xrGraphics.ts`: `FRAMEBUFFER_SCALES` is `[1, 0.9]`. `comfortPrefs.ts`: `QualityPref`, default
  `'standard'`. `TUNING.highScale` is 1.2. C4 wires the quality row.
- **Steps.** (1) `xrGraphics.ts`: `autoQuality({ userAgent, platform, maxTouchPoints })`, `'high'` only for a
  Windows or Linux desktop browser with no Android, Oculus, Quest or Pico in its name and no touch points; a Mac,
  an empty or an unknown one is `'standard'`. (2) `comfortPrefs.ts`: `hasStoredComfortPrefs(base)`. (3) `main.ts`:
  at start, only when nothing is stored, use `autoQuality`; never store it unasked. (4) The scale's type allows
  `highScale`.
- **Tests.** A table in Vitest: a Quest browser, a Windows desktop, Linux, a Mac, Android, empty.
  `tests/questXrGraphics.test.ts` "defaults to full scale and high foveation" stays as it is.

---

## 12. Sprint H: arrival

### H1. A stage for places that are not cities — medium
**Files.** new `src/quest/places/PlaceSession.ts`.
**Change.** Generalise what `FinaleSession` does with the rig (borrow, anchor, recentre, veil, give back) so Home and
the prologue reuse it. Flights keep their behaviour. Only one place holds the rig at a time.
**Tests.** Borrow and give back in every order, including leaving VR half way.

**Code notes** (read from the code, not built or run).
- **Today.** `FinaleSession` keeps the rig work in private state (`rigMoved`, `savedRig…`, `savedRoomVis`,
  `savedCabVis`, `savedFar`) and the private `moveRigToFinale()` and `restoreRigToGameplay()`; `withGameplayRig(fn)`
  and `recenter(viewer)` are public. `tests/questFinaleVictory.test.ts` builds `new FinaleSession({...})` with exactly
  today's `FinaleSessionDeps` and checks `comfortOverlay.parent` at each stage, and `veilMesh.renderOrder` 1005.
- **Steps.** (1) New `places/PlaceSession.ts`: a class made from `{ gameplayScene, rig, room, cabFrame,
  comfortOverlay, xrCamera }`, one per page, with `holder: string | null`; `borrow(holder, scene, { far? }): boolean`
  (what `moveRigToFinale` does; false and no change when another holder has it); `giveBack(holder)` (what
  `restoreRigToGameplay` does; nothing for a wrong holder); `withGameplayRig(holder, fn)`. (2) `FinaleSessionDeps`
  gains an optional `place?: PlaceSession`; without it `FinaleSession` makes its own, so both tests still build.
  (3) `FinaleSession` drops its saved-state fields and calls `place.borrow('finale', scene, { far: RIDE_FAR_M })`
  and `place.giveBack('finale')`. It keeps its own anchor and veil. (4) `main.ts` makes one `PlaceSession` and
  passes it in. Nothing else changes in H1.
- **Tests.** New `tests/questPlaceSession.test.ts`: borrow, give back, borrow again; a second holder refused; a wrong
  holder's `giveBack` does nothing; leaving VR half way; rig, room, cab, `far` and the overlay's parent restored
  exactly.
- **Keep.** Every public member of `FinaleSession`, and the finale tests as they are.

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

**Code notes** (read from the code, not built or run).
- **Today.** `overlayController.ts` already has the optional `canGoHome()` and `goHome()` and the pause card's Home
  button (`tests/questPause.test.ts`); `main.ts` does not wire them. City pins: `HOST_CITIES` in
  `src/config/hostsAndHistory.ts` has latitude and longitude for the five; Pulp Rescue has no entry.
  `latLonToUnitVec3` is the only pure export of `OrbitalEarthBackdrop.ts`, which itself imports
  `CartridgeMeshBuilder`. The Sparkle's shape is `prizeMolarMesh` and `molarCuspTop` in `src/config/finale3d.ts`;
  `questMolarFinishes(save)` gives the five cusps. `drawFrame` in `main.ts` returns early after drawing the finale
  scene: Home follows that path. Every VR browser round clicks `#quest-enter-vr` and expects a city.
- **Steps.** (1) Pure `places/homeLayout.ts`: `pinPositions(globeRadiusM)`, `pickPin(rayOrigin, rayDir, pins,
  hitRadiusM)`, `sparkleLit(finishes)`. Pulp Rescue is a marker beside the globe, not a pin on it. (2)
  `places/HomeWorld.ts`: `begin({ hasUnfinishedRun })`, `step(ctx): boolean`, `exit()`, `recenter(viewer)`,
  `activeScene`, `isActive`; it borrows the rig as `'home'` (H1). Globe: a plain sphere with a painted canvas; pins
  and cusp lamps are one `InstancedMesh` each; no new shader. (3) `overlayController.ts`: `'home'` joins
  `settingsReturnMode` and `citiesReturnMode`; the cities card is the results list. (4) An unfinished run is a
  live city that has been played: `session.isRunning()`, `run.report === null` and `session.getElapsedSec() > 0`.
  **Continue** closes Home. (5) `main.ts`: wire
  `canGoHome` and `goHome`; `homeWorld.exit()` in `mountChoice`; in `startSession` open Home, or the prologue (H3), only on the
  first session of a page visit. Entering VR again in the same visit (after a suspend, mid-run, or with a flight
  waiting) returns to where the player was. The pointer may point while Home is active, not only while a card is
  open (`pointerStepScratch.canPoint`).
  (6) Pure `places/startPlace.ts`: `startOverrideFromSearch(search): 'city' | null`, read only under `TEST_HOOKS`,
  like `isTimerQueryEnabled`. (7) `smoke.mjs`: `openPage` adds `start=city` unless `opts.home`; new `homeRound` in
  `runDev` and `runDistTest`; the release run's rounds that click `#quest-enter-vr` pick a city on the globe first
  (`distCockpitRound` is the desktop preview and does not change); hook `homeState` in `TEST_ONLY_NAMES`.
- **Values** (*start values*, `tuning.ts`): globe radius 0.32 m, centre 0.65 m ahead, pin hit radius 0.035 m.
- **Keep.** `OrbitalEarthBackdrop.ts` unedited; `buildPauseButtons` without its option.
- **Done when** `home` passes on both runs within 110 calls and 250,000 triangles, the release build ignores
  `?start`, and `build:quest`'s script size is logged before and after (the import must not pull in the backdrop).

### H3. The crystal — large **[H]**
**Shared files.** `src/ui/CosmicIntroOverlay.ts`: export `COSMIC_BEATS` and `MOHS_SPECIMENS`, nothing else.
**Files.** new `places/PrologueWorld.ts`.
**Change.** The enamel crystal floats within reach. Take it, turn it, pass it between hands. Each beat changes what it
shows. Beat 2 says "Compare the samples": five small samples (gold, iron, enamel, quartz, diamond) float in order of
hardness, and touching one shows its line. Nothing advances by itself; **Next** and **Skip** are always in view. The
last beat names the sink brush: in VR it ends on "Then take the same care at the sink" instead. Played once, replayed
from Home. The shared module must not bring page code into VR: check the bundle's size.
**Tests.** New `--only prologue`: each input type finishes it; skip at each beat; still under Reduce Motion.

**Code notes** (read from the code, not built or run).
- **Today.** In `src/ui/CosmicIntroOverlay.ts` `COSMIC_BEATS` (4 beats) and `MOHS_SPECIMENS` (5, in hardness order,
  enamel third) are plain `const`s. `tests/qaParity.test.ts` reads that file as text: it needs the last beat's
  "Then time your real 2-minute brush at the sink." and the text from `const MOHS_SPECIMENS` to `];`, so only the word
  `export` is added. The save already has `hasSeenCosmicIntro`; VR does not use it yet.
- **Steps.** (1) Add `export` before the two `const`s. (2) `SHARED_EDITS` row in `webParity.mjs` for that file and
  `assets/index-*.js`. (3) Pure `places/prologueModel.ts`: `prologueBeats()`, which cuts the last body at
  " Then time your real" and adds "Then take the same care at the sink."; `samplePositions(5, spanM)`;
  `nextBeat(i, dir)`. (4) `places/PrologueWorld.ts`, shaped like `HomeWorld`, borrowing as `'prologue'`: the crystal
  follows the hand that closes on it; a card drawn with `uiKit` holds **Next** and **Skip**; text through `vrT`.
  (5) Finish and Skip set `hasSeenCosmicIntro` in VR's own save, then open Home; a failed write still goes on. No
  new key. (6) Home gets a replay button. (7) `smoke.mjs`: `prologueRound` in `runDev` and `runDistTest`; hook
  `prologueState` in `TEST_ONLY_NAMES`.
- **Values** (*start values*): crystal 0.55 m ahead and 0.15 m across; grab radius 0.08 m; sample row 0.5 m.
- **Tests.** New `tests/questPrologue.test.ts`; the sink-line swap must fail loudly if the shared sentence changes.
- **Done when** `prologue` passes, parity passes, and the script size of `build:quest` before and after is in the
  log.

### H4. A first city that teaches — medium **[H]**
**Files.** new `src/quest/coach.ts`, `main.ts`. (`guide.ts` only steers the needle.)
**Change.** Use the flat game's coach rules (`src/config/firstCityCoach.ts`: `newCoachState`, `coachAdvance`,
`coachCurrentStep`, `coachApplies`) with VR's own lines, one set per input type. One thing at a time, shown where it
happens: a ghost glove demonstrates, the player copies. Done is remembered under its own Quest key. Skippable. Aim:
under four minutes from Enter VR to the first zone sealed.
**Tests.** The steps from real session events; never on a second visit; nothing to do with a step already done.

**Code notes** (read from the code, not built or run).
- **Today.** `src/config/firstCityCoach.ts` exports `newCoachState`, `coachAdvance(state, event)`,
  `coachCurrentStep(state, { surgeReady, nearGap })`, `coachFinished`, `coachApplies(worldId, mode, cityCompleted,
  seenHints)` and `COACH_DONE_HINT_KEY`; steps are `sweep`, `helper`, `scan`, `surge`, `seal`, `floss`. The flat game
  feeds it from the city bus: `actuator:scrub`, `site:restored`, `disclose:pulsed`, `rinse:surged`,
  `district:sealed`, `floss:sliced`; `mission:complete` ends it. `mountChoice` in `main.ts` already listens to most
  of these, and picks the dash line in one `notice` chain. `eraseQuestSave(saves, nowMs)` clears only the save.
- **Steps.** (1) `coach.ts`, pure part: `CoachInputKind` (`controllers`, `hands`, `gaze`); `COACH_VR_LINES` by kind
  and step; `COACH_SUBKEY = 'coach_done_v1'` with `loadCoachDone` and `saveCoachDone` through `prefixedStorage`;
  `vrCoachApplies(worldId, mode, cityCompleted, done)`; `coachEventFor(busEvent, payload)`. (2) Class `VrCoach`:
  `mount(applies)`, `see(event)`, `skip()`, `current(ctx)`, `lineFor(step, kind)`, `ghost(step)`. The ghost glove
  is its own mesh from primitives, shown for `sweep`, `scan`, `surge` and `floss`. (3) `mountChoice`: mount the
  coach and feed it the six events. (4) Its line goes into the `notice` chain after the crossing notice and before
  the first-run pause line; `surgeReady` is `session.surgeMeter >= SURGE_MAX`, `nearGap` is
  `cab.assists.guidance !== null`. (5) `eraseSave.ts`: `eraseQuestSave` takes an optional third input, the
  storage, and removes `coach_done_v1`; the page's erase also resets the coach in memory. (6) `buildPauseButtons`
  gets an optional `skipTipsAvailable`. (7) Hook `coachState` in `TEST_ONLY_NAMES`.
- **Values.** Ghost glove 0.12 m long, 2.5 s loop (*start values*).
- **Tests.** New `tests/questCoach.test.ts`; the erase case goes in `tests/questEraseSave.test.ts`, not in
  `tests/eraseSave.test.ts`.
- **Keep.** `firstCityCoach.ts` and `tests/firstCityCoach.test.ts`; `guide.ts`.

---

## 13. Sprints I and J

### I1. Results worth keeping — medium
**Files.** `places/HomeWorld.ts`, new `places/shelf.ts`.
A shelf in Home: per city the best grade, score and time, and the earned star as an object to pick up and turn. Read
from the existing VR save; anything new gets its own Quest key. **Tests.** Empty, partly full and full; an old save.

**Code notes** (read from the code, not built or run).
- **Today.** `WorldRecord` keeps `bestScore` and `bestGrade` and no best time; stars come from
  `gradeDisplay(grade, won, mode).stars`. `eraseQuestSave` in `eraseSave.ts` clears only the scoped save.
  `QuestRun.attach` records a win through `recordQuestMission`.
- **Steps.** (1) New `places/shelf.ts`: `SHELF_SUBKEY = 'shelf_v1'`; `loadShelfTimes(base)` (bad data reads as
  empty); `recordShelfTime(base, worldId, sec)` keeps the lower; `buildShelf(save, times)` gives five entries
  `{ worldId, label, state, gradeLabel, score, timeText, stars, finish }`; `createShelfStars(entries)`, one merged
  mesh. (2) A pure `ShelfStarGrab`: a grip within `shelfGrabCm` 12 (*start value*) with the squeeze held picks the
  star up; letting go returns it. (3) `QuestRun` takes an optional `onWin(report)`, called after
  `recordQuestMission` for a normal win; `main.ts` passes `recordShelfTime`. (4) `eraseSave.ts`:
  `QUEST_ERASED_SUBKEYS`, and `eraseQuestSave(saves, nowMs, base = pageStorage())` clears them and reports a
  failure. (5) H2's `HomeWorld.ts` shows it inside Home's limits.
- **Tests.** New `tests/questShelf.test.ts`: empty, partly full, full, an old save with no times (the time shows
  "–"), a corrupt key. The erase case goes in `tests/questEraseSave.test.ts`, never in `tests/eraseSave.test.ts`.

### I2. Acid Rush — large
**Files.** new `src/quest/modes/acidRush.ts`, `stage/QuestStage.ts`, `run.ts`, Home's globe.
**Change.** An opt-in harder visit to a finished city, offered on its pin. It is a changed copy of the level's data, as
in F6, so no shared file changes. *Start values:* a sweet sip every 18 s (12 s in Tokyo, whose own is 22) through
`stephanSipIntervalSec`; two more sugar crystals, at places from a fixed list per city that the test bot can reach;
1.0 × the VR par time. It still cannot be lost. It keeps a personal best under its own Quest key, and gives no ions,
stars or upgrades, so normal progress is untouched. Its rules are three short lines on the card before it starts.
**Tests.** The test bot wins every rush at Gentle speed; normal scores and the save's other fields stay byte for byte
the same; erase clears the bests.

**Code notes** (read from the code, not built or run).
- **Today.** Only `world_3` sets `stephanSipIntervalSec` (22). `sucroseSpawns` entries are `{ id, pos, districtIdx }`.
  The test bot `driveCityToWin` is a private function inside `tests/questCityRoutes.test.ts`. A win always starts
  the flight, in the `mission:complete` handler in `main.ts`. The four `acidRush*` numbers are in `TUNING`.
- **Steps.** (1) Move the bot and its helpers to `tests/support/cityBot.ts` and import it back; that test must pass
  unchanged. (2) New `modes/acidRush.ts`: `ACID_RUSH_SUBKEY = 'acid_rush_v1'`; `ACID_RUSH_EXTRA_SUGARS` by level;
  `acidRushCartridge(vr)`, a new object from F6's `vrCartridge` copy; `loadRushBests`, `recordRushBest`,
  `acidRushRules()`. (3) `QuestStage.mount` takes an optional `adjust(c)`, applied after `vrCartridge`. A rush mounts
  with no supply beacons. (4) `QuestRun.attach` takes a `variant`; for `'acidRush'` it records nothing in the save
  and builds its report with no ions, upgrades or next city. (5) A rush win has no flight:
  `FinaleBeginOptions` gains `noFlight?`, and with it `begin` uses the kind `'none'`, which `pickFinaleKind`
  already gives a run with no flight. (6) The pin's
  card offers it only for a finished city. (7) Add the key to I1's `QUEST_ERASED_SUBKEYS`.
- **Sugar places** (*start values*, x, z, zone; the bot decides): `world_1` (14, 22, 0) and (47, 9, 2); `world_2`
  (9, 12, 0) and (52, 22, 2); `world_3` (11, 22, 0) and (50, 8, 2); `world_4` (35, 23, 1) and (8, 9, 0); `world_5`
  (10, 8, 0) and (52, 10, 2). If the bot cannot reach one, move it to open floor in the same zone and log it.
- **Tests.** The bot wins all five at Gentle within the larger of 360 s and 1.5 × par; `JSON.stringify` of the save
  is the same before and after; the level passed in is unchanged.
- **Pinned text.** `tests/questRun.test.ts` looks for `stage.mount(choice.cartridge, saves.getSave())` in `main.ts`:
  the normal mount keeps exactly that text, and the rush is a second call.

### I3. Flow — medium
**Shared files.** `SoundEngine.ts`: `setMusicWarmth(level)`, which does nothing until it is called.
**Files.** new `src/quest/flow.ts`, `cabAudio.ts`, `stage/ambientMotes.ts`.
**Change.** A quiet chain for brushing well. It grows by one for each second in which plaque comes off, survives a
1.5 s gap, and ends softly after that (*start values*). It warms the light and the music a little and adds bubbles from
the existing motes; the shared enamel shader's 12 foam slots stay as they are. The longest chain shows on Details. It
never ends with a bad sound and adds no score. **Tests.** Chain rules; under Reduce Motion only the count.

**Code notes** (read from the code, not built or run).
- **Today.** `CabAudioController.afterStep` returns `newlyCleaned` for each step. `AmbientMotes.bubblesAt(x, groundY,
  z, nowSec, mpu)` pops `BUBBLE.perPop` bubbles. `CabSound` has no call that warms the music.
  `tests/questCabAudio.test.ts` lists every `CabSound` member in its mock, so new ones are optional.
- **Steps.** (1) New `flow.ts`: class `FlowChain` with `step(dt, cleaning)` giving `'grew'`, `'ended'` or null,
  `length`, `longest`, `warmth01`, `reset()`. It imports nothing from scoring. (2) `bubblesAt` takes an optional
  count. (3) Shared `SoundEngine.ts` gains `setMusicWarmth(level)`, which opens the music filter a little; its
  `SHARED_EDITS` row is there since E1. `CabSound.setMusicWarmth?` and `CabAudioController.setFlowWarmth(level)`
  pass it on, 0 when not live. (4) `main.ts`, after `afterStep`: step the chain, bubbles on `'grew'`, warmth to the
  sound; `reset()` on mount and restart; no step while paused. (5) `buildVictoryViewModel` takes `longestFlow` and
  Details shows it. (6) "Warms the light" is left out: no light can be warmed without a new shader input. Log it.
- **Values** (*start values*, new in `tuning.ts`): `flowWarmFullSteps` 12, `flowWarmEaseSec` 1.2.
- **Tests.** New `tests/questFlow.test.ts`: growth, a 1.5 s gap survives, 1.51 s ends, reset, Reduce Motion.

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

**Code notes** (read from the code, not built or run).
- **Today.** `classifyInputSource` puts `transient-pointer` first; `considerSource` only sets `seenTransient`, and
  `sample` returns before any pad or ray exists. `main.ts` listens for `selectstart` only to resume sound
  (`onXrGesture`). `pointerRay` already hides for look-and-pinch.
- **Steps.** (1) `tuning.ts`: `pinchTapMaxSec` 0.25, `pinchMoveCm` 3 (*start values*). (2) `router.ts`: class
  `PinchGesture` with `onSelectStart(source, pose, tSec, classify)`, `onSelect`, `onSelectEnd`, `frame(handPos,
  tSec)`; `classify(ray)` is passed in and answers `'card'`, `'gap'` or `'free'`. (3) Results go into the same
  pooled pads: the drive stick's axes, the tool trigger for brushing, `XR_BUTTON.primary` for floss, and one frame
  of trigger on a card release. (4) Cancelled means `selectend` with no `select` before it. (5) `main.ts` forwards
  the three events and keeps `onXrGesture`. (6) `SessionLife.noteTransientPointer()`: after it, an empty source
  list counts as present; `resetControllers` clears it. (7) Before the first pinch the prompt reads "Look and pinch
  to start" beside D2's words.
- **Tests that change.** `tests/questInputRouter.test.ts`, the last part of 'reports modality accurately…': a
  transient source gives one ray and no pads until `selectstart`. New cases: card, floss, steer, brush, cancel, a
  card closing mid-pinch.
- **Details.** Each event carries `frame` and `inputSource`: take the ray with `frame.getPose(source.targetRaySpace,
  space)` in the handler and keep it for the next `sample`. `classify` asks, in order, the open card's `hitTest`,
  Home's `pickPin`, then `flossOffered`. While one hand steers, a second pinch only sets the tool trigger.

### J2. Standards pass — medium
Walk through the W3C XR Accessibility User Requirements and Meta's and Apple's guidance line by line in
`docs/vr-qa.md`: met, or not met and why. Add a flash check for every effect, and a test that gesture code never
touches storage or the network. Run the translation tool for the last words, and both `--check`s.

**Code notes** (read from the code, not built or run).
- **Today.** `docs/vr-qa.md` holds only the language table. `docs/vr-plan.md` §6 lists the standards and §11 the
  sources. Two tests already guard flashing: 'revealedStarCount … below 3 Hz' and 'TUFT_BUZZ_HZ divides 72 Hz and 90
  Hz cleanly'.
- **Steps.** (1) `docs/vr-qa.md`: one table each for W3C XAUR, Meta and Apple; every row has the requirement, met or
  not met, why, and the file. Not met, said plainly: voice control, screen readers in VR, Vision Pro never tried, no
  native speaker has read the packs, everything marked **[H]**. Work from `docs/vr-plan.md` §6 and §11; do not
  quote the standards from memory. (2) New `tests/questFlash.test.ts`: a table of effects, each with its shortest
  repeat read from its own constant, each at least 0.334 s. Start with `FLASH_SEC`, `SEAL_FLASH_SEC`, the victory
  stars, `MAP_FADE_SEC`, the blink, `CITY_TRANSITION_FADE_SEC`, the zip blink, F5's glints, G5's moments. (3) The
  floss cooldown is 0.32 s and its blink 0.24 s: work out the real shortest gap between two zips and, if it is
  under 0.334 s, lengthen the blink's repeat, not the cooldown. (4) New `tests/questGestureIsolation.test.ts`: the
  text of every file in `src/quest/input/` and of `flow.ts` contains none of `localStorage`, `sessionStorage`,
  `indexedDB`, `fetch(`, `XMLHttpRequest`, `sendBeacon`, `WebSocket`, `prefixedStorage`.

### J3. Long run — medium
Automated: an hour through every city, flight, Home, prologue and pause. Memory, textures, programs and audio nodes
end where they began.

**Code notes** (read from the code, not built or run).
- **Today.** Test builds offer `memory`, `drawBudget.programs`, `prewarmState.programIds`, `startFlightForTest`,
  `jumpFlightTimeForTest`, `winRun`, `restartRun`. Nothing counts audio nodes. `cityRounds` in `smoke.mjs` already
  compares `memory` at the start and end of a lap.
- **Steps.** (1) It lives in `smoke.mjs` as its own round, `longRound`, run only by `--only long` and in no whole run. It
  is not in `ONLY_JOBS`: it must open its own page with `openPage`, so the counting script is in before the page
  loads. (2) An init script in
  the page counts sound sources started minus ended (`OscillatorNode`, `AudioBufferSourceNode`); that count is the
  "audio nodes". (3) Baseline in `world_1` in the cab, settled: geometries, textures, the set of program ids, the
  audio count at rest. (4) Laps until a full hour of wall-clock time has passed; no shortened run counts. A lap:
  every city by `pickCity` with about 20 s of the sweeper, every flight and `'ending'`, a pause by the left stick
  held down, Home and the prologue by H2's and H3's hooks. (5) After each lap, back at the baseline place, record
  the four numbers. Fail if the end differs from the start, if a number grew on every lap, or on any page error.
- **If** the headless browser makes no sound sources, log that the audio count was 0 throughout and say so in J4's
  list of what is not proven.

### J4. The owner's test kit — small
**Files.** `docs/vr-headset-test.md`, `docs/vr-qa.md`, `docs/vr-plan.md`.
Turn section 14 into a checklist with boxes, checked against what was really built: each step, what should happen, and
the `TUNING` name to change if it feels wrong. The exact commands to build the test build, serve it on this Mac and
open it on a Quest 3S by cable (`adb reverse`, then `localhost`, which WebXR accepts). Bring `docs/vr-plan.md` up to
date. End the log with every open finding, everything not proven, and everything skipped.

**Code notes** (read from the code, not built or run).
- **Today.** `docs/vr-headset-test.md` does not exist. The wider flight rings have no `TUNING` name: they are
  `RING_FLIGHT.radius` in `finale/ridePath.ts`. `?timer=1` is read in `frameTimer.ts`; `?tune=` works only in the
  test build.
- **Steps.** (1) Write `docs/vr-headset-test.md` from section 14, a box per step. (2) Commands, in this order: `npm
  run build:quest:test`; `npx vite preview --mode quest-test --host 127.0.0.1 --port 4173`; `adb reverse tcp:4173
  tcp:4173`; then `http://localhost:4173/?timer=1` on the Quest. (3) Every `TUNING` name in the file must exist in
  `tuning.ts`: add a Vitest that reads both. (4) The Safari check for `public/sw.js` from section 2. (5) Bring
  `docs/vr-plan.md` up to date: limits, order, the Quest 3S, what is built. (6) End the log as the card says.
- **For the owner, after the run** (write this into `docs/vr-headset-test.md` as its last part; do not do it). The
  flat game and the Apple app moved on while this run stood on `8d78c3d`. One merge brings them together: merge
  `origin/master` into the local `master`; set `BASE` and `INDEX_BASE` in `scripts/quest/webParity.mjs` and the
  `8d78c3d` in `tests/questVrText.test.ts` to the new commit; then run section 2's whole sprint-end check once.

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

## 16. Version 7: the rest of the run in four batches

Version 7, 19 December 2026. Claude and Codex Astra each planned it alone, then agreed on one; Astra and Fable
reviewed the result. This section is the newest: where it differs from sections 1, 2, 12 to 15 or `docs/vr-patches/NOTE-models.md`, it wins. It starts
at the first task that is not in the log (G1). Nothing before that is done again. The task texts and code notes in
sections 11 to 13 still stand, with the changes in 16.5.

**The idea.** Code task by task, as before: one commit and one Sonnet review each. Run the long browser checks four
times in all instead of at every sprint end, from a copy of the repo, while the next task is being written.

**Measured on this Mac, 19 December** (the code of sprint F with the two patches of step 0):

| Check | Before | Now |
| --- | --- | --- |
| `smoke.mjs --dist-test`, whole | 48 to 53 min | **20 to 22 min** with `--jobs 2`: the same 480 named checks |
| `smoke.mjs` on the dev server, whole | 50 min | **21 min** with `--jobs 2` |
| All unit tests | | 23 s |
| A whole gate (16.4) | about 70 min of parts by hand | **26 min** in one command |

The G to J code notes were written from reading the code. Nobody has built or run them, nor the changes in 16.5.

### 16.1 Older rules that change

| Older text | Now |
| --- | --- |
| Rule 2, "Never push" | One push, at the very end (step 11). **None before it**: every push to `master` puts the public website live. Tag, rebase and force stay forbidden |
| Rule 2, "in the order given" | The order of 16.3 |
| Rule 3, the flat apps do not change | Stands until gate 3 has passed. Then step 8 may change the flat web game's files that 16.8 names. `native-apple/`, Android and Windows stay closed |
| Rule 8, never make paid assets | As `NOTE-models.md` changed it (Meshy, through its script). Tatami on iDream is free and allowed too (16.7) |
| Section 2, "After each sprint" and "Browser checks by task" | 16.2 to 16.4 |
| Section 2, "Edit no file … while either runs" | Reviews, gates and the soak work in copies of their own. What you may do meanwhile is in 16.4 |
| Section 2, "Never pull, fetch into, or merge `origin/master`"; J4's "For the owner, after the run" | That merge is done (`8a42f20`). Step 11 fetches once. Leave J4's merge steps out of the owner's file |
| `NOTE-models.md`, "Don't add `src/assets/models/`" | Those files came with the merge. Read them there; never change them. Step 8 adds new files beside them |
| G2, "no extra texture reads beyond A0's" and "One film read" | 16.5, G2: the plaque still reads its film once; enamel, gum and cab paint get one read each |
| `AGENTS.md` rules on both editions and its Apple builds, for step 8 | The flat change is web only; log that the Apple app does not have it |

**Every hard limit stays:** no check weakened, skipped or removed; at most 120 calls, 400,000 triangles and 56 programs;
nothing compiled or uploaded in play; no memory made per frame; hand and head positions at most 1 s and never sent; no
request off the device beyond the songs; under 3 flashes a second. Never touch `.claude/worktrees/apple-models`,
`native-apple/`, `src/quest/assets/ride/`, `src/quest/assets/props/` or `FINALE_TIMES`.

### 16.2 Each task

1. Build it, with the tests it names and every note under it in sections 11 to 13 and 16.5.
2. Quick checks, about two minutes: `node scripts/i18n-extract.mjs --set vr`, `npx tsc --noEmit`,
   `npm run build:quest:test`, `npm run build:quest`, `npx vitest run`.
3. Only if the task adds a browser round: run that round now,
   `node scripts/quest/smoke.mjs --dist-test --only <round> --jobs 2`. The table in 16.3 says when the others run.
4. Commit. Then start the review in the background and begin the next task **at once**:
   `scripts/quest/sonnetQa.sh <task> <commit before the task> > /tmp/qa-<task>.log 2>&1 &`.
   It reviews a copy, so you may edit, build and commit meanwhile. At most two reviews at a time.
5. When it ends, check each finding in the code. Fix every real BLOCKER and MAJOR, and quick MINORs, as
   `VR <task> QA: …`. After a BLOCKER or MAJOR, review again from the same base; at most three rounds. Exit 2 means no
   review happened: run it once more, then log `QA NOT RUN` and name the task to the batch review.
6. Log line, as before. A step of 16.3 is done only when every review in it has ended and its findings are answered.

**A fix counts only when the check that failed has passed again.** In sprint F two checks failed, the glints were
blamed and changed, and the log said "fixed" without running them. They still failed: the cause was the brush boom.

**New browser rounds** go in as `await unit('<id>', …)` in both `runDev` and `runDistTest`; cab steps go into `CAB_STEPS`.
In the built run `--only` takes round ids, `cab` for all of the cab's, and a cab step by its own name (`street`, `haze`,
`life`); a name that picks nothing is an error. A new round runs in software until it has passed three times on the GPU
and once in software on one commit; then its id may join `GPU_ROUNDS`. Never move a round to make it pass.

### 16.3 The order

Both reviewers asked for this: the taught first city (H4) and the first view of each city (G6) come early, and the small
extras (G5, G7, I3) late. If the run stops after gate 2, the whole first visit is there.

"Rounds" are run once, after the step's last commit, with `scripts/quest/gate.sh rounds <list>`: in a copy with its own
build, so you can go on with the next task, its tests and builds included, unless the table says stop. They are an early
look, so a busy Mac does little harm: a round that fails is run again by itself, and the gate decides. `ending` exists on
the dev server alone: `node scripts/quest/smoke.mjs --only ending`. Minutes are estimates, except the measured checks.

| Step | Work | At its end | Beside it | Min |
| --- | --- | --- | --- | --- |
| 0 | The two patches, then **F-close** (16.5) | Rounds `hands,q3c,iwer`; log entry: sprint F closed | Start every order of 16.7 on iDream | 40 |
| 1 | **G1** | Rounds `vg1,citybudget,haze,life,street,prewarm`. Stop until they pass: the rest of G stands on this | Assets | 55 |
| 2 | **G6, G2, H4, G3, G4** | After G2: rounds `gum,paint,street,prewarm`. At the end: translate, then **gate 1** | Write H1 during the gate | 150 |
| 3 | **H1** | Rounds `flight,hands`, then `ending`. Stop until they pass | `sonnetQa.sh batch-1` | 45 |
| 4 | **H2** | Rounds `home,hands,iwer,prewarm,uikit`, then `gate.sh gate dist parity`. Stop until they pass: H2 changes how every round starts | Review | 85 |
| 5 | **H3, I1** | Translate, then **gate 2** | Write I2 during the gate | 80 |
| 6 | **I2, I3, G5, G7** | Rounds `home,vg5,g4,budget,prewarm,iwer` | `sonnetQa.sh batch-2` | 95 |
| 7 | **J1, J2, J3's code** | Translate, then **gate 3**: the flat game is still untouched here | Write J4 during the gate | 95 |
| 8 | **J3's hour** (`gate.sh long`), from a copy | 3,600 s or more, every lap clean | `sonnetQa.sh batch-3`, the **2D true-up** (16.8) and its review. When the hour has ended: frame times, then **J4** with its result | 65 |
| 9 | **Astra's QA** of the whole repo (16.9) | Its findings in a file | `gate.sh reference`: one browser, all software, nothing split | 55 |
| 10 | Fix what is real, each with a test | `sonnetQa.sh batch-4`; the hour again if 16.5's J3 says so | | 45 |
| 11 | Translate, `gate.sh final`, then push (16.10) | The website's own checks on GitHub pass | | 60 |

**Batch reviews** use the commit before the batch as base: batch-1 the one before G1, batch-2 the one before H1, batch-3
the one before I2, batch-4 the one before the true-up; name the last commit too when later work is already in:
`sonnetQa.sh batch-1 <base>..<last>`. They run tests, so they start when the gate has ended, beside the next task.

**Beside the hour** one build, one test run or one browser at a time is fine; no sweep. Time frames on the GPU only
after it has ended.

**Nothing is dropped unless the owner says so.** If they ask for a shorter run, leave out in this order, because players
lose least that way: J1, G7, I3, then the 2D true-up.

### 16.4 A gate

```
export PLAYWRIGHT_DIR=/Users/jab/stageforge-agents
scripts/quest/gate.sh gate
```

It copies HEAD to a folder of its own, builds there, and runs: unit tests on this Node and on Node 20; `--dist`; the dev
server's `ending` and `uikit`; the whole `--dist-test --jobs 2`; the web pages and `pagesCheck.mjs`;
`webParity.mjs`. It ends in `GATE PASS` or names what failed. Logs are in `reports/vr-gate/`.

- **While a gate runs** (`gate`, `final`, or parts of them) you may read, write code and write documents here. No `tsc`, unit tests, builds, browsers,
  reviews or commits until it ends: the rounds, and `--dist` too, fail on a busy Mac. iDream's work goes on.
- **Translate first** (section 2's Translate), and commit it, so the gate checks the final words.
- **Rounds that fail are run once more alone by the sweep itself.** The last line then says "passed only alone in
  software". The same round named there in two gates running is looked at, not waved through.
- **A failure.** Find the commit: in a worktree of each task's commit, run
  `smoke.mjs --dist-test --only <id> --jobs 2`. Fix it at HEAD as `VR batch-<n> QA: …`, pass that check, then run the
  failed part whole again, by the name the gate printed: `scripts/quest/gate.sh gate sweep`, `… gate dist`. Log both. The next gate runs everything.
- **`scripts/quest/smokeChecks.json`** holds the name of every check. One that stops running is a failure. The gate adds
  new names after a pass: commit the file with the log. A check's name never changes: add a new check beside it. If one
  really must go, take it out by hand with the reason in the commit message.
- **`--only` and `--rounds` print PARTIAL.** They never stand in for a gate.

### 16.5 Changes to the tasks

**F-close** (new, small; its own commit and review). The open findings of sprint F, as the log's sprint-F row lists
them, plus privacy and sprint D:
- `gestures.ts`: `FlossPull` zeroes its `startDist` and `startDir*` when it fires or is cancelled; the one-handed pull is
  measured relative to the head, with the same two-frame rule the strokes have since step 0's first patch; the
  one-handed Full speed and a gap offer cannot both take the same squeeze; the start values still in the code move to
  `tuning.ts`; the glints' `dirtyBins` start index moves on past slot 16.
- **Rule 6.** `HandTrail` keeps old numbers in its arrays after a sample expires or `clear()` is called: zero the slot in
  `prune` and the arrays in `clear` (only when there is something to clear). `grabStick.ts` keeps the place where a grip
  began for as long as it is held: keep the stick's angle instead, or refresh the place so nothing is older than 1 s.
  `hands.ts` keeps the joints, the fingertip places and the filters of a hand that was lost: zero them once it has been
  gone for `handLostLetGoSec`, also when the player has changed to controllers. One finger can go unseen while the hand is
tracked: zero its kept place and filter after 1 s too. Test all of it by reading the arrays.

- **From sprint D's review**, which had never run (Claude ran it on 19 December: PASS, 0 BLOCKER, 0 MAJOR; log that too).
  Check both, then fix: a card jumps between 0.65 m and 1.56 m each time hand tracking flickers (`handsActiveIn` in
  `main.ts`), so wait a moment before leaving reach; `OverlayCard.hitTest` makes a new object every frame while a card is
  open, so return the scratch one. Also show in a test that holding B for the one-handed pause does not close the pause
  card it opens.

**G1.** Adds one program (`quest-cab-city`). Do it alone, with ownership, cancelling, fallback, context loss and ten city
changes in its tests, before any later task. Two notes there are wrong:
- *Hiding does not save a program.* three.js compiles hidden meshes too. When a city is attached, take the drawn blocks'
  batch out of the scene before the prewarm, and put it back only for the fallback.
- *Do not add `'quest-cab-city'` to `G2_PROGRAM_MATERIALS`.* That list is part of a check's name. Add a check of its own.

**G6** comes right after G1. New browser rounds written later then meet the final starting headings.

**G2, with Tatami's relief** (tiles from 16.7). Order: thin, crack, lift and wet first, as written; relief second.
- *Street.* The plaque branch and its single `textureGrad(uQuestFilm…)` stay exactly as they are; its `qfHeight` drives
  cracks and lift. Clean enamel gets one read of `uQuestEnamelRelief` in the existing 'fine normal' block, on near,
  level ground only, not in the museum look. Work out the gradients before the branch and use `textureGrad`. Add its own
  count to `tests/questStreet.test.ts`; the film's count stays 1.
- *Gum.* In `gumShader.ts`, one wall-projected read of `uQuestGumRelief` replaces the near fold's low `gnoise`; the noise
  stays as the fallback when the tile did not load. The three stipple reads, the far skip and the glint fade stay.
- *Cab paint.* In `patchMatcap`: pass the object-space position from the vertex shader, taken before any instance
  transform; pick one plane by the larger part of the object normal; read `uQuestCabRelief` once; tilt the view-space
  normal **after** `#include <normal_fragment_maps>` and before the matcap is looked up. `MATCAP_ANCHOR` is too late for
  that. No `normalMap`, no new UVs (the livery has them), the same patched source on every paint material, and one new
  cache key in place of `quest-cab-paint-1`. A uniform strength, 0 for the calibration pictures and gloves, keeps it one
  program family. *Start values:* tile 0.12 m, strength 0.35 on gloss, 0.5 on satin, 0.6 on rubber;
  enamel 0.5 tiles a unit at 0.5, gum 0.6 at 0.5. All in `tuning.ts`.
- *All three.* 512 × 512, linear, repeating, mipmapped, under 60 KB each, in `src/quest/assets/street/` with their names
  in `allowedFiles.mjs`, loaded and uploaded before the prewarm ends. Name the cab's tile in `main.ts`'s list of prewarm
  textures: `prewarm.ts` cannot see a texture that only `onBeforeCompile` knows. Dispose each once. Offline they come
  from the cache like the rest.
- *Done when* programs are the same as before G2, calls the same, 0 uploads after the prewarm, the same spot looks
  better with relief than without in two cities and in the cab (pictures kept), and a tile that fails to load leaves
  today's look.

**G3.** `mouthModels.ts` tells enamel from gum by `vTint.g > 0.5`. Multiply the new darkening in **after** that test, or
dark teeth turn into gum.

**G4.** As `NOTE-models.md` section 3: the germ model replaces the plain balls and the drawn eyes. One normal-mapped,
instanced program serves both germ copies, sugar and colonies: one new program in all. The rim, the blink and the
stunned look are inputs of that program.

**H1 also: bare hands in a flight** (about 25 minutes). A pinch starts the flight, but Skip and Still views answer only
to controllers: in `main.ts`, `bHeld` and `xHeld` have no hand beside them. Make the two words on the plaque targets
that a hand can point at and pinch (the plaque is 2.4 m away, too far to touch). Only a pinch that began after the plaque appeared counts, so the launch pinch
cannot skip. Test in `hands`: start, Still views and Skip with no controller.

**H4 also: the hands' own words** (10 minutes). `controlLabels.ts` knows only controllers, so a player with bare hands is
told to press A to zip. Give it the input type, and say "Quick pinch" for hands, everywhere `activeControlNames` is
used. Test that the words change when the input does.

**G5.** The seal's light uses G1's own `step` and `district`. No new program.

**H2.** Pins use the instanced basic material the table's particles have; cards use `WorldPanel`'s. The release check
(`--dist`) must go in once the player's way, with no test hook: IWER from the outside, Enter VR, Home, a city, back to
Home. The prologue does not exist yet: H3 adds it and its Skip to that check. Three additions, about 55 minutes:
- *Bare hands outside the cab.* The wrist panel and the dash buttons work only in the cab (`inCab` in `main.ts`), so at
  the table, where Reduce Motion starts, bare hands have no Pause and no way back. Give the table Pause and Back to the
  cab as two `WorldPanel` buttons, shown while hands are in use. Test both in `hands`.
- *Pins far enough apart.* New Orleans and Houston are 2.6 cm apart on a 0.32 m globe, inside one hit radius. Station
  Aurora is in orbit: show it as a small station above the globe. Test that every target is at least 7 cm from the next.
- *Reach.* A comfort setting, Normal or Near. Near brings cards, globe and crystal to 0.5 m for shorter arms or a tight
  seat (`cardReachM` is 0.65). The dash does not move; its buttons are on the wrist panel too.

Log the script size of `build:quest` for H1, H2 and H3 each.

**H3** also extends H2's release check: the first Enter VR opens the prologue, Skip leads Home.

**H3, I1, H4.** Samples and shelf stars use the cab's satin paint; the ghost glove uses D4's see-through glove material.
No new programs.

**I2.** Move the test bot first, in its own commit, and see `tests/questCityRoutes.test.ts` pass unchanged.

**J2.** The gesture test also reads `HandTrail`'s arrays after a second without pushes, and `grabStick.ts`'s kept values.

**J3.** Round id `long`, added with `await askedUnit('long', …)` in `runDistTest` only, so that no whole run makes it. The
runner gives it the GPU and 110 minutes and fails it under 3,600 s. Run **one lap first** by itself
(a `LONG_LAPS=1` setting read by the round): `QuestStage.unmount()` frees materials, so program ids may change for good
reasons, and that must be settled before the hour. Compare program names and counts, not ids, if so, and say it in the
log. Then `scripts/quest/gate.sh long`. **Run the hour again** if any commit after it changes: mounting, disposal,
loading or cancelling; geometry, materials, textures, shaders, the prewarm or pools; sounds, listeners or timers; VR
session, rig or input lifetimes; shared code, build settings or assets those use; or the round itself. Documents, tests
of other things and flat-only files need no second hour. If unsure, run it.

**J4.** Without its "For the owner, after the run" merge. Write it during gate 3 and commit it after J3.

### 16.6 Shader programs: 52 of 56 today

| Task | New | Because |
| --- | --- | --- |
| G1 | 1 | The buildings. The drawn blocks stay as the fallback and do not compile beside them |
| G4 | 1 | One program for germs, sugar and colonies |
| G2, G3, G5, G6, H1 to H4, I1 to I3, J1 | 0 | They change shaders that exist, or reuse materials named in 16.5 |
| **Planned** | **54** | Two to spare |

Log `drawBudget.programs` after every task that touches a material. At 55, stop and find what can be shared before going
on. A material counts as shared only if three.js gives it the same key: instancing, vertex colours, maps, transparency
and fog all change the key.

### 16.7 Assets: order them all in step 0

They are made on iDream (`ssh jeffr@10.55.0.1`) while you code, so no task waits for one. If something is not ready when
its task comes, build the task with a plain stand-in and swap it before the next gate.

| For | What | Made with | Size |
| --- | --- | --- | --- |
| G2 | `enamel_relief`, `gum_relief`, `cab_relief` tiles | Tatami, free | 512 px, under 60 KB each |
| G4 | `vr_germ_light`, `vr_sugar_light`, `vr_colony_light` with 512 maps | Blender, from the originals in `meshy-raw-2026-12-17`, free | 900, 600, 500 triangles |
| H2 | `vr_home_window`, `vr_home_bench`, `vr_home_lamp`, `vr_home_plant` | Meshy 7.5, 4 × 30 credits | 30,000 together with the shelf |
| H3 | `vr_sample_gold`, `vr_sample_iron`, `vr_sample_quartz` | Meshy 7.5, 3 × 30 | 3,000 each |
| I1 | `vr_trophy_shelf` | Meshy 7.5, 30 | in H2's 30,000 |
| True-up | `toothbrush`, `floss_pick` for Brush-Along in the flat game | Meshy 7.5, 2 × 30 | 5,000 each |

- **Meshy:** `NOTE-models.md` section 2 word for word: its script only, never the key, originals to a new dated folder on
  iDream at once, checksums checked before anything is deleted here, each model logged with its task number, credits and
  pictures. The ten models come to 300 credits. A second try for each still leaves about 1,900. Stop and tell the owner
  under 150. Keep none that does not clearly win.
  Start it with `zsh /Users/jab/stageforge-agents/meshy-pilot/scripts/meshy-prop.sh <id> 0`; the file is not executable.
- **Converting.** The command line of `convertProps.mjs` knows only the old props and writes into
  `src/quest/assets/props/`, which is closed. Use its exported `convert()` and `webpOf()`, as for the `vr_cab_*` files,
  and write to `src/quest/assets/vr/` (the true-up's to `src/assets/models/props/`).
- **Normal pictures.** No script makes them yet: `finish_prop.py` bakes colour only. Write one small Blender script,
  `scripts/quest/bakeNormals.py`: Cycles, bake type NORMAL in tangent space, from the original onto the light copy, a
  small cage, 512 pixels, no colour space. Try it on the germ first and hold it beside `germ_normal.webp`: if bumps look
  like dents, the green channel is upside down.
- **Tatami:** `scripts/quest/relief/relief.sh <picture> <name>` does all of it in about two minutes a tile: it
  sends the picture to iDream, runs Tatami, packs tilt and height as `plaque_film.webp` is packed, and writes
  `assets-src/vr/street/<name>.png` and `src/quest/assets/street/<name>.webp`. Tried on 19 December with
  `plaque_reference.jpg`: it gives the shipped plaque tile again. Make each reference picture first with your image tool:
  1024 × 1024, seen straight from above, even light, no shadow from one side, no text, nothing in the middle that the eye
  would see repeat. *Enamel:* smooth pearl with fine ripples along one direction and a few shallow pits. *Gum:* wet pink
  with soft orange-peel dimples. *Cab:* sprayed toy paint with fine orange peel and a few hairline scratches. The script
  prints how well the tile meets itself ("seams": under 1.5 is clean) and that tilt and height agree (red near −0.9, green
  near +0.9; other signs mean the shader's signs must be turned). Look at each tile laid 3 × 3 before using it.
- Add every file kept to `docs/vr-assets.md` with its source and licence. Files of the Quest edition also go into
  `allowedFiles.mjs`; files of the flat game alone do not.

### 16.8 The 2D true-up (step 8, after gate 3 has passed)

The flat **web** game gets the new relief and the missing models. Its rules, scores, text, saves and Sync Codes do not
change.

**What is missing there** (checked on 19 December): HYDRA-1, the germs, sugar, colonies, cities and street props are
already Meshy models. The **toothbrush and the floss pick of Brush-Along** are still boxes and capsules
(`src/engine/render/PacerPropRig.ts`), and the enamel and gums have no relief.

1. **Toothbrush and floss pick.** Two Meshy models in the toy style of the others, up to 5,000 triangles each, with a 1024
   colour and a 512 normal picture, as `.mlp` and `.webp` in `src/assets/models/props/`, loaded as `SpriteModels` loads its
   own. They fill the boxes of the drawn parts: the same axes (brush: bristles down −Y, handle along +Z; floss: strand along
   X, +Y out of the gap), the bristles' lower edge and the strand exactly where they are now, the same scales. `update`,
   the poses, `contactWorldPos` and `cameraContactLocal` do not change; `tests/pacerProps.test.ts` passes as it is. The
   bristles stay a separate part or a vertex colour, so they read as bristles close up.
2. **Relief on enamel and gums.** The two G2 tiles, copied into `src/assets/models/relief/`. The text of
   `EnamelBiophysicsMaterial.ts` belongs to both editions and VR patches it by its exact lines, so leave it alone. The same holds for every file both editions use. Put the
   two reads in as edits of the same kind as `STAGE_SURFACE_EDITS` in `stageSurface.ts`, which makes the flat stage's own
   text and falls back to the shared one when a line is not found. The gums have a shader of their own, in
   `CartridgeMeshBuilder.ts`, which VR patches too (`gumShader.ts`): leave that text alone as well, and make the flat stage's gum text from it with
   edits of the same kind, applied where `SceneManager` applies the others. Two reads at most, on near ground only, none on the low
   quality level (`uDetail` 0). The big mouth of Brush-Along gets the same only if it clearly looks better.
3. **Both** load after the stage shows, never hold up a start, and leave today's look if a file fails or on the low level.
   New files together at most 1.5 MB. They go through the precache as the other models do.
4. **Show it.** Pictures before and after, side by side, in the real view: all five cities, Brush-Along on upper and lower
   teeth, floss, phone and wide window. What does not clearly win is not used.
5. **Checks.** Unit tests; `npm run build`; `npm run build:pages` and `pagesCheck.mjs`; the flat
   game's own browser look at 390 × 844 and 1280 × 800 with no console error. No script
   does that yet: write `scripts/web-models/trueupShots.mjs` with Playwright for the pictures of point 4, the console and, once
   the hour has ended, the frame time on this Mac's GPU before and after. Over 1 ms slower: make it lighter.
6. **The VR edition must not change,** or the hour has to run again. Proof: `npm run build:quest` just
   before the first edit and again just before the commit (the same HEAD, so the same revision stamp) gives the same file
   names in `dist-quest/assets/`, which carry their hashes.
7. **Parity starts again here.** In a commit after the true-up's, set `BASE` and `INDEX_BASE` in `webParity.mjs` to the
   true-up's commit and empty no list. The log says: "before <hash>: the flat game was unchanged since 992085f (gate 3);
   the true-up is the one intended change". If step 10 has to change the flat game too, set them again the same way.
   `tests/questVrText.test.ts` keeps its 992085f: the words have not changed.

### 16.9 Astra's QA and the fixes (steps 9 and 10)

`docs/vr-patches/APPLY-V7.md` has the command and the question. Astra reads a copy, changes nothing, and returns
findings with the exact fix for each. For every finding: check it in the code; if it is real, fix it with a test that
fails without the fix; if not, answer it in the log with file and line. BLOCKER and MAJOR must all be closed. Then send
Astra the fixes alone, once, and close what it still holds against them.

### 16.10 The push (step 11)

Only after `GATE PASS: final`. After the gate only the log and `smokeChecks.json` may change:
`git diff --name-only <gate commit>..HEAD` names nothing but `docs/vr-build-log.md` and `scripts/quest/smokeChecks.json`.

1. `git status` is clean; no `mouthlife-*` worktree is left over; `git log origin/master..HEAD` shows only this run's
   commits; `git diff --stat origin/master..HEAD` names no closed folder, key or file over 5 MB.
2. `git fetch origin master`, then `git merge-base --is-ancestor origin/master HEAD`. If that fails, someone has pushed:
   `git merge origin/master` (never rebase), then the final gate again.
3. `git push origin master`. One branch, one push, no force.
4. `git ls-remote origin master` equals HEAD. Then watch the website's run:
   `gh run watch --exit-status "$(gh run list --workflow deploy-pages.yml --commit "$(git rev-parse HEAD)" --limit 1 --json databaseId --jq '.[0].databaseId')"`
   (it takes a few seconds to appear).
   If it fails, the site keeps its old version. Fix only what failed, run the final gate again and push that once. If it
   fails again, stop and tell the owner.
5. Delete nothing on GitHub. Send nothing to any store.

### 16.11 What version 7 gives up, and what it does not

| Before | Now | Given up |
| --- | --- | --- |
| Each task's browser groups | The rounds in 16.3, once per step | A break shows up to five tasks later; `--only` on each commit finds it |
| A sprint-end sweep for G, H, I and J, plus a full dev run | Four gates, a final dev run, one unsplit reference run | Nothing: every check runs at every gate |
| All software, one browser | The GPU for 24 of the 38 rounds, which give the same answers there; software for the rest | Small differences between a Mac GPU and software are caught by the reference run in step 9 |
| Coding stops during reviews and sweeps | It goes on, from copies | A fix may land one commit later |

**Time.** 18 tasks at the pace sprints D to F really had (15 to 25 minutes, more for G1, H2, H3 and I2), four gates, the
hour, the QA and the fixes add up to **about 14 hours**, 90 minutes of them for the
additions in 16.5. Eleven is possible if the reviews send little back. Six is not, with one coder and every check kept.

### 16.12 To resume after a stop

As section 2 says, with these additions: the log says which step of 16.3 you are in; a gate, soak or review that was
running counts as not run; remove left-over `mouthlife-qa-*`, `mouthlife-gate-*` and `mouthlife-parity-*` worktrees with
`git worktree remove --force`, never `apple-models`. At each step's end, write `VR log: step <n>` with the gate's last
line, so the next run can start from it.
