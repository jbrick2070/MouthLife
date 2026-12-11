# MouthLife desktop controller and Quest plan

Start with Xbox controller support on Windows using the existing web app. Make Toronto playable from Home through score and back using the controller. Apply those controls to the native Mac app next. Keep laptop touch optional. Make WebXR the first immersive build and compare the same scene in a native Quest APK before committing to a port.

## What is already built

| Area | Reuse | Work ahead |
| --- | --- | --- |
| Native Mac | The SwiftUI, SceneKit and Metal app already targets macOS 14 and later. The Mac viewport handles mouse down, drag and up. | Connect native controller input to the existing game actions and mirror the Windows button layout and prompts. [Mac viewport](../native-apple/MouthLifeApp/Render/MouthLife3DViewport.swift) |
| Windows | The existing web build has touch and pen steering, keyboard and gamepad input, a standalone manifest and a service worker. Windows release QA already exercised the web suite. | Add controller navigation and prompts through Toronto, then validate with a real Xbox controller on Windows in Edge and in the installed app. [Input manager](../src/engine/InputManager.ts) · [Manifest](../public/manifest.webmanifest) · [Release handoff](release-handoff-mac.txt) |
| WebXR | Three.js city geometry, the Toronto cartridge, `WorldSession`, skyline art, finale cues and `ML2:` saves are in the repo. | Add immersive session support, a headset-driven camera and frame loop, spatial input and in-world UI. The city finale currently runs through its own camera and overlay. [Simulation](../src/engine/sim/WorldSession.ts) · [Scene manager](../src/engine/render/SceneManager.ts) · [Finale overlay](../src/ui/CityFinaleOverlay.ts) |
| Native Quest | City data, art, music, cue data and parity fixtures can carry over. | Build an OpenXR project and measure the cost of reusing or porting the simulation. The current Android build uses Capacitor. [Android configuration](../capacitor.config.ts) |

The [original XR research](xr-plan.md) contains the tabletop concept and engine comparison. The checked-in draft ends in section 5. Its later spike, release and source sections were referenced in the text but are absent from the file.

## 1. Windows Xbox controller milestone

Use visible focus and D-pad or left-stick navigation, with A to confirm and B to go back in menus. Keep the current action bindings during play. Show the active controls at the start of Toronto, including the difference between holding to scrub and pressing once to fire Floss. Cover first-run cards, Home, city selection, pause and resume, finale Skip when available, score, replay and return to Home. Unplug the pad or switch inputs mid-run, and check that pause, focus loss and reconnect clear stale held actions. Use the web build on Mac to check the shared input code while a physical Windows run determines whether the milestone passes. [Current button bindings](../src/engine/GamepadInput.ts)

Pass when a tester can complete Toronto from Home and return to Home in Edge and in the installed app window using the Xbox pad after launch. Repeat after an offline relaunch following a successful online load. Use any repeatable failure or distribution requirement to decide whether a separate Windows package is worth building. [Microsoft’s Edge app installation guide](https://support.microsoft.com/en-US/edge/install-manage-or-uninstall-apps-in-microsoft-edge)

## 2. Native Mac controller support

Use the Windows layout and the same Toronto acceptance run as the reference for native Mac. Keep mouse, trackpad and keyboard available. Try laptop touch as a supplementary input for short interactions once controller play is in place.

## 3. Two weeks to compare WebXR and native Quest

Use a physical Quest 3 for the first run and a Quest 3S before selecting a release path. Use a private HTTPS preview for the browser build and a sideloaded APK for the native comparison.

| When | Build | What to measure |
| --- | --- | --- |
| Days 1–2 | Add opt-in WebXR with passthrough, a manually positioned Toronto board, recenter and exit. Use the headset pose and XR animation loop. | Enter, place, exit and re-enter. Check stable board position and scale while seated and standing. Return to the browser view with audio and input in the correct state. |
| Days 3–5 | Drive `WorldSession` with a controller and then a one-handed pointing gesture. Scrub one district, light the skyline, show its progress in the world, and trigger a brief Starlight Sparkle effect. | Compare precision, reach and fatigue. Release controls on tracking loss, pause and exit. Profile the district and a representative finale load after a 15-minute warmup. Record render FPS, long frames and draw calls. |
| Days 6–8 | Sideload a Godot 4/OpenXR APK with the Quest vendor plugin. Use the same board scale, zone, input action and visual load, with a scripted plaque response for this comparison. | Measure the same scene on the same headset using the same refresh rate and comparable render quality. Try controller and hand tracking, and launch with Wi-Fi off after initial setup. Check the cost of exporting city data and reproducing a deterministic game fixture before estimating a port. [Godot Android deployment](https://docs.godotengine.org/en/stable/tutorials/xr/deploying_to_android.html) · [Godot passthrough](https://docs.godotengine.org/en/stable/tutorials/xr/ar_passthrough.html) |
| Days 9–10 | Test immersive PWA packaging, then put the two builds through the same checklist. | Cold-launch the installed PWA with Wi-Fi off after a successful first run and test the packaged age-category call with a test account. Record browser and OS versions, frame timings, tracking failures and launch behavior. [Meta WebXR distribution](https://developers.meta.com/vr/documentation/web/) · [Meta PWA packaging](https://developers.meta.com/vr/documentation/web/pwa-overview/) |

Use 72 rendered FPS at 72 Hz as the project target. Meta’s published review criterion lists 60 rendered FPS as the floor for ordinary immersive app rendering and starts interactive display refresh rates at 72 Hz. Record both numbers and any sustained drops during play or effects. [Meta Quest performance criterion](https://developers.meta.com/vr/resources/vrc-quest-performance-1/)

## 4. Choose what to ship

- **WebXR** is the first release if Toronto is comfortable and hits the performance target on both headsets. Start with the browser link. Add an immersive Horizon Store PWA once installed offline relaunch and the platform age check pass on device. Meta documents `DigitalGoodsService.getUserAccountAgeCategory()` for Mixed Ages WebXR packages. Test what it returns offline and confirm the applicable submission requirements. [Meta’s WebXR PWA age-category documentation](https://developers.meta.com/vr/documentation/web/ps-iap/#getting-user-age-group)
- **Native Quest** is the next investment if a measurable browser limitation persists after one tuning pass and the Godot build clears it. Before building the full city, prove one deterministic simulation fixture and `ML2:` round-trip against the current editions. Estimate the full port from that work. Confirm a supported Meta age-category integration in the chosen engine before committing to a store release. [Meta’s age-group requirements](https://developers.meta.com/vr/resources/age-groups/)
- **First City** is the release scope for the chosen path. Play Toronto to completion on a seated-friendly tabletop, with controller and one-handed play, one goal line and district progress, the existing 30-second finale and first Starlight Sparkle piece, score, eight languages, `ML2:` import and export, and an on-device save. Check that arcade play leaves brushing records and rewards alone. Add the other cities, a cockpit view and Vision Pro after the first release.

The two-week estimate covers the Quest prototypes and comparison.
