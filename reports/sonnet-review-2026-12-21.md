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

## VR findings handed to the coder

Fourteen items: germ detail flags keyed by position, haptic pulses not drained when hands and controllers are both listed, the one-handed Full latch after a floss pull, B/Y held into the flight skipping at once, `flossStepCommand` dropping `brushSpeed`, a one-hand pull when the other hand loses tracking, hero badge / status pill / slot label boxes too small for translated text, comfort toggle labels reset at startup, Korean and CJK line breaking, numbers always formatted as en-US, the offline worker's navigate cache mode, `rushSaveWriteFailed` not cleared by Erase, a stale `state.lastError`, and controller presence after the headset wakes. Their status is in the commit that lands them.

## Checks run

- `npm test`: 243 files, 5,535 passed, 1 skipped. One earlier run showed a single failure that was not identified and did not come back in the three clean runs that followed; VR builds were running on the same machine at the time.
- `swift test`: 787 passed. `npx tsc --noEmit`: clean. Windows tests: 59 passed, 1 skipped (on the build PC).
- iPad simulator (Debug): Toronto stage and its ending drew correctly, with and without Less Camera Motion.
- Android bundle check: versionCode 16 (1.2.0), revision `dfe51a42`, 108 web files match.
- Apple Release archives for iOS and macOS built and uploaded (1.2.0, build 23).
