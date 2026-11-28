# AGENTS.md — MouthLife AI Handoff & Engineering Guide

Welcome! This repository contains **MouthLife**, with active development focused on the **100% Native Apple 120Hz ProMotion App** in [`native-apple/`](native-apple/README.md).

## 1. Which Directory Should You Edit?

- **`native-apple/` (Primary Active Target — iOS / iPadOS / macOS):**
  - Pure Swift 6 + Metal + SceneKit + `AVAudioEngine` + `AVSpeechSynthesizer` + `CoreMotion` + `CoreHaptics` + `SwiftUI`.
  - **Strict Rule:** Keep `native-apple/` **100% native** — never introduce `WKWebView`, Capacitor, or JS bridges into the Apple app.
- **`src/` & `tests/` (Web / Offline PWA Reference Edition):**
  - TypeScript + Vite 6 + Three.js `r174`. Shares identical biophysics constants and byte-compatible `ML2:` Base64URL Sync Codes with `native-apple/`.

## 2. Key Architectural Invariants (`native-apple/`)

1. **Hands-Free Bathroom Mirror Priority (`BrushAlongView` & `BrushCoachSystem`):**
   - Once **2-Min Brush** starts, each stage of the 3-stage ritual (`2:00` Brushing `+50 F⁻` → `0:45` 3D Y-Bow Floss Pick `+25 F⁻` → `1:00` Fluoride Rinse `+25 F⁻` = `+100 F⁻`) must run **100% hands-free and eyes-optional** when the phone sits untouched on the bathroom counter.
   - **Floss and rinse each start with a tap** (owner's decision, 2026-11-24): when a stage ends, the clock waits on a Start card ("Start Flossing" / "Start Rinse", plus Skip), because people need time to put the brush down and may not have floss or mouthwash at hand. Time the phone spent locked past a stage's end is dropped, not carried into the next stage. A Start card left up for `brushAlongStageWaitSec` (10 min) finishes the brush with what was done, dated when the last stage ended. Same on the phone, the Apple Watch (`WatchRitual.awaitingStart`) and the web (`BRUSH_ALONG_STAGE_WAIT_SEC`).
   - **Apple Health is asked for, never assumed:** before the first brush's timer starts (for a first brush on the watch, on Home when it arrives) the app asks once with a plain popup, "Save brushes to Apple Health?" (Yes / Not now, no grown-up math question; Yes brings up Apple's own Health permission sheet). If something else is up on Home then, it shows once Home is clear. While Health is off, a small red heart on the brush screen offers the same popup, only when tapped (tapping pauses a running brush). Never on Home's own screen or in the game. Settings keeps the switch.
   - **Keep the voice minimal:** this is a daily ritual, so the coach speaks only a quadrant number (`One`–`Four`) and one word per stage change (`Floss`, `Rinse`, `Done`). Earcons and the screen carry all technique detail; do not add spoken sentences.
   - Gyroscope interactions (`MotionTiltMonitor` + `GyroSloshSim`) auto-detect counter (`isHandheld == false`) vs. picked-up handheld tilt (`isHandheld == true`) and must always remain additive enhancements that honor `UIAccessibility.isReduceMotionEnabled`.
2. **Bathroom Mirror Spatial Alignment (Never Flip Left/Right!):**
   - Both the 2D `MirrorArchCompassView` and the 3D pacer camera match looking into a bathroom mirror: **Screen-Left = Patient Left (`Q2` Upper-Left, `Q3` Lower-Left)** and **Screen-Right = Patient Right (`Q1` Upper-Right, `Q4` Lower-Right)**.
3. **120Hz Zero-Allocation Render & Audio Discipline:**
   - Avoid per-frame heap allocations inside `MouthLifeSceneController.renderer(_:updateAtTime:)` (`120Hz`) and `RealtimeSynthKernel` (`AVAudioSourceNode` real-time audio thread).
   - Keep Metal uniform updates guarded by shadow-state checks in `EnamelShaders.swift` (`EnamelUniformShadow`), and preserve the packed `float4x4 waveMatrix` slot conventions documented in [`native-apple/README.md`](native-apple/README.md).
   - The render thread never asks a system media object for anything (`AVAudioPlayer`'s `currentTime`, `volume`, `isPlaying`): those getters can wait on decoding, and doing so every frame caused eight ~50 ms pauses every 10 s in the cities (owner's iPhone 16 Pro, 28 November). The music deck keeps its own `SongClock` for the visuals, updated wherever it plays, pauses or changes a song; locks shared with the render thread are only ever tried there, never waited on.
