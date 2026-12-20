# MouthLife VR Quality & Standards Notes

## VR Language Packs (`src/quest/i18n/locales/vr-*.json`)

Generated from `src/quest/i18n/strings.en.json` using `scripts/i18n-translate.mjs --set vr` with the shared game-term glossaries in `src/i18n/locales/<lang>.glossary.json` (read-only). Re-run at the end of every sprint that adds VR text.

| Pack | Language | Review Status |
| --- | --- | --- |
| `src/quest/i18n/locales/vr-de.json` | German (`de`) | not read by a native speaker |
| `src/quest/i18n/locales/vr-es.json` | Spanish (`es`) | not read by a native speaker |
| `src/quest/i18n/locales/vr-fr.json` | French (`fr`) | not read by a native speaker |
| `src/quest/i18n/locales/vr-ja.json` | Japanese (`ja`) | not read by a native speaker |
| `src/quest/i18n/locales/vr-ko.json` | Korean (`ko`) | not read by a native speaker |
| `src/quest/i18n/locales/vr-pt.json` | Portuguese (`pt`) | not read by a native speaker |
| `src/quest/i18n/locales/vr-zh.json` | Chinese, Simplified (`zh`) | not read by a native speaker |
| `src/quest/i18n/locales/vr-zh-Hant.json` | Chinese, Traditional — Taiwan (`zh-Hant`) | not read by a native speaker |
| `src/quest/i18n/locales/vr-zh-HK.json` | Chinese, Traditional — Hong Kong (`zh-HK`) | not read by a native speaker |

---

## Standards Audit (Grounded in `docs/vr-plan.md` §6 and §11)

> Every item marked **[H]** below is **built, not proven on a headset**. No Quest 3S or Vision Pro hardware run has been performed during this build.

### W3C XAUR (XR Accessibility User Requirements)

Reference: `https://www.w3.org/TR/xaur/` (`docs/vr-plan.md` §6 & §11).

| Requirement | Status | Why | File |
| --- | --- | --- | --- |
| One-hand and left-hand play | Met **[H]** (built, not proven on a headset) | Handedness (`left`/`right`) and one-handed controller routing with chord actions implemented and unit-tested | `src/quest/input/router.ts`, `src/quest/comfortPrefs.ts` |
| Captions for audio cues | Met **[H]** (built, not proven on a headset) | Optional caption queue and strip draw sound-cue labels with high contrast and text-size scaling | `src/quest/panel/captionStrip.ts`, `src/quest/main.ts` |
| High contrast & text size controls | Met **[H]** (built, not proven on a headset) | Comfort settings adjust panel/caption contrast and text scale; persisted in local VR prefs | `src/quest/comfortPrefs.ts`, `src/quest/panel/overlayController.ts` |
| Mono sound option | Met **[H]** (built, not proven on a headset) | Spatial audio can collapse to mono via comfort preferences | `src/quest/cabAudio.ts`, `src/quest/comfortPrefs.ts` |
| Remappable actions / input alternatives | Partial **[H]** | Controllers, bare hands, one-handed mode, and look-and-pinch are supported; full arbitrary per-button remapping is not implemented | `src/quest/input/router.ts`, `src/quest/controlLabels.ts` |
| Adjustable time limits / non-punitive pace | Met | Non-punitive gameplay defaults (zero streak shaming, Gentle/standard modes, Pause anytime, 10-min waits on stage prompts) | `src/quest/modes/acidRush.ts`, `src/quest/sessionLife.ts` |
| Safe flash rate (< 3 Hz) | Met | Automated test enforces shortest repeat `>= 0.334 s` across lamps, stars, map fade (`0.17 s` × 2), blink (`0.34 s`), city fade, glints, G5 moments, and skyline blinks | `tests/questFlash.test.ts`, `src/quest/cockpit/cabMotion.ts`, `src/quest/cockpit/viewSwitch.ts` |
| Seated / standing play & height reset | Met **[H]** (built, not proven on a headset) | Seated/standing height reset with `RecenterFade` keeps horizon level | `src/quest/rig.ts`, `src/quest/sessionLife.ts` |
| Reachable UI (`Near` / `Normal` reach) | Met **[H]** (built, not proven on a headset) | `Near` brings Home globe, cards, and Prologue crystal closer (`0.5 m` vs `0.65 m`) for shorter arms or tight seating | `src/quest/places/homeLayout.ts`, `src/quest/comfortPrefs.ts` |
| Reduce Motion | Met **[H]** (built, not proven on a headset) | Starts on the table view, suppresses flight drift/vignette/glints/flow glow/bursts, lands victory stars at once | `src/quest/cockpit/viewSwitch.ts`, `src/quest/panel/victoryModel.ts`, `src/quest/finale/finaleSession.ts` |
| Voice control | **Not met** | WebXR offers no offline speech recognition to rely on (`docs/vr-plan.md` §6, §15) | — |
| Screen reader inside VR | **Not met** | A WebXR canvas/scene exposes no accessibility tree for screen readers (`docs/vr-plan.md` §6, §15) | — |
| Localized text | Partial | All 290+ VR strings extracted and translated across 9 packs (`i18n-extract.mjs --set vr --check` passes), **not read by a native speaker** | `src/quest/i18n/locales/vr-*.json` |

