# MouthLife Cross-Platform Code & Architecture Review (2026-11-29)

**Scope:** Read-only audit of `/Users/jab/MouthLife` (`HEAD` at `28e4d4a`) across iOS, iPadOS, macOS, watchOS, WidgetKit (`native-apple/`), Web PWA (`src/`, `public/`), Android Capacitor 8 (`android/`), `.ts` ↔ `.swift` twin parity, 8-language localization, accessibility, and privacy.

**Deliberate Owner Decisions Respected (`AGENTS.md` & `docs/beta-feedback-sprint-plan.md`):**
- Floss and rinse each pause on a tap-to-start card (`Start Flossing` / `Start Rinse`), settling completed stages after the 10-minute wait (`brushAlongStageWaitSec`).
- Minimal voice coach (quadrant numbers `One`–`Four` plus `Floss`, `Rinse`, `Done`), bathroom-mirror orientation, no maker email/contact form, `Fluoride Gold` grade staying gold alongside the white `Starlight Sparkle` prize tooth, fixed 30 s / 72 s finale durations, and 4× MSAA on Mac are treated as intentional invariants.
- **Release Privacy Verification:** Confirmed **zero** runtime network requests, third-party SDKs, external fonts/scripts, or telemetry in release builds across Apple (`MouthLifeApp/Info.plist`, `MouthLifeApp/PrivacyInfo.xcprivacy`, `MouthLifeWatch/PrivacyInfo.xcprivacy`, `MouthLifeWidgets/PrivacyInfo.xcprivacy`), Web (`index.html`, `public/sw.js`, `src/engine/diagnostics/testDiary.ts` gated on `VITE_TEST_BUILD === '1'`), and Android (`android/app/src/main/AndroidManifest.xml:6` strips `android.permission.INTERNET` with `tools:node="remove"`, `allowBackup="false"`, and `scripts/android-sync.mjs` refuses test-diary bundles). The only privacy/erasure defects found are local data-erasure leftovers documented in **BUG-05** and **BUG-21**.

---

## 1. Bugs (Most Severe First)

---

### BUG-01 — Data race on ARC-backed structs (`activeTheme`, `currentChord`) and `finalePlayer` between `MainActor` and `sequencerQueue`
- **Platform(s):** iOS, iPadOS, macOS
- **Severity:** `crash or data loss`
- **Confidence:** `high`
- **Location:** `native-apple/MouthLifeApp/Audio/NativeSoundEngine.swift:1989-1990`, `2411-2416`, `2645`, `2698`, `2998`
- **Quoted Code:**
  ```swift
  // NativeSoundEngine.swift:1989-1990 (stored on NativeSoundEngine without synchronization)
  private var activeTheme: MusicThemeDef = MusicCatalog.hubTheme
  private var currentChord: ChordDef = MusicCatalog.hubTheme.progression[0]

  // NativeSoundEngine.swift:2645 & 2698 (mutated every 45 ms on background sequencerQueue)
  self.activeTheme = nextTheme
  ...
  self.currentChord = chord

  // NativeSoundEngine.swift:2998 (read at 60 Hz on MainActor via onSessionStepped -> updateScrub)
  private func harmonicMidi(step: Int, octaveOffset: Int = 0) -> Double {
      let scale = activeTheme.scaleSemitones
      let idx = ((step % scale.count) + scale.count) % scale.count
      return Double(activeTheme.keyRootMidi + scale[idx] + octaveOffset * 12)
  }
  ```
- **Failure Scenario:** While the player scrubs plaque in Arcade or Pulp Rescue (`MainActor` calling `updateScrub`, `playDistrictSealed`, `setAcidTension`, and `pushMixStateToKernel` at 60 Hz), `sequencerQueue` concurrently assigns `self.activeTheme = nextTheme` (`:2645`), `self.currentChord = chord` (`:2698`), and mutates `finalePlayer?.volume` inside `pushMixStateToKernel()` (`:2412`). Both `MusicThemeDef` (10 `[Int]`/`[ChordDef]` array fields) and `ChordDef` (`tones: [Int]`) contain ARC-managed heap buffer pointers; concurrent unsynchronized struct copy/assignment across threads causes Swift retain/release races (`EXC_BAD_ACCESS` in `swift_retain` / `swift_release`). Additionally, `handleEngineConfigurationChange` (`:2186-2194`) runs on CoreAudio's notification thread, reads unsynchronized engine flags, and calls `engine.start()` without reconnecting `sourceNode` when hardware sample rate changes (e.g. Bluetooth HFP switch).
- **Suggested Fix:** Protect shared harmonic/mix state (`activeTheme`, `currentChord`, mode/ducking flags) with an `OSAllocatedUnfairLock` (publishing a trivial value-only harmonic snapshot with a `UInt16` pitch bitmask instead of heap arrays), confine `finalePlayer` and `AVAudioEngine` graph mutations to `MainActor`, and reconnect `sourceNode -> mainMixerNode` at the new hardware format inside `MainActor`-dispatched `handleEngineConfigurationChange`.

---

### BUG-02 — Main-thread `MouthLifeSceneController.setMode` mutates scene graph, camera state, and `latestPacerCoachState` without `stageLock`
- **Platform(s):** iOS, iPadOS, macOS
- **Severity:** `crash or data loss`
- **Confidence:** `high`
- **Location:** `native-apple/MouthLifeApp/Render/MouthLifeSceneController.swift:145`, `416-475`, `846-859`, `900-915`
- **Quoted Code:**
  ```swift
  // MouthLifeSceneController.swift:416-419, 458-475 (called on MainActor, no stageLock!)
  public func setMode(_ mode: AppMode, selectedCityId: String = "toronto") {
      let modeChanged = (self.appMode != mode)
      self.appMode = mode
      ...
      latestPacerCoachState = companionNodes.updatePacerCoaching(
          elapsedSec: pacerElapsedSec, ...
      )
      ...
      if modeChanged {
          snapCameraToTarget() // writes camCurrentPos & camCurrentLookAt
      }
  }
  ```
- **Failure Scenario:** `mountStage` (`:481`) acquires `stageLock`, and `renderer(_:updateAtTime:)` (`:903-907`) only tries `stageLock` when `appMode` is `.arcade`, `.pulpRescue`, or `.report`. When transitioning between modes on the main thread (e.g. launching Brush-Along, exiting Pause -> Home, or finishing a stage into Report), `setMode` mutates `appMode`, SceneKit node visibility/positions, `companionNodes`, `camCurrentPos`/`camCurrentLookAt`, and the 56-byte optional struct `latestPacerCoachState` (`:145`) concurrently with the 120 Hz SceneKit render thread reading/writing those exact fields in `updateCompanionFrame` (`:946`), `updateCameraRig` (`:851-858`), and `renderer(_:updateAtTime:)`, risking torn multi-word reads on `latestPacerCoachState` and concurrent `SCNNode` transform/hierarchy mutations.
- **Suggested Fix:** Enqueue mode/city transitions into a lock-protected pending command struct (just like `stageInput` under `inputLock`) and apply `setMode`, `companionNodes` updates, and `snapCameraToTarget()` exclusively on the render thread at the top of `renderer(_:updateAtTime:)` (falling back to immediate execution only before the `SCNView` starts rendering).

---

### BUG-03 — Unclamped `HKCategorySample` duration in `HealthBrushLog.save` can throw uncatchable ObjC `_HKObjectValidationFailureException`, and Watch brushes log `completedAt` instead of `brushingEndedAt`
- **Platform(s):** iOS, iPadOS, watchOS
- **Severity:** `crash or data loss`
- **Confidence:** `high`
- **Location:** `native-apple/MouthLifeApp/Sync/HealthBrushLog.swift:62-80`, `native-apple/MouthLifeApp/AppCoordinator.swift:416-418`, `655-659`
- **Quoted Code:**
  ```swift
  // HealthBrushLog.swift:62-75
  static func save(brushedSec: Double, endedAt: Date, sessionId: String) {
      #if os(iOS) && canImport(HealthKit)
      guard brushedSec >= minimumBrushSec, isAllowed else { return }
      let end = min(endedAt, Date())
      let sample = HKCategorySample(
          type: brushType,
          value: HKCategoryValue.notApplicable.rawValue,
          start: end.addingTimeInterval(-brushedSec),
          end: end, ...
      )

  // AppCoordinator.swift:655-656 (Watch brush import)
  if healthLogOn {
      HealthBrushLog.save(brushedSec: record.brushedSec, endedAt: record.completedAt, sessionId: record.sessionId)
  }
  ```
- **Failure Scenario:**
  1. HealthKit enforces `isMaximumDurationRestricted == true` (`maximumAllowedDuration == 345_600` s = 4 days) on `.toothbrushingEvent`. If `PendingBrush` in `UserDefaults` (`AppCoordinator.swift:404`) or a Watch payload carries a corrupt/non-finite `brushedSec` (note `Double.infinity >= 10` is `true`!) or `brushedSec > 345_600`, `HKCategorySample(...)` synchronously raises Objective-C `NSInvalidArgumentException` (`_HKObjectValidationFailureException`) **before** `Task { try? await store.save(sample) }`, crashing the app at launch inside `finishPendingBrush()`.
  2. On Apple Watch, `WatchBrushRecord` has no `brushingEndedAt` field: if a user finishes 2 minutes of brushing at `20:02`, waits 8 minutes on the Start card, flosses 45 s, and rinses 60 s (`completedAt = 20:12`), iPhone logs the 2-minute toothbrushing sample at `20:10–20:12` instead of `20:00–20:02`.
