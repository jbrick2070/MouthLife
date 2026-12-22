# Sonnet review before the 1.2.0 store updates (2026-12-21)

Seven Sonnet reviewers read the code that changed since the last store builds (Apple 1.1.3 from `d57456c3`, Android 15 from `c43cbb4`, Windows 1.0.5.0 from `a70fc0e`), each on one area: the flat web game with Windows, Apple rendering, Apple core and screens, and four parts of the VR edition. They only read. Each finding was then checked against the code before anything was changed.

**No reviewer found a blocker.** Five fixes went into the store builds (`ba2da6dc`). The VR fixes are tracked separately because VR ships on the website, not in a store.

## Fixed in the store builds

| Area | What was wrong | Fix |
| --- | --- | --- |
| Flat web (Android, Windows) | The ending's stardust was warmed up on a 1x1 target, but Three.js builds a different program for the canvas, so the show's first frame could stall. | `FinaleStardustGpu.smokeTest` now compiles the canvas program too. |
| Apple | A damaged model kit file could name a mesh outside the file and crash the decoder. | `ModelFile.decodeKit` refuses such tables (`.badTable`), with a test. |
| Apple | Street lamp bulbs wrote their brightness every frame, even when it had stopped changing, and could stall just short of the target. | `CitySkylineBuilder` snaps to the target and writes only on a real change. |
| Apple | Building a merged city model made a throwaway array per vertex. | `CityModelLibrary.mergedGeometry` appends directly. |
| Apple | An ending replayed from Home kept about 26 MB of city models loaded. | `AppCoordinator.finishFinale` unloads them. |

Also added: a fast path when a model picture is already plain RGBA (`ModelPicture.straightRGBA`), with a test that padded and unpadded rows read the same.

## Checked and left alone

- **Reduce Motion ending** (Apple): the reviewer thought the flight city could show through. A simulator run with Less Camera Motion on showed a clean skyline.
- **VR finale song pause**: matches the flat game on purpose.
- **Windows offline launch uses up the day's store-version check**: documented design.

## Not fixed (low risk, open)

| Area | Finding | Why it waited |
| --- | --- | --- |
| Apple | `CityModelLibrary.load` holds its lock while decoding, so leaving a stage while another city's ending loads could block the main thread briefly. | Needs a careful change to loading; no report of it happening. |
| Apple | Entering a stage loads its models on the main thread; a pre-warm would be smoother. | Optimization, not a bug. |
| Apple | The plaque noise repeats every 50 cells across (`EnamelShaders.swift`). | Low confidence, and a fix changes the look. |
| Apple | `CosmicIntroView.reportFreeArea` may keep a stale free area mid-rotation. | Low confidence, cosmetic. |
| Flat web | The pacer's brush or floss model is tried once more only after a failed load. | Cosmetic. |
| VR | A pinch whose hand source vanishes without `selectend` stays held (Vision Pro). | Needs a Vision Pro to prove; browsers that follow the spec send `selectend`. |
| VR | The victory footer names "Stick" and "A" in English. | Needs a new translated string in nine languages. |
| VR | Placed-sound pool can click when it evicts; listener is written every frame; card redraw keys and the contrast search could be cached. | Small optimizations. |
| VR | Erase with a failed mount can leave the old run attached; a repeating frame error is not shown in the headset. | Low likelihood; design questions. |

## VR fixes (on master after the store builds)

Thirteen of the fourteen VR findings are fixed, each with a test that failed before its fix:

- **Input:** a look-and-pinch release pulse can no longer go stale and fire later (it is dropped on frames that list a controller or tracked hand); one-handed Full speed survives a floss pull; a B/Y press held from city play no longer skips the flight; `flossStepCommand` keeps `brushSpeed`; a one-hand pull cannot start from a hand that was already closed when the other lost tracking.
- **Germ models:** a germ's near/far flag follows its id when the list closes up.
- **Launch page:** the offline worker asks for the page past the browser cache; Erase clears the "could not save" note; only a failed start keeps its error on the status line; startup sets every control's text.
- **Card text:** Korean wraps at spaces, small kana and closing punctuation never start a line, Victory numbers are grouped as the VR language groups them.
- **Card layout:** a new test draws the four cards in ten languages at three text sizes and checks every text against the box the card really draws it in. The old layout had 211 misfits in 13 boxes, some in English ("CITY 2 • NEW ORLEANS", "Rescue Mode"). Boxes that can wrap are now two lines high; the test finds none. The gate's real-font check (`scripts/quest/smoke.mjs`) now uses the same drawn sizes.

Not done: reading controller presence again when the headset wakes (the code has no stale state if the browser sends `inputsourceschange` as the standard requires; without a headset the extra read cannot be shown to help).

Still open from this work:

| Finding | Why it waited |
| --- | --- |
| The New Orleans field note's "Gumline • Teeth #21–#28 (FDI 34–44)" line is English in every language. | Needs translation. |
| Nine long words still break mid-word inside their boxes ("Rettungsm/odus", "Impecca/ble", "LA NOUVE/LLE-ORLÉANS" and others), because the fitter prefers a larger size with a broken word over a smaller size without. | Needs a change to the fitter or shorter translations. |
| A hand that reappears already closed, with neither hand tracked before, counts as a fresh close. | Edge case; needs a headset to judge. |
| Card fit is proven with the test's stand-in font measure and the gate's browser fonts, not a headset's fonts. | Needs the headset. |

A second Sonnet reviewer then read the VR fixes themselves and found no blocker or major bug. One finding was fixed: the Victory card built a number formatter up to five times on every frame of its count-up; it now keeps one per language. Left as they are:

| Finding | Why it waited |
| --- | --- |
| French groups thousands with a narrow no-break space, which the wrapper treats as a place to break. | Numbers are fitted on one line first, so a break there is unlikely; whether the headset font draws that space needs the headset. |
| The offline worker's copied page request no longer says it is a document request. | GitHub Pages ignores those headers; only a different host could care. |
| In one-handed play the cab now stays at Full speed during a floss pull if Full is latched on. | Intended by the fix, but it is a change in behaviour to try on the headset. |
| The tests for four launch-page fixes (one-handed wiring, Erase, the status line, startup text) check the source text, not behaviour. | `main.ts` cannot be run in a unit test; the gate covers the page itself. |

## Checks run

- `npm test`: 243 files, 5,535 passed, 1 skipped. One earlier run showed a single failure that was not identified at the time. The VR gate later caught it under Node 20: `tests/questCockpitSound.test.ts` counted audio nodes across a call that pops a bubble sound at random in 3 calls of 60, so it failed about one run in twenty ("expected 39 to be 35"). Forcing the random value low reproduces it every time; the test now holds it high for the count.
- `swift test`: 787 passed. `npx tsc --noEmit`: clean. Windows tests: 59 passed, 1 skipped (on the build PC).
- iPad simulator (Debug): Toronto stage and its ending drew correctly, with and without Less Camera Motion.
- Android bundle check: versionCode 16 (1.2.0), revision `dfe51a42`, 108 web files match.
- Apple Release archives for iOS and macOS built and uploaded (1.2.0, build 23).
- VR gate on `db5c50ac`: builds, unit tests, the 50 published-build checks, the real-font card text check, the 623-check sweep and the website checks passed. Its two failures were the flaky test above and the web-parity baseline, which predated the stardust fix; the baseline now sits at `dfe51a42`, the commit the store builds were made from.