### Meta Quest (Performance, Comfort & WebXR Guidance)

References: `docs/vr-plan.md` §6 & §11 (VRC Quest performance, WebXR perf workflow/best practices, frame rates, foveated rendering).

| Requirement | Status | Why | File |
| --- | --- | --- | --- |
| Frame-rate target (90 Hz where offered, else 72 Hz) | **Not met (unproven)** | Headless runs verify draw counts only, never dropped frames; real frame timing requires a Quest 3S run with `?timer=1` | `src/quest/frameTimer.ts`, `docs/vr-headset-test.md` |
| Draw call, triangle & shader program budgets | Met (counts only) | Automated sweep checks `<= 120` calls, `<= 400k` tris, `<= 56` programs (currently `54`) in cities; `<= 110` calls / `<= 250k` tris in Home/Prologue | `scripts/quest/smoke.mjs`, `src/quest/prewarm.ts` |
| Auto quality tier & manual override | Met **[H]** (built, not proven on a headset) | Picks initial quality without persisting unasked defaults; manual toggle overrides | `src/quest/xrGraphics.ts`, `src/quest/comfortPrefs.ts` |
| Foveated rendering | Partial **[H]** | Enabled/requested where supported by browser; effect on Quest 3S GPU load is unproven | `src/quest/xrGraphics.ts` |
| Comfort: no horizon tilt, blink on teleport/zip | Met **[H]** (built, not proven on a headset) | Cab never tilts in turns; Floss Zip and large knock-backs blink (`0.34 s`); flights keep optional vignette | `src/quest/cockpit/cabMotion.ts`, `src/quest/finale/finaleSession.ts` |
| Prewarm shaders & zero runtime uploads | Met (headless) | `prewarm` round verifies shader programs and textures are ready before gameplay starts | `src/quest/prewarm.ts`, `scripts/quest/smoke.mjs` |
| Session pause on system menu / lost controllers | Met **[H]** (built, not proven on a headset) | `visible-blurred` and missing controllers pause with held controls released; `palm-up` gesture leaving game alone is unproven on headset | `src/quest/sessionLife.ts`, `src/quest/input/router.ts` |
| Privacy & local-only processing | Met | Nothing is collected; hand/head positions are kept for current frame / 1 s max (`HAND_MEMORY_SEC`); gesture code isolated from storage and network | `tests/questGestureIsolation.test.ts`, `src/quest/input/gestures.ts` |
| Long-run memory / audio stability | Pending J3 hour | Automated 1-hour soak (`gate.sh long`) checks geometries, textures, programs, and audio nodes across laps | `scripts/quest/smoke.mjs` |
| Physical Quest 3S sign-off | **Not met** | No Quest 3S hardware test has been run yet; checklist prepared in `docs/vr-headset-test.md` | `docs/vr-headset-test.md` |

### Apple visionOS (Natural Input & WebXR Guidance)

References: `docs/vr-plan.md` §6 & §11 (WebKit natural input for WebXR, visionOS 27 release notes).

| Requirement | Status | Why | File |
| --- | --- | --- | --- |
| Look-and-pinch (`transient-pointer`) input | Met **[H]** (built, not proven on a headset) | `PinchGesture` handles `selectstart`/`select`/`selectend`, classifies once at start (`card` -> `gap` -> `free`), keeps start ray for release pulse, handles second-hand brush and cancelled pinches | `src/quest/input/router.ts`, `src/quest/main.ts` |
| No hover assumption | Met | `pointerRay` hides for look-and-pinch; nothing requires eye-tracking hover before pinch | `src/quest/input/pointerRay.ts`, `src/quest/input/router.ts` |
| Empty source list between pinches must not pause | Met | `SessionLife.noteTransientPointer()` marks session as transient-pointer so empty `inputSources` never triggers missing-controller pause | `src/quest/sessionLife.ts`, `tests/questSessionLife.test.ts` |
| Pre-pinch prompt | Met | Displays `Look and pinch to start` beside D2's missing-controller prompt before any transient pointer appears | `src/quest/sessionLife.ts`, `src/quest/main.ts` |
| Large, well-spaced targets | Met | Home pins are spaced `>= 7 cm` apart (with Station Aurora orbiting above the globe) for natural gaze-and-pinch selection | `src/quest/places/homeLayout.ts` |
| Vision Pro hardware testing | **Not met** | **No Vision Pro has been tried.** Apple docs note WebXR may not draw in the visionOS 27 simulator (`docs/vr-plan.md` §6) | — |
| Vision Pro controllers & passthrough | **Not met** | No controller input or passthrough WebXR path is assumed for Vision Pro Safari (`docs/vr-plan.md` §6) | — |