- **Suggested Fix:** Guard `brushedSec.isFinite && endedAt.timeIntervalSince1970.isFinite` and clamp `let sec = min(brushedSec, GameConfig.brushAlongTotalSec)` before constructing `HKCategorySample`. Latch `brushingEndedAt: Date?` inside `WatchRitual` when `.brushing` ends and pass `record.brushingEndedAt ?? record.completedAt` to `HealthBrushLog.save`.

---

### BUG-04 — Non-finite float (`NaN` / `Infinity`) fatal `Int(...)` traps in Swift simulation/HUD and unguarded `dt <= 0` / stale `flossBeamSegment` in TypeScript
- **Platform(s):** iOS, iPadOS, macOS, Web, Android
- **Severity:** `crash or data loss`
- **Confidence:** `high`
- **Location:** `native-apple/Sources/MouthLifeCore/Sim/WorldSession.swift:483`, `native-apple/Sources/MouthLifeCore/Physics/CollisionSystem.swift:233`, `native-apple/Sources/MouthLifeCore/Sim/HudHelpers.swift:4`, `src/engine/sim/WorldSession.ts:393-400`
- **Quoted Code:**
  ```swift
  // WorldSession.swift:483 (Double.infinity > 0 is true!)
  guard running && !isCompleted, dt > 0 else { return }

  // CollisionSystem.swift:233 (traps fatally if delta is NaN/Inf)
  let steps = max(1, Int(ceil(hypot(delta.x, delta.z) / stepDenom)))

  // HudHelpers.swift:4 (max(0.0, .nan) returns .nan in Swift -> fatal Int trap!)
  let clamped = max(0, Int(floor(max(0.0, sec))))
  ```
  ```ts
  // src/engine/sim/WorldSession.ts:393-400 (no Number.isFinite(dt) || dt <= 0 guard; never clears flossBeamSegment)
  if (!this.running || this.completed) return;
  this.elapsedSec += dt;
  ...
  this.flossBeamRemaining = Math.max(0, this.flossBeamRemaining - dt);
  ```
- **Failure Scenario:** If a degenerate touch/projection unproject produces a non-finite `directTargetWorldPos` or non-finite `dt`, Swift's `Int(...)` conversion fatally traps in `moveCircleWithSlide` (`CollisionSystem.swift:233`), `OralSurfaceGrid.swift:362`, or `formatClock` (`HudHelpers.swift:4`). On Web/Android, `WorldSession.ts:393` accepts `dt <= 0` or `NaN` (poisoning `probePos`, `elapsedSec`, and `ScoringEngine`) and leaves stale `flossBeamSegment` non-null after `flossBeamRemaining` reaches `0` (diverging from `WorldSession.swift:491-493`).
- **Suggested Fix:** Guard `dt.isFinite && dt > 0` in both `WorldSession.swift` and `WorldSession.ts`, sanitize non-finite input coordinates to `0`, guard `dist.isFinite` in `moveCircleWithSlide` and `sec.isFinite` in `HudHelpers.formatClock`, and clear `if (this.flossBeamRemaining <= 0) this.flossBeamSegment = null` in `WorldSession.ts`.

---

### BUG-05 — Web & Android `Erase Save` lacks the grown-up Parent Gate and leaves old save copies (`displayName`) and grown-up settings (`includeRinse`, reminders) behind
- **Platform(s):** Web, Android
- **Severity:** `crash or data loss`
- **Confidence:** `high`
- **Location:** `src/ui/CompanionHubOverlay.ts:1527-1529`, `2256-2269`, `src/engine/persistence/SaveSystem.ts:27-29`, `702-715` *(unfinished patch in `docs/unfinished-fixes/web-hub-text-erase-and-translations.patch` was never applied)*
- **Quoted Code:**
  ```ts
  // CompanionHubOverlay.ts:2256-2269
  this.container.querySelector('#btn-reset-save')?.addEventListener('click', () => {
    if (!this.confirmResetPending) {
      this.confirmResetPending = true;
      this.actions.onPlayUiTap();
      this.render();
      return;
    }
    this.confirmResetPending = false;
    this.saveSys.resetToFreshSave();
    clearHasSeenBrushIntro(); // a fresh start sees the "Time Your Real Brush" card again
    this.selectedCityId = 'toronto';
    this.statusBanner = 'Save erased. You are starting fresh!';
    this.closeActiveModal();
  });
  ```