4. **Non-Punitive Design & 100% On-Device Privacy:**
   - Zero streak-loss shaming, `90-day` Saliva Stasis floor (`>= 45%` smoothness, zero offline shield damage), non-punitive `50%` Ca(OH)₂ Pulp Rescue timeout stabilization, `NSPrivacyTracking = false` in `PrivacyInfo.xcprivacy`, and external Safari-only links for `SmileOnU.org` and the further charities in `CharityInfo.moreCharities` (`CharityInfo.swift`; verify every link on the charity's own site before adding one). The owner chose to ship with no maker contact details: do not add an email address, a `mailto:` link or a feedback form to either edition. One exception, outside the app: a Google Play listing's required developer contact email is the owner's own, typed by the owner in Play Console; never write it in the repo, in either edition or in prompts to other AIs (`docs/android-plan.md`).

5. **City Skylines Are Drawn Once, for Both Editions:**
   - Each stage's skyline is a small text drawing in `src/config/skylines/<hostId>.txt` (format documented in `src/config/citySkylineGeometry.ts`). The web reads it directly; the native app reads the generated `CitySkylineArt.swift`. After editing a drawing run `npx vite-node scripts/skyline-native.ts --write`, then the tests on both sides (they compare piece counts and checksums across editions).
   - Capital-letter shapes are scenery; lower-case shapes are lights, which follow the clean ratio of the district in front of them: skies (`g`) brighten smoothly, everything else switches on in four steps and goes to full when the district is sealed. Keep every district supplied with lights, and keep colours readable against the red gum and against that city's sky.
   - Motion (`~slide`, `~spin`, `~sway`, `~blink`) is decoration only: slow, small, never near the play field, and always at rest under Reduce Motion. Both editions compute it from the same `motionState` function; do not animate skyline pieces any other way.
   - Draw real places accurately (a second-pass review caught 1970s towers in "1940 Chicago", a sideways Ghana flag and the wrong bridge for New Orleans). Check a landmark's shape and date before adding it.
6. **One Sign for the Main Menu:**
   - Any button that returns to the Hub is the bright white pill with a house (`.btn-home` + `HOME_ICON_SVG` on web, `MLHomeButtonStyle` + `house.fill` on native). Do not style anything else that way.
7. **Every City Ends With the Same Finale, and Both Editions Play It Identically:**
   - Sealing a city's last zone plays its finale before the score (hush → rise → wave of light → blaze → show → the city's sign in sparks → the prize → the Golden Molar → the climb → liftoff, exactly **30 s**, Skip after 1.5 s); sealing the fifth city for the first time also plays the ending (molar assembles, credits roll through the five cities, gold in every city earns the winking-molar surprise, then the Golden Molar's long hug, 18 s from its face to the end; exactly **72 s**, with its recorded song written to the first **60 s** and the game's own music-box lullaby under the rest). Keep the beats the same in every city: players should learn the rhythm.
   - The climb shows how far up the mountain the campaign is (a ledge per city, the molar on the peak, "2 more to the top", the next city); its music hangs unresolved until the city that completes the set reaches the summit. Do not change the 30 s / 60 s song lengths (72 s for the whole ending) or the cue times casually: the owner composes finale songs to them (cue sheet in `docs/music/README.md`; the music folder itself holds only audio, because the app ships everything in it). A song in the music folder (`finale_<city>`, `finale_ending`) replaces the score's instruments; its effects still play, and so does the ending's lullaby from 60 s, where the ending's song must stop (`endingNotePlaysOverSong`). Once a show's song finishes, the game's own music stays silent until the show ends, in both editions.
   - All timing, positions, brightness and notes are pure functions in `src/config/cityFinale.ts` with a Swift twin in `CityFinale.swift`; the generator embeds a checksum of the whole show and the Swift tests compare it. Change both files together, run the generator, then both test suites. A city's sign (`@emblem`) and show settings (`@finale`: voice, show, host side, bursts) live in its drawing file.
   - The finale is filmed in 3D: `src/config/finale3d.ts` (Swift twin `Finale3D.swift`, checksum `expectedFinale3D`) lifts the 2D timeline into a world (camera path, 3D sparks that split, each city's fractal sign, the molar's crown and roots, the crystal-column mountain). The renderers are `src/engine/render/FinaleStage3D.ts` (Three.js, under the 2D canvas, which keeps only the host, the face and the fades; it falls back to the 2D show without WebGL) and `native-apple/MouthLifeApp/Render/CityFinaleScene.swift` (SceneKit; the sparks are projected into the 2D layer through `FinaleLens`). Change the 3D maths in both files and regenerate, as for the timeline.
   - The Golden Molar has five cusps, one per campaign city, finished pearl / silver / gold by the city's best grade (from the save; nothing new is stored, so Sync Codes are unchanged). It sits in the Home header on wide screens and floats beside the ? on phones; never let it widen the header past the screen.
   - Reduce Motion keeps every beat but fades instead of flying, sweeping or bursting.
8. **Apple Watch: Every Frame Shows Its Own Moment (lesson learned on the wrist, 2026-11-19):**
   - With the wrist down (Always On), watchOS renders the coming `TimelineView` frames ahead of time and plays them back once a second. A face built from live state, rather than from `context.date`, shows the same frame over and over and looks frozen, even though the app is still running. The brush, clock and countdown stopped exactly like that until the face drew `WatchController.ritual(at: context.date)` (`WatchRitual.projected(by:)`).
   - Keep every time-based watch view a function of the frame's date. Keep Always On guiding: the brush and the floss pick step once a second as outlines, with no glides or pops.
   - Find watch runtime problems with the on-watch diary (`MouthLifeWatch/WatchLog.swift`, written by Debug builds only, so run the watch app from Xcode; copy it to the Mac with `xcrun devicectl device copy from ... --domain-type appDataContainer`), not by guessing. `xcrun devicectl device capture screenshot` shows the watch's screen.
   - The plan and decisions for the watch faces are in [`docs/watch-face-plan.md`](docs/watch-face-plan.md).

9. **A City Is Written Once, for Both Editions:**
   - A stage (size, start, start heading, zones, walls, floss gaps, helper spots, colours) lives in `src/worlds/<name>Cartridge.ts`. `WorldCartridges.swift` is **generated** from them by `npx vite-node scripts/cartridge-native.ts --write`; never edit it by hand (`tests/cartridgeNative.test.ts` fails when it is stale).
   - Each city has its own shape: Toronto runs west to east (and stays as it is: it is the teaching city and the How to Play pictures show it); New Orleans starts in the east and curves west through three rooms; Tokyo is crossed by one east-west wall with north-south gaps; Accra has a shore wall with a lagoon and a jetty behind it, joined into a loop by three gaps; Station Aurora is a ring round a walled core.
   - What every layout must keep: the camera sits south looking north and never turns (the stick steers along the screen); the world is 64 x 32 with play bounds 3/61/5/27; zones are side-by-side rectangles listed west to east (skyline lights, the zone bar and sealing depend on it); every helper spot, sugar crystal and spring can be reached by walking and flossing (`tests/multiCityCartridges.test.ts`). A slime dome never stands within reach of a gap mouth: a Floss cast near a mouth zips through the gap, so a dome beside one could not be cut open from there. `npx vite-node scripts/stage-map.ts --print world_3` draws a layout as text and checks reachability.
   - Tooth seams (the pinch in the gumline) come only from zone boundaries and narrow walls that reach the gum (`toothSeams.ts`, `ToothSeams.swift`); a sideways wall or a wall standing free inside a tooth is not a seam.
10. **The Stage HUD Shows One Goal and the Zones, in Both Editions:**
    - The zone bar has one segment per zone, as wide as its zone: it fills as the zone gets clean, turns gold with a check once sealed, and is ringed where HYDRA-1 is (`zoneBarModel` / `zoneIndexAt` in `hudHelpers.ts` and `HudHelpers.swift`, the same test cases on both sides).
    - The goal line names the single next thing. Touch screens and the native app use the lines without keyboard hints (`computeObjectiveBreadcrumb(..., keys: false)`): never cut "[Q]" out of a translated line. The native HUD reads only its snapshot, never the live session (the render thread owns that).
    - A new player's city 1 gets the coach (`firstCityCoach.ts`, `FirstCityCoach.swift`): one thing to try at a time on the goal line, ticked off by the game's own events, in any order, never pausing or blocking, gone after the first sealed zone and the first zip. Its flag lives with the one-time hints (`mouthlife.hintsSeen`), outside the save, so Sync Codes are unchanged.