- **Failure Scenario:**
  1. **Accidental child data loss:** Unlike iOS/macOS (`ProfileAndSettingsSheet.swift:510-538`), `#btn-reset-save` on Web and Android calls neither `askGrownUp()` nor a settle-debounce/auto-disarm timer. A young child tapping `🔄 Erase Save` twice in half a second inside `☁️ Sync` permanently wipes the family's campaign progress and Habit Stamps.
  2. **Incomplete erasure & age-6+ rinse carryover:** When a grown-up intentionally erases the save (e.g. handing the device to a child under 6), `resetToFreshSave()` leaves `mouthlife_save_v2_unreadable` and `mouthlife_save_v1_copy` (with the prior player's `displayName` and brush log) in `localStorage`, keeps `mouthlife.pacer.includeRinse = '1'` enabled (exposing a <6 child to the fluoride rinse step without parental opt-in), and leaves `mouthlife.reminders.*`, `mouthlife.hintsSeen`, `mouthlife.tutorial` (`TutorialGate`), and 3D Companion sugar splats (`touch.clearAll()`) intact.
- **Suggested Fix:** Gate `#btn-reset-save` behind `askGrownUp` with a 600 ms settle guard and 6 s auto-disarm, remove `SAVE_UNREADABLE_COPY_KEY` and `SAVE_V1_COPY_KEY` from storage, reset `includeRinse`, `reminders`, `seenHints`, `TutorialGate`, and 3D sugar splats, and emit `companion:updated`.

---

### BUG-06 — Service Worker overwrites cached `index.html` before its hashed `/assets/*` bundles are cached and wipes cached bundles on `CACHE_NAME` upgrades
- **Platform(s):** Web (PWA)
- **Severity:** `user-visible bug`
- **Confidence:** `high`
- **Location:** `public/sw.js:20-43`, `75-104`, `src/main.ts:1240-1258` *(unfinished patch in `docs/unfinished-fixes/web-service-worker-offline-update.patch` was never applied)*
- **Quoted Code:**
  ```js
  // public/sw.js:30-43 & 92-100
  self.addEventListener('activate', (event) => {
    event.waitUntil(
      caches.keys().then((keys) =>
        Promise.all(
          keys.filter((k) => k.startsWith('mouthlife-shell-') && k !== CACHE_NAME).map((k) => caches.delete(k))
        )
      ).then(() => self.clients.claim())
    );
  });
  ...
  event.respondWith(
    fetch(req).then((res) => {
      if (res && res.status === 200) {
        const copy = res.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
      }
      return res;
    })
  ```
- **Failure Scenario:**
  1. **Cut-short launch after deploy:** A child opens the Home Screen PWA on spotty bathroom Wi-Fi after a site update. `fetch(req)` receives the new `index.html` and immediately overwrites cached `./` (`sw.js:97`) before `<script type="module" src="./assets/index-<new>.js">` finishes downloading. Connectivity drops. Every offline launch thereafter serves the new `index.html` whose JS/CSS bundles are missing from `CACHE_NAME`, stranding the app on a blank screen.
  2. **Mid-session `CACHE_NAME` bump:** `SHELL_URLS` (`sw.js:4-13`) lists no `/assets/*` bundles. If a background SW update bumps `CACHE_NAME` after `window.load` (`src/main.ts:1234`) has already fired once, `activate` deletes the previous `mouthlife-shell-*` cache and calls `clients.claim()`, while `main.ts` never re-posts `{ type: 'precache', urls }` on `controllerchange`—leaving `CACHE_NAME` with HTML only and zero JS/CSS for the next offline launch.
- **Suggested Fix:** Only commit a newly fetched HTML response to `CACHE_NAME` once every `<script src>` and `<link rel="stylesheet"|"modulepreload" href>` `/assets/*` bundle it references is verified in `CACHE_NAME` (and ignore `res.redirected`), avoid destructive `CACHE_NAME` bumps, and re-post `{ type: 'precache', urls }` on `navigator.serviceWorker` `controllerchange`.

---

### BUG-07 — macOS `InteractiveMetalSCNView` flips Y before `SCNView.unprojectPoint` / `hitTest`, inverting all 3D raycasting vertically
- **Platform(s):** macOS
- **Severity:** `user-visible bug`
- **Confidence:** `high`
- **Location:** `native-apple/MouthLifeApp/Render/MouthLife3DViewport.swift:289-301`, `319-320`, `native-apple/MouthLifeApp/Render/MouthLifeSceneController.swift:649`, `716-717`, `733`
- **Quoted Code:**
  ```swift
  // MouthLife3DViewport.swift:289-301 (#elseif os(macOS))
  override func mouseDown(with event: NSEvent) {
      let loc = convert(event.locationInWindow, from: nil)
      let pt = CGPoint(x: loc.x, y: bounds.height - loc.y)
      lastDragPoint = pt
      isRightDragging = false
      onPointerDown?(pt, bounds.size)
  }
  ```
- **Failure Scenario:** Verified against the macOS AppKit/SceneKit runtime: `SCNView` on macOS has `isFlipped == false` (`y = 0` at the bottom, `y = bounds.height` at the top), and both `scnView.unprojectPoint` (`MouthLifeSceneController.swift:716-717`) and `scnView.hitTest` (`:649, 733`) expect native unflipped AppKit view coordinates (`loc`). Because `InteractiveMetalSCNView` passes `pt.y = bounds.height - loc.y`:
  - Clicking/dragging near the top (north) of an Arcade or Pulp Rescue tooth steers HYDRA-1 to the bottom (south) and vice versa;
  - Right-clicking north of HYDRA-1 fires Floss south;
  - Clicking upper-jaw teeth on Home hits the lower jaw (or empty space);
  - Clicking Mohs crystals in the Cosmic Intro misses them vertically.
- **Suggested Fix:** Pass UIKit-top-left `pt` for camera-orbit deltas (`delta`), or convert back to `CGPoint(x: pt.x, y: scnView.bounds.height - pt.y)` under `#if os(macOS)` inside `MouthLifeSceneController`'s `hitTest` and `arcadeGroundPoint` (`unprojectPoint`) helpers.

---

### BUG-08 — Dual-WebGL2 context allocation in Finale can evict `#mouthlife-canvas` and trigger the terminal 10-second `graphicsFailureCard`
- **Platform(s):** Web, Android
- **Severity:** `user-visible bug`
- **Confidence:** `high`
- **Location:** `src/engine/render/SceneManager.ts:156-160`, `409-414`, `src/engine/render/FinaleStage3D.ts:1570`, `3279-3280`, `src/main.ts:144`
- **Quoted Code:**
  ```ts
  // SceneManager.ts:156-160
  private readonly lostWatchdog = new ContextLossWatchdog(
    CONTEXT_RESTORE_TIMEOUT_MS,
    () => this.markGraphicsFailed('context-timeout'),
    () => document.visibilityState === 'hidden'
  );

  // FinaleStage3D.ts:1570 & 3279
  this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  ...
  this.renderer?.dispose(); // never calls forceContextLoss()
  ```
- **Failure Scenario:** Clearing a city mounts `CityFinaleOverlay` (`30 s`, or `102 s` for `city+ending`), which allocates a **second** `THREE.WebGLRenderer` (with MSAA, HDR/PMREM cubemap, `GlowPass`, and float/half-float GPU stardust FBOs) while `SceneManager.renderer` keeps all of its GPU targets resident (`sceneHidden` only skips `renderFrame`). On mobile Safari or modest Android WebViews, allocating the second context evicts `#mouthlife-canvas` (`webglcontextlost`). Because `document.visibilityState` remains `'visible'`, `lostWatchdog` expires after `10 s` mid-finale and mounts the `z-index: 10000` `"3D Graphics Unavailable / Reload"` failure card right over the running celebration. Also `FinaleStage3D.dispose()` omits `forceContextLoss()`, keeping the second WebGL2 context alive until GC, and `graphicsFailureCard.ts:18` omits `.btn` on `.graphics-card-reload`.
- **Suggested Fix:** Include `this.isCoveredByFinale` in `ContextLossWatchdog`'s `isHidden` predicate so context eviction while `#mouthlife-canvas` is covered never trips the 10 s timeout, call `this.renderer?.forceContextLoss()` in `FinaleStage3D.dispose()`, and add `.btn` to `.graphics-card-reload`.

---

### BUG-09 — `WatchController.wentBackground()` races `WKExtendedRuntimeSession.start()` (`.notStarted`), pausing wrist-down brushes immediately after Start
- **Platform(s):** watchOS
- **Severity:** `user-visible bug`
- **Confidence:** `high`
- **Location:** `native-apple/MouthLifeWatch/WatchController.swift:201-209`, `374-383`
- **Quoted Code:**
  ```swift
  // WatchController.swift:201-205
  func wentBackground() {
      guard runtime?.state != .running, var r = engine, r.stage != .done, !r.paused, !r.awaitingStart else { return }
      WatchLog.note("background without runtime: pausing")
      _ = r.setPaused(true)
      set(r)

  // WatchController.swift:377-381
  if let runtime, runtime.state == .running || runtime.state == .scheduled { return }
  let session = WKExtendedRuntimeSession()
  session.delegate = self
  session.start()
  runtime = session
  ```
- **Failure Scenario:** Immediately after `session.start()`, `WKExtendedRuntimeSession.state` is `.notStarted` (`0`) for ~50–400 ms while WatchKit completes its async XPC handshake (`extendedRuntimeSessionDidStart`). When a user taps **Start** (or **Resume**) with toothbrush in hand and immediately drops their wrist, `scenePhase` hits `.background` while `runtime?.state == .notStarted` (`!= .running`). `wentBackground()` immediately pauses the brush and kills the clock (`stopClock()`), while 100 ms later `extendedRuntimeSessionDidStart` starts an idle extended-runtime session on a paused screen.
- **Suggested Fix:** Treat `runtime?.state == .notStarted` as active/starting in both `wentBackground()` (`guard runtime == nil || runtime?.state == .invalid`) and `beginRuntime()` (`if let runtime, runtime.state != .invalid { return }`), and if `didInvalidateWith` later reports start failure while `scenePhase == .background`, pause and checkpoint there.

---

### BUG-10 — Finale clock and haptics do not pause across app backgrounding or phone calls, skipping 30 s finales or desyncing 60 s recorded music from 3D visuals
- **Platform(s):** iOS, iPadOS, macOS, Web, Android
- **Severity:** `user-visible bug`
- **Confidence:** `high`
- **Location:** `native-apple/MouthLifeApp/UI/CityFinaleView.swift:211-221`, `256-257`, `native-apple/MouthLifeApp/Audio/NativeSoundEngine.swift:2203-2208`, `src/ui/CityFinaleOverlay.ts:671-673`, `704-709`, `src/engine/audio/SoundEngine.ts:195-206`
- **Quoted Code:**
  ```swift
  // CityFinaleView.swift:211-215
  @objc private func step() {
      guard let start else { return }
      let next = Date().timeIntervalSince(start)
      if next >= total { finish(); return }
  ```
  ```ts
  // CityFinaleOverlay.ts:671-673
  private elapsed(): number {
    return (performance.now() - this.startMs) / 1000;
  }
  ```
- **Failure Scenario:** If a player locks the phone, switches apps, or answers a 25 s call at `t = 5 s` of a finale:
  - **Web/Android:** `SoundEngine.syncHiddenState()` calls `ctx.suspend()`, freezing the recorded `finale_*.m4a` `AudioBufferSourceNode` at `5 s`, while `performance.now() - this.startMs` keeps advancing. Returning 25 s later either immediately calls `this.finish()` (skipping the rest of a 30 s city finale) or resumes the 60 s ending song at `5 s` while 3D visuals jump to `30 s` (25 s out of sync, with the song playing over the synth lullaby at `t = 60 s`).
  - **iOS/macOS:** `FinaleClock` advances wall-clock `Date().timeIntervalSince(start)` across backgrounding/calls (and during an iOS `.began` call interruption, `finalePlayer` is never paused in `NativeSoundEngine.swift:2203-2208` and `FinaleClock` keeps firing `HapticsEngine.shared.playFinaleTap` booms). Also on macOS, hiding/minimizing the app (`AppCoordinator.swift:2126-2139`) leaves music playing in the background.
- **Suggested Fix:** Pause `FinaleClock` / `CityFinaleOverlay` (`pausedAt` offset added to `start` / `startMs`) and pause `finalePlayer` on scene backgrounding, macOS app hide, and audio interruptions so the full 30 s / 72 s show resumes cleanly in exact A/V sync.

---

### BUG-11 — Android lacks `AudioManager` audio focus, has a `TextToSpeech` `onInit` assignment race, and leaves stages unpaused during `onPause` overlays
- **Platform(s):** Android
- **Severity:** `user-visible bug`
- **Confidence:** `high`
- **Location:** `android/app/src/main/java/org/mouthlife/plaque/MouthLifePlugin.java:63-107`, `229-233`, `394-400`, `src/main.ts:1154-1162`
- **Quoted Code:**
  ```java
  // MouthLifePlugin.java:63-67 & 105-107
  TextToSpeech instance = new TextToSpeech(appCtx, status -> {
      JSArray langs = new JSArray();
      synchronized (ttsLock) {
          if (status == TextToSpeech.SUCCESS && tts != null) { ... }
      }
  });
  synchronized (ttsLock) { tts = instance; }
  ```
- **Failure Scenario:**
  1. **Missing Audio Focus:** Neither `MainActivity` nor `MouthLifePlugin` requests or observes `AudioManager` audio focus. Incoming calls/alarms/assistants that appear as heads-up banners do not pause WebAudio/TTS, and `tts.speak` never requests `AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK` when a user listens to an external podcast while brushing.
  2. **TTS `onInit` race:** `tts = instance` (`:106`) is assigned *after* `new TextToSpeech(appCtx, listener)` (`:63`); if an OEM engine fires `onInit` before line 106 acquires `ttsLock`, `tts != null` at `:66` is `false`, leaving `ttsReady = false` permanently while emitting `ready: true` with an empty language list.
  3. **Split-screen / translucent overlay gap:** In `main.ts:1154-1162`, `onNativeLifecycleChanged(false)` (`MainActivity.onPause` without `onStop`, where `visibilityState` stays `'visible'`) mutes audio (`sound.setAppBackgrounded(true)`) without calling `activeTelemetryHud?.setPaused(true)`, leaving the 90 s Pulp Rescue timer and Mutans running silently behind system overlays.
- **Suggested Fix:** Assign `tts` inside `synchronized (ttsLock)` (or use a single-element holder/volatile reference) before `onInit` reads it, integrate `AudioFocusRequestCompat` for game audio and transient TTS ducking, and call `activeTelemetryHud?.setPaused(true)` inside `onNativeLifecycleChanged(false)`.

---

### BUG-12 — Android Backup File picker greys out `.mouthlife.json`, `AndroidManifest.xml` omits OpenGL ES 3.0 (`WebGL2`), and Android Back / `Escape` unpauses zoomed-in stages
- **Platform(s):** Android, Web
- **Severity:** `user-visible bug`
- **Confidence:** `high`
- **Location:** `src/ui/CompanionHubOverlay.ts:1501`, `1514`, `android/app/src/main/AndroidManifest.xml:5-8`, `src/main.ts:1131-1135`, `src/ui/TelemetryHudOverlay.ts:176-179`, `1528`
- **Quoted Code:**
  ```html
  <!-- CompanionHubOverlay.ts:1514 -->
  <input type="file" id="file-open-backup" accept=".json,application/json" hidden />
  ```
  ```ts
  // src/main.ts:1131-1134
  if ((currentMode === 'ARCADE' || currentMode === 'PULP_RESCUE') && activeTelemetryHud) {
    activeTelemetryHud.setPaused(!activeTelemetryHud.isPaused());
    syncBackIntercept();
    return;
  }
  ```
- **Failure Scenario:**
  1. **Unselectable `.mouthlife.json` on Android:** Capacitor's `BridgeWebChromeClient` maps `accept=".json,application/json"` via Android `MimeTypeMap` into `EXTRA_MIME_TYPES = ["application/json"]`. On Android 7–9 (`minSdk 24–28`) and on Android 10–16 when Downloads/WhatsApp/Drive labels `.mouthlife.json` as `application/octet-stream` or `text/plain`, `DocumentsUI` greys out the backup file so it cannot be tapped. (Line 1501 also tells Android users to `"download a .mouthlife.json snapshot"` even though `#btn-download-json` is hidden on native Android.)
  2. **Missing GLES 3.0 Play Store filter:** `three@0.174.0` requires WebGL2 (OpenGL ES 3.0), yet `AndroidManifest.xml` omits `<uses-feature android:glEsVersion="0x00030000" android:required="true" />`, allowing ES 2.0 `minSdk 24` devices to download ~84 MB only to hit `"MouthLife needs 3D graphics"`.
  3. **Unpausing while zoomed in:** While `zoomGuard` pauses stages when zoomed in and blocks backdrop-tap unpausing (`TelemetryHudOverlay.ts:1528`), pressing Android Back (`main.ts:1132`), `Escape` (`TelemetryHudOverlay.ts:178`), or Gamepad Start (`main.ts:463`) calls `setPaused(false)` while still zoomed in with controls off-screen. Also Android Back does nothing on `BrushAlong` `stageWait` cards (`BrushAlongOverlay.ts:455-458`).
- **Suggested Fix:** Omit or widen `accept` on Android (`*/*` or include `text/plain,application/octet-stream`), add `<uses-feature android:glEsVersion="0x00030000" android:required="true" />` to `AndroidManifest.xml`, block keyboard/Back/gamepad unpausing while `PAGE_ZOOMED_CLASS` is set, and settle-to-Hub on Android Back from `BrushAlong` `stageWait`.

---

### BUG-13 — TypeScript `WorldSession.findSmartFlossDirection()` omits intact biofilm bridges (twin drift vs Swift)
- **Platform(s):** Web, Android
- **Severity:** `user-visible bug`
- **Confidence:** `high`
- **Location:** `src/engine/sim/WorldSession.ts:905-951` vs `native-apple/Sources/MouthLifeCore/Sim/WorldSession.swift:1037-1045`
- **Quoted Code:**
  ```swift
  // WorldSession.swift:1037-1045 (present in Swift, missing in WorldSession.ts:922-948!)
  for b in bridges where b.intact {
      let mx = (b.a.x + b.b.x) * 0.5
      let mz = (b.a.z + b.b.z) * 0.5
      let d = hypot(mx - probePos.x, mz - probePos.z)
      if d < bestDist && d > 0.1 {
          bestDist = d
          bestDir = Vec2(x: (mx - probePos.x) / d, z: (mz - probePos.z) / d)
      }
  }
  ```
- **Failure Scenario:** When HYDRA-1 is `2.21u–4.0u` from an alley mouth or flanking an intact biofilm bridge (outside the `2.2u` zip-mouth snap radius, within the `4.0u` floss beam reach) and the player taps the Floss button or presses Spacebar without cursor aim, iOS/macOS smart-aims directly through the bridge midpoint (`+15` Surge, `+150 × synergy` technique points), whereas Web/Android fires blindly along `probeFacingRad`, misses the bridge, wastes the `1.6 s` cooldown, and triggers a floss-miss coaching toast.
- **Suggested Fix:** Add the identical `for (const b of this.bridges)` intact-bridge midpoint check to `WorldSession.ts:933`.

---

### BUG-14 — `CompanionArchSim` state transitions overwrite `lastEvaluatedEpochMs` without reconciling elapsed time, and future `recentTreatTimestampsMs` permanently lock out treat ion rewards
- **Platform(s):** All platforms
- **Severity:** `user-visible bug`
- **Confidence:** `high`
- **Location:** `src/engine/companion/CompanionArchSim.ts:69-71`, `110-116`, `131-134`, `173-179`, `native-apple/Sources/MouthLifeCore/Companion/CompanionArchSim.swift:95-97`, `199-211`, `native-apple/MouthLifeApp/AppCoordinator.swift:868`
- **Quoted Code:**
  ```ts
  // CompanionArchSim.ts:110-116 & 173-179
  static restoreFullSmoothBask(state: CompanionState, nowEpochMs = Date.now()): void {
    state.smoothnessIndex = 100; ...
    state.lastEvaluatedEpochMs = nowEpochMs; // never calls reconcileOfflineElapsed!
  }
  ...
  static applyMiniPolish(state: CompanionState, splatsCleared: number, nowEpochMs = Date.now()): number {
    if (splatsCleared <= 0) return 0;
    const before = state.smoothnessIndex;
    state.smoothnessIndex = Math.min(100, before + MINI_POLISH_SMOOTHNESS_PER_SPLAT * splatsCleared);
    state.lastEvaluatedEpochMs = Math.max(state.lastEvaluatedEpochMs, nowEpochMs);
    return state.smoothnessIndex - before;
  }
  ```
  ```swift
  // CompanionArchSim.swift:95-97 (also in CompanionArchSim.ts:94-96)
  state.recentTreatTimestampsMs = state.recentTreatTimestampsMs.filter { ts in
      nowEpochMs - ts < oneHourMs // negative (< oneHourMs) forever when ts > nowEpochMs!
  }
  ```
- **Failure Scenario:**
  1. `reconcileOfflineElapsed` (`:69-71`) intentionally leaves sub-ion fractional wait time (`< 10 min`) in `lastEvaluatedEpochMs`. Rubbing a sugar splat on Web (`main.ts:368`) or clearing an Arcade stage (`restoreFullSmoothBask`) overwrites `lastEvaluatedEpochMs = nowEpochMs` without calling `reconcileOfflineElapsed`, wiping carried idle ions (and on Web skipping active demineralization decay, while `AppCoordinator.swift:868` passes `nowEpochMs: nil`, causing TS/Swift drift). Also `SaveSystem.ts:recordMissionCompletion` omits `PULP_RESCUE` and `applyArcadeWorldClearPolish`, causing `main.ts:675-684` to double-save (`saveRevision + 2`) on Web Pulp Rescue.
  2. If a device clock was ever set ahead (or via Sync Code) when 3 treats were fed (`ts > nowEpochMs`) and then corrected back, `nowEpochMs - ts` is negative (`< 3_600_000`) forever, permanently blocking the `+5 F⁻` hourly treat bonus (`0 F⁻` on every treat).
- **Suggested Fix:** Call `reconcileOfflineElapsed` at the start of `restoreFullSmoothBask`, `applyMiniPolish`, and `resolvePulpRescue`; align `nowEpochMs` in `CompanionArchSim.swift` and `SaveSystem.ts:recordMissionCompletion`; and filter treat timestamps with `ts <= nowEpochMs && nowEpochMs - ts < 3_600_000`.

---

### BUG-15 — Cross-edition `ML2:` Sync Code & `SaveSystem` bugs: `saveRevision` freeze at `2^53` (bypassing M03 anti-refund), stuck cross-slot upgrades, and unpersisted cloud merge
- **Platform(s):** All platforms
- **Severity:** `user-visible bug`
- **Confidence:** `high`
- **Location:** `src/engine/persistence/SaveSystem.ts:146`, `270-281`, `873`, `1014`, `native-apple/Sources/MouthLifeCore/Persistence/SaveSystem.swift:554-561`, `992-999`
- **Quoted Code:**
  ```ts
  // SaveSystem.ts:146, 873 & 1014
  base.saveRevision = clampInt(obj.saveRevision, 1, Number.MAX_SAFE_INTEGER, 1);
  ...
  merged.saveRevision =
    Math.max(this.currentSave.saveRevision, imported.saveRevision, this.lastSeenSave?.saveRevision ?? 0) + 1;
  ...
  if (older.saveRevision >= newer.saveRevision || older.lastSavedEpochMs > newer.lastSavedEpochMs) return false;
  ```
  ```swift
  // SaveSystem.swift:995-998 (mutates currentSave without persistInternal!)
  currentSave = merged
  _ = checkThresholdAutoUnlocks()
  bus.emit(.saveUpdated(save: currentSave))
  return true
  ```
- **Failure Scenario:**
  1. Importing a Sync Code on Web/Android with `saveRevision = Number.MAX_SAFE_INTEGER` (`9007199254740991`, whereas Swift caps at `1_000_000_000`) sets `merged.saveRevision = 9007199254740992` (`2^53`), where `2^53 + 1 === 2^53` in IEEE-754 float—freezing `saveRevision` forever so re-importing an exported code always fails `isSupersededBy` and refills spent Fluoride Ions/Beacons/Overdrive infinitely.
  2. `SaveSystem.ts:270-281` and `:928-931` omit `UPGRADE_CATALOG`'s `slot === slot` check (unlike `SaveSystem.swift:554-561`), allowing a floss upgrade to become permanently stuck in the `brush` slot.
  3. `SaveSystem.swift:992-999` (`reconcileExternalStorageEvent`) updates `currentSave` in memory without calling `persistInternal(nowEpochMs:)`, losing merged progress if the app closes before another write.
- **Suggested Fix:** Cap imported counters at `1_000_000_000` in `SaveSystem.ts`, validate `upg.slot === slot` in `migrateSave` and `mergeSaves` on both editions, and call `persistInternal(nowEpochMs: nowEpochMs)` inside `SaveSystem.swift:reconcileExternalStorageEvent`.

---

### BUG-16 — Skipping mid-floss (when Rinse is on) shifts cross-midnight reward day to Day 2, and Watch drops `WatchBrushAck` on expired Start cards & cuts off `"Done"` speech
- **Platform(s):** iOS, iPadOS, macOS, watchOS, Web, Android
- **Severity:** `user-visible bug`
- **Confidence:** `high`
- **Location:** `src/ui/BrushAlongOverlay.ts:585`, `645-649`, `native-apple/MouthLifeApp/AppCoordinator.swift:1731-1740`, `native-apple/MouthLifeWatch/WatchController.swift:101-105`, `531-535`, `native-apple/MouthLifeWatch/WatchMusic.swift:88-93`, `151-155`
- **Quoted Code:**
  ```ts
  // BrushAlongOverlay.ts:585 & 645-649 (mirrored in AppCoordinator.swift:1731-1740 & WatchRitual.swift:252-255)
  this.lastStageEndedAtMs = Date.now() - this.clock.getPacerOverflowSec() * 1000;
  ...
  private skipFloss(): void {
    this.includeRinse = readIncludeRinse();
    if (this.includeRinse && !this.flossOnly) {
      this.completedFloss = false;
      this.holdAfterStage('rinse', false); // overwrites lastStageEndedAtMs with now!
  ```
  ```swift
  // WatchController.swift:101-105 & 534
  if r.expireWaitIfStale() != nil, let record = r.record {
      keep(record)
      ritual = r // engine remains nil!
      return
  }
  ...
  if engine?.sessionId.uuidString == ack.sessionId { self.ack = ack }
  ```
- **Failure Scenario:**
  1. **Cross-midnight reward shift:** With Rinse enabled, finishing the 2-minute brush at `23:58` (Day 1), starting Floss at `00:00:30` (Day 2), and tapping `Skip` mid-floss overwrites `stageEndedAt` with `00:00:40` even though floss was not completed—crediting the brush to Day 2 instead of Day 1 when Rinse is also skipped.
  2. **Dropped Watch reward ack & clipped `"Done"` speech:** Resuming an expired Start card on Watch (`WatchController.swift:101-105`) leaves `engine == nil`, so `received(_ ack:)` (`:534`) drops the iPhone's `+50 F⁻ ★` `WatchBrushAck` and displays `"Saved on watch"`. Also `WatchMusic.follow(.done)` (`WatchMusic.swift:88-93, 151-155`) calls `AVAudioSession.setActive(false)` right before or 1.3 s into `WatchVoice.say("Done")`, cutting off speech on wrist-down/Bluetooth routes. Also `RootContentView.swift:166` and `AppCoordinator.swift:552-567` leave `brushAfterHealthAnswer = true` if the first-brush Health alert is dismissed externally or re-entered via `mouthlife://brush`.
- **Suggested Fix:** Only advance `stageEndedAt` when a stage actually completes (still setting `stageWaitSince` to `now`), assign `engine = r` in `WatchController.resume()`, keep `WatchMusic`'s `AVAudioSession` active until speech finishes, and clear `brushAfterHealthAnswer` in `startBrushAlong()` / alert dismissal.

---

### BUG-17 — Structural localization bugs across all 7 non-English languages: garbled `"3 Wurzels"` / `"3本の根s"` plurals, ignored String Floss copy, glued English DOM/Swift strings, and wrong-locale fallback TTS
- **Platform(s):** All platforms
- **Severity:** `user-visible bug`
- **Confidence:** `high`
- **Location:** `native-apple/MouthLifeApp/UI/Sheets/DentalChartSheet.swift:205`, `native-apple/Sources/MouthLifeCore/Config/BrushCoachSystem.swift:361-414`, `src/config/brushCoach.ts:297-343`, `src/ui/TelemetryHudOverlay.ts:375`, `572`, `src/ui/MissionReportOverlay.ts:248`, `256`, `native-apple/MouthLifeApp/Audio/NativeSoundEngine.swift:1834`, `native-apple/MouthLifeWatch/WatchVoice.swift:14-18`
- **Quoted Code:**
  ```swift
  // DentalChartSheet.swift:205 -> "{0} root{1}": "{0} Wurzel{1}" / "{0}本の根{1}"
  Label(L10n.t("\(tooth.roots) root\(tooth.roots == 1 ? "" : "s")"), systemImage: "arrow.down.to.line")

  // BrushCoachSystem.swift:384-387 (ignores `style: FlossToolStyle` in all 7 non-English cases!)
  case .french:
      let arch = isUpper ? "PORTE-FIL • DENTS DU HAUT" : "PORTE-FIL • DENTS DU BAS"
      let step = stepIndex == 0 ? "GLISSEZ DOUCEMENT" : "INCLINEZ SUR CHAQUE PAROI"
      return (arch, step)
  ```
  ```ts
  // TelemetryHudOverlay.ts:375 (uppercasing before DOM insertion misses Title Case catalog keys!)
  const worldLabel = this.mode === 'PULP_RESCUE' ? '🚨 90s PULP RESCUE' : `🦷 ${this.session.cartridge.title.toUpperCase()}`;
  ```
- **Failure Scenario:**
  1. Inspecting any multi-rooted premolar/molar in the Apple 32-Tooth Chart displays **`"3 Wurzels"`** (`de`), **`"3本の根s"`** (`ja`), **`"3条牙根s"`** (`zh`), **`"3 뿌리s"`** (`ko`).
  2. Selecting **String Floss** in Settings in `es`, `fr`, `ja`, `zh`, `ko`, `pt`, or `de` changes the 3D prop to string floss, while the coaching banner still instructs **Floss Pick** (`ZAHNSEIDESTICK`, `フロスピック`, `牙线棒`, `치실 픽`, `PORTE-FIL`, `FIO COM HASTE`).
  3. Uppercased HUD stage titles (`TelemetryHudOverlay.ts:375`), digit-leading Pulp Rescue toast (`uiTranslator.ts:81`), glued score/almanac/sync/lab strings (`MissionReportOverlay.ts:248, 256`, `CompanionHubOverlay.ts:1265, 1270, 1305, 2237, 2283`, `HistoryAlmanacSheet.swift:56`), and all 32 `tooth.clinicalName` / `toothTypeLabel` strings (`CompanionHubView.swift:415`, `DentalChartSheet.swift:207, 301`) bypass translation and render English.
  4. When an iOS/watchOS device lacks a downloaded voice for the chosen language (`resolveVoice == nil` at `NativeSoundEngine.swift:1834` / `WatchVoice.swift:14`), `AVSpeechSynthesizer` falls back to the system voice (speaking mispronounced gibberish or ducking music silently for 5.5 s) instead of staying silent like Web/Android; and `WatchPhoneSettings` never syncs `isMuted` / `voiceCoachEnabled` to Apple Watch.
- **Suggested Fix:** Split `"1 root"` / `"{0} roots"`, add String Floss strings for all 7 non-English locales in `BrushCoachSystem.swift` & `brushCoach.ts`, wrap concatenated spans/parts individually (using CSS `text-transform: uppercase` for HUD titles and `[\p{L}\p{N}]` in `uiTranslator.ts:81`), add localized tooth-name composition, guard `guard let voice = resolveVoice(for: language) else { return }`, and sync `muted`/`voiceCoachEnabled` to Watch.

---

### BUG-18 — Accessibility & Reduce Motion gaps: 3D bursts/flashes/meteors ignore Reduce Motion, Native Floss ring lacks VoiceOver action, and `ParentGateView` clips at Accessibility Dynamic Type
- **Platform(s):** All platforms
- **Severity:** `user-visible bug`
- **Confidence:** `high`
- **Location:** `src/engine/render/EntityBatchRenderer.ts:808-860`, `native-apple/MouthLifeApp/Render/MouthLifeSceneController.swift:1205-1213`, `1293`, `src/ui/CityFinaleOverlay.ts:1791-1804`, `native-apple/MouthLifeApp/UI/ArcadeHudView.swift:751-795`, `native-apple/MouthLifeApp/UI/Sheets/CharitySheet.swift:253-313`, `native-apple/MouthLifeApp/UI/Sheets/ProfileAndSettingsSheet.swift:531`
- **Quoted Code:**
  ```swift
  // MouthLifeSceneController.swift:1205-1208 (no reducedMotion check -> triggers 0.25s white-cyan flash!)
  let sealAges = districtSealBirthSec.map { birth in
      birth >= 0 ? max(0, sceneNowSec - birth) : Float(-1)
  }

  // ArcadeHudView.swift:752-794 (ZStack + DragGesture with no .isButton trait or .accessibilityAction!)
  ZStack { ... }
  .gesture(DragGesture(minimumDistance: 0) ...)
  .accessibilityLabel(L10n.t("Floss & Floss Zip"))
  ```
- **Failure Scenario:**
  1. **Reduce Motion (`AGENTS.md` Rule 9: *"never flashes"*):** On Apple, sealing a district passes raw `age = 0` (`MouthLifeSceneController.swift:1206`), firing the `0.25 s` full-district flash & shockwave (`EnamelShaders.swift:929-932`, whereas Web sets `age = 99`), and Mutans/crystals/beacons keep hopping/spinning. On Web/Android, `EntityBatchRenderer.spawnBurst` and `spawnShatter` (`:808-860`) ignore `reducedMotion`, exploding flying 3D shards and radial particles on all 17 gameplay triggers. In the 2D finale fallback (`CityFinaleOverlay.ts:1791`, `CityFinaleView.swift:1302`), shooting `meteors` streak across the sky at `globalAlpha = 1` under Reduce Motion.
  2. **VoiceOver blocker:** Native `ArcadeHudView`'s Floss ring (`:752-795`) is a `ZStack` with a `DragGesture` and no `.isButton` trait or `.accessibilityAction`, making it impossible for VoiceOver players to fire Floss or Zip across interdental alleys.
  3. **Dynamic Type lockout:** `ParentGateView` (`CharitySheet.swift:253-313`) is a non-scrolling `VStack` locked to `.presentationDetents([.medium])` (`ProfileAndSettingsSheet.swift:268, 318, 531`); at `AX1`–`AX5` Dynamic Type, answer buttons clip off-screen, locking grown-ups out of Rinse, Reminders, Apple Health, Erase Save, and Charity links.
- **Suggested Fix:** Gate `spawnBurst`/`spawnShatter` and 2D `meteors` on `!reducedMotion`, pass `sealAge = 99` and `motionTime` under `reducedMotion` in `MouthLifeSceneController`, add `.accessibilityElement(children: .ignore).accessibilityAddTraits(.isButton).accessibilityAction { onFireFlossSmart() }` to the Floss ring, and wrap `ParentGateView` in a `ScrollView` with `.presentationDetents([.medium, .large])`.

---

### BUG-19 — ~150 ms pause at the start of every Finale (and mid-ending credit stalls) caused by un-prepared scene shaders/FBOs, premature clock start, and lazy render-thread relief builds
- **Platform(s):** All platforms
- **Severity:** `performance`
- **Confidence:** `high`
- **Location:** `native-apple/MouthLifeApp/UI/CityFinaleView.swift:377-384`, `native-apple/MouthLifeApp/Render/CityFinaleScene.swift:1198`, `1270`, `2468`, `2608-2613`, `src/engine/render/FinaleStage3D.ts:2156-2163`, `2642`, `2850`
- **Quoted Code:**
  ```swift
  // CityFinaleView.swift:379-383 (starts clock BEFORE FinaleSceneView mounts or compiles!)
  stage = built
  clock.begin()

  // CityFinaleScene.swift:1270, 2468 & 2608-2610
  _ = relief(worldIndex) // only 1 of 5 reliefs built up front!
  ...
  let r = relief(credit.worldIndex) // builds 4 city skyline reliefs lazily on render thread mid-ending!
  ...
  if !stage.stardustPreparables.isEmpty {
      view.prepare(stage.stardustPreparables, completionHandler: nil) // ignores stage.scene & callback!
  }
  ```
  ```ts
  // FinaleStage3D.ts:2157-2159 & 2850
  this.relief(this.worldIndex); // other 4 ending reliefs built lazily at line 2850!
  this.renderer.compile(this.scene, this.camera); // misses GlowPass FBOs + detached materials (molarBodyPristine, ledgeLit, buildCoin)
  ```
- **Failure Scenario:** At `t = 0` of every city finale and ending:
  - **Apple:** `CityFinaleView.onAppear` calls `clock.begin()` (`:382`) before `FinaleSceneView` mounts. `view.prepare` (`:2609`) only prepares `stardustPreparables`—ignoring `stage.scene`! Thus Frame 1 stalls ~150 ms (~15 late frames even with `--stardust=closed`) while Metal allocates HDR + 4× MSAA + Bloom render targets (`camera.wantsHDR = true`, `bloomIntensity = 0.9` at `:1204-1208`), prefilters the `256×128` `studioImage()` IBL cubemap (`:1198`), and compiles 10 custom `FinaleShaders` Metal pipeline states. Then during the 72 s ending, the other 4 cities' skyline `SCNGeometry` reliefs (`:2468`), `ledgeCoins` (`:2227`), and `flyingCoins` (`:2535`) build lazily on the render thread at each credit transition.
  - **Web/Android:** `renderer.compile(this.scene, this.camera)` misses `GlowPass` FBOs/shaders (allocated on Frame 1 in `draw()` at `:2642`), misses detached materials swapped in later (`molarBodyPristine`, `ledgeLit`, `buildCoin`), and leaves 4 ending reliefs (`:2850`) to build mid-show.
- **Suggested Fix:** Prebuild all reliefs needed by the show (`0..<5` for `ending` / `city+ending`) plus coin meshes during stage construction, warm `GlowPass` + detached materials up front on Web, and on Apple pass `[stage.scene] + detachedMaterials + stage.stardustPreparables` into `view.prepare(_:completionHandler:)`, calling `clock.begin()` inside the completion handler (with a 350 ms safety timeout; see also **OPT-04**).

---

### BUG-20 — Continuous 120 Hz render-thread heap allocations on Apple, 60–120 Hz `MutationObserver` Capacitor bridge spam on Android, and 60 Hz `devicemotion` drain while paused/hidden
- **Platform(s):** iOS, iPadOS, macOS, Web, Android
- **Severity:** `performance`
- **Confidence:** `high`
- **Location:** `native-apple/MouthLifeApp/Render/MouthLifeSceneController.swift:1205-1213`, `native-apple/MouthLifeApp/Render/EnamelShaders.swift:1782-1785`, `1826`, `src/main.ts:1115-1117`, `1171-1174`, `src/ui/TelemetryHudOverlay.ts:1444-1465`, `src/ui/BrushAlongOverlay.ts:231-234`
- **Quoted Code:**
  ```swift
  // MouthLifeSceneController.swift:1205-1213 (runs at 120 Hz on render thread!)
  let sealAges = districtSealBirthSec.map { birth in
      birth >= 0 ? max(0, sceneNowSec - birth) : Float(-1)
  }
  if sealAges != lastPushedSealAges {
      lastPushedSealAges = sealAges
      arcadeEnamelController.setDistrictSeals(ages: sealAges) // boxes NSValue(scnVector4:)!
  }
  ```
  ```ts
  // src/main.ts:1171-1174 (fires un-deduplicated Capacitor JNI RPC on EVERY class/DOM change!)
  const obs = new MutationObserver(() => syncBackIntercept());
  obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  ```
- **Failure Scenario:**
  1. **Apple 120 Hz render-thread heap churn:** Once a single district is sealed, `districtSealBirthSec.map` allocates a new heap `[Float]` every 120 Hz frame, and `sealAges != lastPushedSealAges` is `true` forever, boxing a new `NSValue(scnVector4:)` every frame (`EnamelShaders.swift:1826`) even though the shader (`:1003`) stops animating once `age >= 1.5`! `updateFrameUniforms` (`:1782`), `updateGingivaMaterial` (`:1534`), and `updateEarthGlobeTime` (`:1559`) also box `NSValue`s at 120 Hz (even while paused).
  2. **Android 60–120 Hz JNI spam:** `obs` watches every `class` and `childList` mutation across `document.body`, and `setNativeBackIntercept` never memoizes the last boolean—firing **60–120+ JNI/UI-thread round-trips/sec** during gameplay (compounded by `TelemetryHudOverlay.ts:1457` rewriting hidden `pauseSummary.innerHTML` at 10 Hz while unpaused).
  3. **Hardware IMU drain:** `BrushAlongOverlay.ts:231` leaves `window.addEventListener('devicemotion', ...)` active at 60 Hz when Rinse is paused or backgrounded.
- **Suggested Fix:** Replace `sealAges: [Float]` with `SIMD4<Float>` clamped at `2.0` (stopping `NSValue` updates after `1.5 s` and while paused), memoize `lastBackIntercept` in `setNativeBackIntercept` + guard `if (this.paused && pauseSummary)` in `TelemetryHudOverlay`, and unbind `devicemotion` on pause/hide.

---

### BUG-21 — Leftover TestFlight diagnostics survive App Store `Erase Save`, Privacy Notices name the wrong Erase Save menu per platform, and `window.__MOUTHLIFE_DEBUG__` ships in prod
- **Platform(s):** All platforms
- **Severity:** `minor`
- **Confidence:** `high`
- **Location:** `native-apple/MouthLifeApp/Sync/AppDiagnostics.swift:66-68`, `327-335`, `src/ui/privacyNotice.ts:28`, `public/privacy.html:116-118`, `src/main.ts:1190-1215`
- **Quoted Code:**
  ```swift
  // AppDiagnostics.swift:66-68 & 327-335
  let dir = Self.isTestBuild ? TestDiary.defaultDirectory() : nil
  directory = dir
  ...
  func eraseEverything() {
      ...
      guard let directory else { return } // skips deleting MouthLifeDiagnostics in App Store builds!
  ```
- **Failure Scenario:**
  1. When a TestFlight tester upgrades to the App Store build (`Self.isTestBuild == false`), `Application Support/MouthLifeDiagnostics/` (`diary.txt` + MetricKit `report-*.json` stack traces) remains in the app container, and tapping **Erase Save** returns early at `guard let directory else { return }` without deleting it.
  2. In-app `src/ui/privacyNotice.ts:28` tells Web/Android users to erase data `"in Settings"` (where no Erase button exists; it is in `☁️ Sync`), whereas `public/privacy.html:116-118` claims to cover iOS and tells users to look in `☁️ Sync` (on iOS/macOS it is in `Settings`).
  3. `src/main.ts:1190-1215` exposes `window.__MOUTHLIFE_DEBUG__` unconditionally in production Web and Android Play Store bundles.
- **Suggested Fix:** Unconditionally `removeItem` on the `MouthLifeDiagnostics` path inside `AppDiagnostics.eraseEverything()`, align `privacyNotice.ts` and `public/privacy.html` with each platform's menu, and gate `window.__MOUTHLIFE_DEBUG__` on `import.meta.env.DEV || diary.TEST_BUILD`.

---

### BUG-22 — Flagship 600-ion `bicarb_buffer_jet` upgrade has near-zero gameplay effect, `MissionReportView` violates `AGENTS.md` Rule 6 (`MLHomeButtonStyle`), and Today Widget shows a past `.next` time when `morning < 5:00 AM`
- **Platform(s):** All platforms
- **Severity:** `minor`
- **Confidence:** `high`
- **Location:** `src/engine/surface/OralSurfaceGrid.ts:525`, `native-apple/Sources/MouthLifeCore/Surface/OralSurfaceGrid.swift:682`, `native-apple/MouthLifeApp/UI/MissionReportView.swift:195-202`, `native-apple/Sources/MouthLifeCore/Widget/WidgetSnapshot.swift:224-228`
- **Quoted Code:**
  ```ts
  // OralSurfaceGrid.ts:525 (sole effect of 600-ion bicarb_buffer_jet across both engines!)
  chemistry.triggerSalivaSpring(cx, cz, radius, hasBicarbUpgrade ? 7.2 : 7.05);
  ```
  ```swift
  // MissionReportView.swift:196-201 (violates AGENTS.md Rule 6 requiring MLHomeButtonStyle)
  Button { onReturnToHub() } label: {
      Label(L10n.t("Arch Hub"), systemImage: "house.fill")
  }
  .buttonStyle(MLGlassPillButtonStyle())
  ```
- **Failure Scenario:**
  1. `bicarb_buffer_jet` costs `600 F⁻` (tied for the most expensive upgrade in the Lab), yet base Rinse *already* resets pH to `7.05`, clears acid pools, cancels 36 s of Stephan acid, and triggers 8 s Fluorapatite infusion; raising `targetPh` from `7.05` → `7.2` decays in `3.75 s` and does not soothe World 2 `gumIrritation` (`sootheGumAmount: 0`).
  2. `MissionReportView.swift:201` styles the Home button with `MLGlassPillButtonStyle()` instead of `MLHomeButtonStyle()` (`AGENTS.md` Rule 6) and crams 3 buttons into a non-wrapping `HStack` (`fr`/Dynamic Type overflow); similarly `BrushOverviewPanel` and Tabletop `duoBrushPage` (`RootContentView.swift:35-42, 80-104`) ignore `pacerAwaitingStage` on Start cards.
  3. In `WidgetSnapshot.swift:224-228`, if a user sets `morning` before `5:00 AM` (e.g. `04:30`) after brushing the previous evening, `todayStatus(at: 04:35)` returns `.next(today 04:30)` (in the past) instead of `.due`.
- **Suggested Fix:** Give `bicarb_buffer_jet` a meaningful twin-synced boost (e.g. `sootheGumAmount = 0.65` + `1.2×` rinse radius or longer fluorapatite infusion), apply `MLHomeButtonStyle()` + `ViewThatFits` in `MissionReportView` (and pass `pacerAwaitingStage` to `BrushOverviewPanel`), and guard `if now < nextMorning` in `WidgetSnapshot.todayStatus`.

---

## 2. Optimizations

| ID & Category | Where | Expected Gain | Risk | How to Measure |
| :--- | :--- | :--- | :--- | :--- |
| **OPT-01 — App Size & Memory:** Transcode bundled 48 kHz stereo music from 248–291 kbps AAC-LC to 128 kbps AAC-LC (or 96 kbps Opus `.ogg` on Web/Android) | `native-apple/MouthLifeApp/Music/*.m4a` (16 files = **79.47 MB**, **94.85%** of the 83.79 MB Android `.aab`), `vite.config.ts` (`copyBundledMusic`), `android/app/build.gradle:25` | Cuts Android release bundle from **83.79 MB → ~42.8 MB (-41 MB / -49%)** at 128 kbps AAC-LC (or **~33.2 MB / -60%** at 96 kbps Opus, already supported by `MouthLifeWebViewClient.java:230`), cuts Apple app download by **~41 MB**, and reduces audio streaming I/O with zero change to 30 s / 60 s cue timing | **Low** — keep identical sample count/container priming so loop & finale sync points remain sample-accurate | `ls -lh app-release.aab`, `bundletool get-size total`, Xcode `.ipa` App Thinning Size Report, and ABX listening + finale cue sync check |
| **OPT-02 — App Size & Cold Launch:** Enable R8 shrinking (`minifyEnabled true` + `shrinkResources true`) and strip PWA-only files from Android assets | `android/app/build.gradle:28-31` (`classes.dex` = 7.13 MB raw / 2.49 MB compressed), `scripts/android-sync.mjs` (`og-card.png`, `sw.js`, `manifest.webmanifest`, `apple-touch-icon.png`, `icon-*.png`, unused `res/drawable*/splash.png`) | Saves **~2.1–2.3 MB compressed** in `.aab`/`.apk` (~5 MB uncompressed DEX on disk) and speeds Android cold-start DEX verification | **Low–Medium** — add `@Keep` / `proguard-rules.pro` rules for `org.mouthlife.plaque.**` and `com.getcapacitor.**` and smoke-test release APK | `bundletool get-size total` and `adb shell am start -W -S org.mouthlife.plaque/.MainActivity` (`TotalTime`) |
| **OPT-03 — Stage-Load Time, CPU & Memory:** Pre-bake 60 Hz `SunoEnvelopeTrack` binaries at build time instead of runtime full-song AAC decoding | `native-apple/MouthLifeApp/Audio/NativeSoundEngine.swift:1717-1807` (`analyzeTrackEnvelope` decodes ~28M `Float32` PCM samples per 4-min song on `.userInitiated` queue + sorts `rawBins` 3×) | Eliminates **100% of runtime full-song AAC decoding (~40–120 ms CPU burst + several MB of transient `rawBins`/`active` heap per track)** when entering stages, replacing it with a single ~90 KB `Float16` bundle asset for all 10 tracks | **Very Low** — deterministic offline script using the exact same `alphaLow`/`alphaMid`/`p95Scale` math | Instruments Time Profiler & Allocations on `SunoStreamDeck` queue during cold stage entry |
| **OPT-04 — Launch / Transition Latency:** Pre-warm `FinaleScene3D` asynchronously when stage cleanliness passes ~92% and gate clock on `SCNView.prepare` | `native-apple/MouthLifeApp/AppCoordinator.swift` (on snapshot `cleanlinessPct >= 92`), `CityFinaleView.swift:377-384`, `CityFinaleScene.swift:2608-2613` | Eliminates the **~150 ms opening hitch** and mid-ending credit stalls completely: reliefs, coins, and `studioImage()` are already built before 100% stage clear, and Metal pipelines compile before `t = 0` | **Low** — cancel/discard pre-warmed struct if player exits to Hub without clearing | Compare `TestDiary` `finaleFrames` (`late`, `stalls`, `longestMs`) across all 5 cities and `city+ending` |
| **OPT-05 — 60 Hz CPU & GPU Bandwidth:** Sub-region dirty-rect tracking in `OralChemistrySim` + `hasActiveDeviation` parity in TypeScript | `native-apple/Sources/MouthLifeCore/Surface/OralSurfaceGrid.swift:868-877`, `OralChemistrySim.swift:352-358, 380-430`, `src/engine/surface/OralChemistrySim.ts:179-205` | Stops `chemDirty` from forcing full 32,768-cell (131 KB) RGBA repacks + `MTLTexture.replace` in Worlds 1 & 5 (where `bChannelMode` ignores chemistry) and cuts World 4 uploads by **~90%**; caches `maxGumIrritation` in `O(1)` (saving 32,768 float reads/tick in `makeSnapshot()`); ports `hasActiveDeviation` to TS (saving **3.9M float reads/sec** in idle/World 1/5 stages) | **Low** — pure data-locality optimization; verify pH/gum shader visuals in Worlds 2, 3, and 4 | Instruments System Trace / Metal System Trace (`MTLTexture.replace` bytes/sec) and Chrome DevTools Performance scripting ms/frame |
| **OPT-06 — 60/120 Hz CPU & Allocations:** Remove per-step simulation/UI allocations (`sites.filter`, `CollisionSystem` tuple arrays, `SessionSnapshot` CoW copies, `DateFormatter`s) | `WorldSession.ts:1213` & `WorldSession.swift:1318`, `CollisionSystem.ts:283` & `CollisionSystem.swift:323`, `ProfileAndSettingsSheet.swift:548-551`, `WidgetCopy.swift:54-77` | Eliminates **360+ array allocations/sec** in simulation, avoids Swift CoW heap copies across render/main threads on every 60 Hz step, stops **60–120 ICU `DateFormatter` allocations/sec** while dragging Settings volume sliders, and cuts **72–144 `DateFormatter` allocations** per WidgetKit timeline reload | **Very Low** — mechanical refactors preserving exact outputs | Xcode Instruments Allocations (Transient heap / `malloc` count per second during Arcade play & Settings slider drag) |
| **OPT-07 — GPU Draw Calls:** Merge `CitySkylineBackdrop` static light buckets into 1 geometry with `aBucketId` vertex attribute + `uniform float uLevels[24]` | `src/engine/render/CitySkylineBackdrop.ts:150-173`, `src/engine/render/SceneManager.ts:899-905` | Cuts `SceneManager.lastDrawCalls` from **~33 → ~13–15** (satisfying `SceneManager.ts:904`'s `< 25` draw-call budget!) and saves **~36–40 actual WebGL draw calls/frame** because `GlowPass.prepare()` renders the scene a second time | **Low** — identical flat/stepped skyline lighting math in vertex shader | `window.__MOUTHLIFE_DEBUG__.getDrawCalls()` across all 5 cities on `medium`/`ultra` tiers |
| **OPT-08 — GPU Fragment Fill & Thermal:** Skip non-emissive 3D-noise meshes in `GlowPass.prepare()` and honor `QualityTier` in `FinaleStage3D` | `src/engine/render/GlowPass.ts:139-142`, `src/engine/render/FinaleStage3D.ts:1570`, `1601`, `2619-2628` | Cuts `GlowPass` fragment ALU by **~25–35%** (avoiding re-shading procedural 3D noise on non-blooming gingiva/shadowed surfaces) and reduces Finale fragment load by up to **4×** (plus zero 4× MSAA resolve) on `low`-tier mobile GPUs | **Low–Medium** — verify fluorapatite/neon highlights bloom identically on `medium`/`ultra` | Chrome/WebView `EXT_disjoint_timer_query_webgl2` GPU frame time, `adb shell dumpsys gfxinfo`, and `diary.finaleFrames` |
| **OPT-09 — Battery & Heat:** Stop idle Android bridge RPCs, hidden HUD DOM rebuilds, paused IMU listeners, and 1 Hz Watch `mediaserverd` queries | `src/engine/nativePlatform.ts:93-95`, `src/main.ts:1172`, `TelemetryHudOverlay.ts:1445`, `BrushAlongOverlay.ts:231`, `WatchMusic.swift:65-66` | Eliminates **10,000+ JNI/UI-thread Capacitor calls** and **1,800 hidden DOM + `UiTranslator` passes** per 3-minute Android stage, halts 60 Hz gyroscope fusion when Rinse is paused/hidden, and reduces watchOS `mediaserverd` IPC wakeups during wrist-down brushing | **Very Low** | Android Studio Profiler (`CapacitorPlugins` + `SensorManager` + `main` thread) and Xcode Watch Energy Gauge |
| **OPT-10 — Memory:** Release main-scene transient FBOs while covered by Finale and use single-pass clone in `SaveSystem.ts` | `src/engine/render/SceneManager.ts` (`GlowPass` / `SunShadowPass` when `sceneHidden`), `FinaleStage3D.ts:3279`, `src/engine/persistence/SaveSystem.ts:955-961` | Frees off-screen shadow/bloom VRAM during the 30 s–102 s dual-renderer Finale (preventing mobile OOM/context eviction) and halves main-thread JSON serialization/GC work on every `saveSys.save()` | **Very Low** | Chrome Memory / WebGL FBO inspector during `city+ending` and `performance.now()` over 1,000 `save()` calls |

---

## 3. The Five Things to Fix First — and Why

1. **Eliminate the Apple audio-queue & render-thread memory-safety races (`BUG-01`, `BUG-02`, `BUG-03`)**
   - **Why first:** Concurrent unsynchronized ARC struct mutations (`activeTheme`, `currentChord`) between `sequencerQueue` and `MainActor`, `setMode` mutating SceneKit/multi-word state concurrently with the 120 Hz render thread, and unclamped `HKCategorySample` durations are real production crash vectors (`EXC_BAD_ACCESS` and uncatchable Objective-C exceptions) that cannot be caught by recovery UI once triggered.
2. **Make PWA Service Worker HTML/bundle caching atomic and preserve `/assets/*` across updates (`BUG-06`)**
   - **Why second:** MouthLife is specifically built for dead-zone bathroom play from a Home Screen icon. Overwriting cached `index.html` before its new hashed JS/CSS chunks are cached—or wiping cached chunks on a `CACHE_NAME` bump—permanently bricks offline launch into a blank screen until the user has strong Wi-Fi again.
3. **Fix the inverted Y-axis in macOS `InteractiveMetalSCNView` (`BUG-07`)**
   - **Why third:** Flipping `pt.y` before AppKit `SCNView.unprojectPoint` and `hitTest` breaks core interaction on Mac across every 3D screen at once (inverted north/south HYDRA-1 steering and right-click floss aim, inverted upper/lower tooth rubbing on Home, and missed crystal taps in Cosmic Intro) with a ~6-line coordinate fix.
4. **Fix the ~150 ms Finale opening stall and mobile dual-WebGL2 context eviction (`BUG-19`, `BUG-08`, `BUG-10`)**
   - **Why fourth:** City finales and the 72 s campaign ending are the emotional payoff of clearing a city. Prebuilding reliefs/coins, waiting on `SCNView.prepare` / warming `GlowPass` before starting `FinaleClock`, pausing `ContextLossWatchdog` while `#mouthlife-canvas` is covered, calling `forceContextLoss()` on teardown, and pausing the show clock across backgrounding/calls makes every celebration start butter-smooth and prevents false `"3D Graphics Unavailable"` cards mid-finale.
5. **Close the child-safety/privacy `Erase Save` gap on Web/Android and the wrist-down Start race on Apple Watch (`BUG-05`, `BUG-09`, plus `OPT-01` audio size win)**
   - **Why fifth:** Adding `askGrownUp` + full key/copy cleanup to Web/Android `Erase Save` prevents both accidental 2-tap save destruction by young children and leftover `displayName` / age-6+ fluoride-rinse carryover, while treating `WKExtendedRuntimeSession.state == .notStarted` as active fixes hands-free Apple Watch brushing for anyone who drops their wrist right after tapping Start. (Pairing this pass with **OPT-01** also cuts ~41–50 MB off the Android and Apple app downloads immediately.)