11. **The Web Page Never Zooms, and Always Has a Way Back:**
    - iPhone browsers ignore the viewport's `user-scalable=no`. Two fingers on anything but the play field (Scan and Surge, a sheet, Home's deck) pinch-zoomed the whole page, and the play field (`touch-action: none`) then refused the pinch back out, so a player was stuck with the top bar and the thumbstick off the screen (found on an iPhone, November 2026).
    - Keep the `touch-action` rules at the top of `src/styles/main.css`: `pan-x pan-y` on the page and again on every scroller (an iPhone starts from "any gesture" again inside anything that scrolls, so **a new scroller must be added to that list**; `tests/zoomGuard.test.ts` finds every one), and `manipulation` on buttons through `:where()`, so it can never outrank a game surface's own rule.
    - Keep `src/engine/zoomGuard.ts`: it cancels the pinch on touch screens, and while the page is zoomed in anyway it puts `page-zoomed` on `<html>` (every touch may pinch and pan the page back), draws the wordless pinch picture in the middle of what is visible, and tells `main.ts`, which pauses a stage. A page cannot undo a zoom by itself on an iPhone: the player's pinch is the only way back, so a new touch target must never mark its `touch-action` `!important`.
    - "Zoomed" is judged by how much of the page is visible (`visualViewport.width` against the page's width), never by `visualViewport.scale` alone: Safari's own text-size setting changes that figure while nothing is zoomed.
    - To try the way back on a phone, open the development server with `?zoomTest`: zooming is then not held off (never in a published build).

12. **Two Threads Share the Stage: Keep Them Apart (first outside beta test, November 2026):**
    - SceneKit calls `renderer(_:updateAtTime:)` on its render thread; touches, the HUD's buttons and the coordinator run on the main thread. What both use goes through `stageInput` (one lock, taken and cleared once per step) or waits for `stageLock`, which the main thread holds for the whole of `mountStage` and the render thread only ever *tries*. Never make the render thread wait for a lock the main thread can hold while it calls SceneKit, and never read the live session from the main thread.
    - Input must never stay held after the player has let go (Sprint 1 of `docs/beta-feedback-sprint-plan.md`). The stage's pause has one writer, `AppCoordinator.setArcadePaused`, fed by the pause card's own state, and it is switched off whenever a stage is mounted or left. Which finger drives the scene is plain data, `ScenePointerOwner` (Swift) and `pointerOwner.ts` (web), twins with the same test cases: an owner counts only while it is still among the touches on the screen and the input epoch is unchanged. Never add a time limit to it (a finger resting still on a tooth sends nothing) and never keep a `UITouch`. The 3D view lets go when the app stops being active, leaves its window or is covered by a finale; the web lets go of everything (`InputManager.releaseAllPointers`, `TelemetryHudOverlay.releaseHeldControls`) on blur, a hidden page, pause, a screen change and the Android app going to the background.
    - The sound engine is asked for on every sound effect and every stage frame. A start that failed waits before the next try (`startEngineIfNeeded(urgent:)`): restarting it talks to the system's audio service on the main thread, and doing that every frame makes the game draw but stop answering touches.
    - A freeze is found with the test diary, not by guessing (`AppDiagnostics`, `TestDiary`; TestFlight and development builds only, "Share test diary" in Settings). Add a `crumb("...")` where the app changes what it is doing, never per frame and never on the render or audio thread. The App Store build must keep collecting nothing: the privacy policy says so.
    - Smoothness is measured the same way: test builds write a `FrameMeter` line to the diary (at most every 30 s) with the late frames, the longest gap, the longest time the frame's own update took and the music wait, beside the haptics played. Instruments may not reach a phone on a newer iOS than Xcode; read the diary instead (`xcrun devicectl device copy from ... --domain-type appDataContainer`).

## 3. Verification Checklist Before Committing

```bash
# 1. Pure Swift engine, 8-language coach, 3-stage timeline & 120Hz gyro slosh tests
cd native-apple && swift test
# ("unable to resolve module dependency: 'XCTest'" means xcode-select points at the Command Line
# Tools: prefix the commands with DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer)

# 2. iOS Release compile & Metal shader verification (0 warnings, 0 errors)
xcodebuild -project MouthLife.xcodeproj -scheme MouthLife -configuration Release \
  -destination 'generic/platform=iOS' CODE_SIGNING_ALLOWED=NO build

# 3. macOS Release compile verification (0 warnings, 0 errors)
xcodebuild -project MouthLife.xcodeproj -scheme MouthLife -configuration Release \
  -destination 'generic/platform=macOS' CODE_SIGNING_ALLOWED=NO build
```

After changing a city (`src/worlds/`) or on-screen text, regenerate what the native app reads, from the repository root:

```bash
npx vite-node scripts/cartridge-native.ts --write   # cities
npm run i18n:extract && node scripts/i18n-native.mjs # text
```
