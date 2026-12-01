# MouthLife Pre-Release Review (App Store & Google Play)

All 12 findings below were verified directly against the working tree on disk (read-only; no tests or builds were run).

---

### 1. Closing the Mac window leaves MouthLife running headless with music still playing
- **Severity:** `blocker`
- **Location:** [MouthLifeApp.swift:9-19](../../native-apple/MouthLifeApp/MouthLifeApp.swift#L9-L19), [NativeSoundEngine.swift:2349-2355](../../native-apple/MouthLifeApp/Audio/NativeSoundEngine.swift#L2349-L2355), [AppDiagnostics.swift:189-213](../../native-apple/MouthLifeApp/Sync/AppDiagnostics.swift#L189-L213)
- **What a user or App Review would see:** On macOS, clicking the red close button (`×`) or pressing `⌘W` closes the game window, **does not quit the app**, removes `File > New Window` from the menu bar, and **keeps the game's music playing** with nothing on screen until the user quits (`⌘Q`) or clicks the Dock icon. Mac App Store Review (Guideline 4 / 2.1) routinely tests closing the main window on single-window games.
- **Exact trigger:** Launch MouthLife on macOS so music is playing, then click the window's red close button (`×`) or press `⌘W` while MouthLife remains the frontmost menu-bar app.
- **Quoted code:**
  ```swift
  // MouthLifeApp.swift:9-18
  #if os(macOS)
  // One game, one window. A second window would share the one camera, show a second pause card
  // and start the finale song twice, so the Mac gets no File > New Window; closing the window
  // quits the app (and its music) instead of leaving it running with nothing to see.
  Window("MouthLife", id: "main") {
      root
          .frame(minWidth: 800, minHeight: 600)
  }
  .windowResizability(.contentMinSize)
  .defaultSize(width: 1280, height: 800)
  ```
  ```swift
  // NativeSoundEngine.swift:2349-2351
  @MainActor public static var macAppIsAway: Bool {
      NSApp.isHidden || NSApp.windows.contains { $0.isMiniaturized }
  }
  ```
  *(In SwiftUI/AppKit, `Window("MouthLife", id: "main")` only suppresses `File > New Window`; without `NSApplicationDelegate.applicationShouldTerminateAfterLastWindowClosed(_:) -> Bool` returning `true`, closing the window neither quits the app nor flips `macAppIsAway`.)*
- **Suggested fix:** Add `#if os(macOS)` `@NSApplicationDelegateAdaptor(MacAppDelegate.self)` on `MouthLifeApp` with `final class MacAppDelegate: NSObject, NSApplicationDelegate { func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true } }`.

---

### 2. App Store Description omits Apple Health integration despite `com.apple.developer.healthkit` entitlement (Guideline 2.5.1)
- **Severity:** `blocker`
- **Location:** [listing.md:17-42](../../store/app-store/listing.md#L17-L42), [listing.md:62-65](../../store/app-store/listing.md#L62-L65), [MouthLifeApp.entitlements:5-8](../../native-apple/MouthLifeApp/MouthLifeApp.entitlements#L5-L8), [Info.plist:47-50](../../native-apple/MouthLifeApp/Info.plist#L47-L50)
- **What a user or App Review would see:** App Store Review Guideline **2.5.1** mandates: *"Apps using the HealthKit framework must indicate integration with the Health app in their marketing text and must clearly identify the HealthKit functionality in the app’s user interface."* The iOS/iPadOS binary ships with `com.apple.developer.healthkit = true` and prompts for HealthKit access before the first brush, yet `store/app-store/listing.md` never mentions Apple Health anywhere in Promotional Text, Description, or App Review Notes—triggering a standard Guideline 2.5.1 metadata rejection.
- **Exact trigger:** Submit the iOS/iPadOS build signed with `MouthLifeApp.entitlements` alongside the text in `store/app-store/listing.md`.
- **Quoted code:**
  ```xml
  <!-- MouthLifeApp.entitlements:5-8 -->
  <key>com.apple.developer.healthkit</key>
  <true/>
  <key>com.apple.developer.healthkit.access</key>
  <array/>
  ```
  ```markdown
  <!-- store/app-store/listing.md:25-26 -->
  BRUSH ALONG
  The 2-Minute Brush guides you around your mouth one quarter at a time, with chimes and a calm voice, so you can follow along with your iPhone or iPad on the counter. Then floss with a guided pick or string, and a fluoride rinse if a grown-up turns it on. Stopped early? It still counts as a good try.
  ```
- **Suggested fix:** Add one sentence to `BRUSH ALONG` (or `ON ALL YOUR DEVICES`) and to **App Review Notes** in `store/app-store/listing.md` stating that MouthLife can optionally save completed brushing sessions as Toothbrushing to Apple Health on iPhone and iPad (and never reads Health data).

---

### 3. Widget extension `PrivacyInfo.xcprivacy` declares empty `NSPrivacyAccessedAPITypes` while statically linking `MouthLifeCore`'s `UserDefaults` wrapper (`ITMS-91053`)
- **Severity:** `blocker`
- **Location:** [PrivacyInfo.xcprivacy:11-12](../../native-apple/MouthLifeWidgets/PrivacyInfo.xcprivacy#L11-L12), [MouthLifeWidgets.swift:1](../../native-apple/MouthLifeWidgets/MouthLifeWidgets.swift#L1), [project.pbxproj:810-814](../../native-apple/MouthLife.xcodeproj/project.pbxproj#L810-L814), [SaveSystem.swift:43-88](../../native-apple/Sources/MouthLifeCore/Persistence/SaveSystem.swift#L43-L88)
- **What a user or App Review would see:** App Store Connect scans every embedded `.appex` binary independently against that extension's own `PrivacyInfo.xcprivacy`. `MouthLifeWidgets` imports `MouthLifeCore`, which defines `public final class UserDefaultsSaveStorage: SaveStorageBackend` calling `UserDefaults.standard`, `defaults.string(forKey:)`, `defaults.set(_:forKey:)`, and `defaults.removeObject(forKey:)`. Because Swift emits protocol conformance metadata for `public` conformances in static SwiftPM libraries, `NSUserDefaults` symbol references retained in `MouthLifeWidgets.appex` against an empty `NSPrivacyAccessedAPITypes` array risk automated upload rejection **`ITMS-91053: Missing API declaration`**.
- **Exact trigger:** Archive `MouthLife` (iOS) with embedded `MouthLifeWidgets.appex` and upload to App Store Connect.
- **Quoted code:**
  ```xml
  <!-- native-apple/MouthLifeWidgets/PrivacyInfo.xcprivacy:11-12 -->
  <key>NSPrivacyAccessedAPITypes</key>
  <array/>
  ```
  ```swift
  // SaveSystem.swift:43-52 (linked into MouthLifeWidgets via MouthLifeCore)
  public final class UserDefaultsSaveStorage: SaveStorageBackend {
      private let defaults: UserDefaults
      private let ubiquitousStore: NSUbiquitousKeyValueStore?

      public init(
          defaults: UserDefaults = .standard,
  ```
- **Suggested fix:** Add `NSPrivacyAccessedAPICategoryUserDefaults` (`CA92.1`) to `native-apple/MouthLifeWidgets/PrivacyInfo.xcprivacy` (matching `MouthLifeApp/PrivacyInfo.xcprivacy`), or split widget snapshot types out of `MouthLifeCore` so `MouthLifeWidgets` does not link `UserDefaultsSaveStorage`.

---

### 4. Privacy Policy and in-app notice contradict actual Apple Health prompt behavior (Ages 6+ / iPadOS) and misstate Android's Erase Save location
- **Severity:** `important`
- **Location:** [privacy.html:88](../../public/privacy.html#L88), [privacy.html:111-118](../../public/privacy.html#L111-L118), [ProfileAndSettingsSheet.swift:581](../../native-apple/MouthLifeApp/UI/Sheets/ProfileAndSettingsSheet.swift#L581), [privacyNotice.ts:28](../../src/ui/privacyNotice.ts#L28), [AppCoordinator.swift:588-590](../../native-apple/MouthLifeApp/AppCoordinator.swift#L588-L590), [AppCoordinator.swift:1514-1524](../../native-apple/MouthLifeApp/AppCoordinator.swift#L1514-L1524), [CompanionHubOverlay.ts:1725](../../src/ui/CompanionHubOverlay.ts#L1725)
- **What a user or App Review would see:**
  1. All three copies of the privacy policy (`public/privacy.html`, `ProfileAndSettingsSheet.swift`, `src/ui/privacyNotice.ts`) state: *"On iPhone, a grown-up can choose to save each brush to Apple Health"*. Per the owner's intentional UX change (`AGENTS.md` §2.1), tapping **2-Min Brush** for the first time—or tapping the red heart on the brush screen—offers `"Save brushes to Apple Health?"` → `"Yes, Save to Health"` **with no grown-up gate**, and runs on **both iPhone and iPad** (iPadOS 17+ supports HealthKit). In an Ages 6+ app (`Games ▸ Family` secondary category), claiming in the privacy policy that HealthKit is gated behind a grown-up when the first-brush prompt is ungated is a Guideline **5.1.1 / 5.1.3 / 1.3** rejection risk.
  2. `public/privacy.html:88` says `"Applies to Web, iOS & Android builds"` (omitting iPadOS, macOS, and watchOS), and lines 116–118 state *"in the app it is in **Settings**"* for **Erase Save**—whereas in the **Android Play Store app**, Erase Save is under **☁️ Sync** (`#btn-reset-save`), not Settings.
- **Exact trigger:** App Review or Google Play review compares `https://jbrick2070.github.io/MouthLife/privacy.html` (and the in-app Privacy Policy sheet) against tapping `2 min Brush` on a fresh install or locating Erase Save on Android.
- **Quoted code:**
  ```swift
  // ProfileAndSettingsSheet.swift:581 (identical in public/privacy.html:111 & src/ui/privacyNotice.ts:28)
  ("Everything stays on this device", "... On iPhone, a grown-up can choose to save each brush to Apple Health; MouthLife never reads health data."),
  ```
  ```swift
  // AppCoordinator.swift:1514-1524 (ungated prompt on both iPhone and iPad)
  private func startBrushAskingHealthFirst() {
      guard HealthBrushLog.isAvailable, !healthAsked, !healthLogOn, healthPrompt == nil else {
          startBrushAlong()
          return
      }
      ...
      healthPrompt = HealthBrushLog.isDenied ? .denied : .ask
  }
  ```
  ```html
  <!-- public/privacy.html:116-118 -->
  In the web game it is under <strong>☁️ Sync</strong> (Erase Save); in the app it is in <strong>Settings</strong>.
  ```
- **Suggested fix:** Update the privacy text in `public/privacy.html`, `ProfileAndSettingsSheet.swift`, `src/ui/privacyNotice.ts`, and `src/i18n/` so the Health sentence accurately describes the optional iPhone/iPad Apple Health prompt (without claiming every Health prompt has a grown-up gate), include iPadOS/macOS/watchOS in the `privacy.html` subtitle, and clarify that Erase Save is in **Settings** on Apple devices and under **☁️ Sync** on Web and Android.

---

### 5. Android `AndroidManifest.xml` omits OpenGL ES 3.0 requirement, allowing Google Play installs on devices that cannot run Three.js `r174`
- **Severity:** `important`
- **Location:** [AndroidManifest.xml:1-60](../../android/app/src/main/AndroidManifest.xml#L1-L60), [variables.gradle:2](../../android/variables.gradle#L2), [package.json:22](../../package.json#L22), [main.ts:137-141](../../src/main.ts#L137-L141)
- **What a user or App Review would see:** Because `minSdkVersion = 24` (Android 7.0) and `AndroidManifest.xml` declares no `<uses-feature android:glEsVersion="..." />`, Google Play will allow installation on older/budget OpenGL ES 2.0 phones and tablets. Three.js `^0.174.0` requires WebGL2 (OpenGL ES 3.0; WebGL1 was removed in `r163`), so every user on an ES 2.0 device opens the newly installed Play Store app directly onto `"This device's graphics can't run MouthLife."` with nothing playable.
- **Exact trigger:** Install the Android AAB from Google Play on an Android 7+ device whose GPU only supports OpenGL ES 2.0.
- **Quoted code:**
  ```groovy
  // android/variables.gradle:2
  minSdkVersion = 24
  ```
  ```json
  // package.json:22
  "three": "^0.174.0"
  ```
  ```ts
  // src/main.ts:137-141
  if (sceneMgr.graphicsState !== 'ready') {
    canvas.style.visibility = 'hidden';
    uiRoot.innerHTML = graphicsCardHtml(sceneMgr.graphicsState === 'unavailable' ? 'unavailable' : 'failed');
  ```
- **Suggested fix:** Add `<uses-feature android:glEsVersion="0x00030000" android:required="true" />` inside `<manifest>` in `android/app/src/main/AndroidManifest.xml` so Google Play filters out devices without OpenGL ES 3.0 / WebGL2 hardware support.

---

### 6. Native Arcade & Pulp Rescue HUD Floss ring lacks button traits and VoiceOver activation
- **Severity:** `important`
- **Location:** [ArcadeHudView.swift:751-795](../../native-apple/MouthLifeApp/UI/ArcadeHudView.swift#L751-L795)
- **What a user or App Review would see:** With VoiceOver enabled on iPhone or iPad (or Full Keyboard Access / Switch Control), the `FLOSS` control in the bottom-right Arcade HUD is a plain `ZStack` with a `DragGesture`—unlike Surge and Scan right beside it (which are SwiftUI `Button`s) and unlike Web's `<button id="ring-floss">`. It lacks `.isButton` trait and has no default accessibility action, so VoiceOver users cannot double-tap to fire Floss (blocking cracking slime domes in World 5 or cutting plaque bridges away from narrow gap mouths).
- **Exact trigger:** Turn on VoiceOver on iOS/iPadOS, enter any Arcade Dive or Pulp Rescue stage, focus `"Floss & Floss Zip"`, and double-tap.
- **Quoted code:**
  ```swift
  // ArcadeHudView.swift:751-795
  // Smart Tap + Drag-Aim Polymer Floss Ring
  ZStack {
      Circle()
          ...
      VStack(spacing: 2) {
          Image(systemName: "line.diagonal.arrow")
          Text(L10n.t("FLOSS"))
      }
      ...
  }
  .gesture(
      DragGesture(minimumDistance: 0)
          ...
          .onEnded { val in
              ...
              if dist < 12.0 {
                  onFireFlossSmart()
              } else {
                  onFireFlossDirection(Vec2(x: dx / dist, z: dz / dist))
              }
          }
  )
  .accessibilityLabel(L10n.t("Floss & Floss Zip"))
  ```
- **Suggested fix:** Add `.accessibilityElement(children: .ignore)`, `.accessibilityAddTraits(.isButton)`, and `.accessibilityAction { onFireFlossSmart() }` to the Floss `ZStack` in `ArcadeHudView.swift`.

---

### 7. Four native string-composition bugs leave Spot Quiz, History Almanac, Tooth Atlas `"Ligament"`, and Upgrade Lab text in English across all 7 non-English languages
- **Severity:** `important`
- **Location:** [L10n.swift:144-151](../../native-apple/Sources/MouthLifeCore/Config/L10n.swift#L144-L151), [DentalChart.swift:774-782](../../native-apple/Sources/MouthLifeCore/Config/DentalChart.swift#L774-L782), [DentalChart.swift:852-862](../../native-apple/Sources/MouthLifeCore/Config/DentalChart.swift#L852-L862), [DentalChartSheet.swift:118-127](../../native-apple/MouthLifeApp/UI/Sheets/DentalChartSheet.swift#L118-L127), [DentalChartSheet.swift:303](../../native-apple/MouthLifeApp/UI/Sheets/DentalChartSheet.swift#L303), [HistoryAlmanacSheet.swift:56](../../native-apple/MouthLifeApp/UI/Sheets/HistoryAlmanacSheet.swift#L56), [UpgradeLabSheet.swift:108](../../native-apple/MouthLifeApp/UI/Sheets/UpgradeLabSheet.swift#L108)
- **What a user or App Review would see:** Although `store/app-store/listing.md:40-41` advertises 8 languages, switching the native app to Spanish, French, German, Portuguese, Japanese, Korean, or Chinese leaves prominent strings partly or wholly in English:
  1. **Tooth Atlas Spot Quiz:** Every tooth's clinical name stays English inside quiz questions and answer grades (e.g. `"¡Encuentra el Upper Right 1st Molar!"`), because `L10nMatcher.matchPatterns` only checks `exact[core]` on `{0}` slots and `"Upper Right 1st Molar"` is a pattern (`"Upper Right {0}"`), not an `exact` key. (Web fixed this via `toothName = (t) => uiTranslator.t(t.clinicalName)` at `CompanionHubOverlay.ts:89, 1739, 2184`, and Native fixed it on the arch buttons at `DentalChartSheet.swift:486`, but missed `makePrompt` and `gradeSpotAnswer`.)
  2. **History Almanac:** Every note's location + scientist line (`"Ming Dynasty China & Delft, Netherlands • Ming Innovators & Antonie van Leeuwenhoek"`) stays 100% English because the concatenated string has no catalog entry.
  3. **Tooth Atlas 4-Layer Anatomy:** The 4th pill renders `"🪢 Ligament"` in English because the catalog key is `"Sling"` (`strings.en.json:908`), not `"Ligament"`.
  4. **Upgrade Lab:** Unlock hints render half-English (e.g. `"• o limpia World 1"`) because `"World 1"`..`"World 4"` is passed instead of the translated cartridge title (Web fixed this at `CompanionHubOverlay.ts:1453`).
- **Exact trigger:** Switch language to any of the 7 non-English languages in Settings, then open **Tooth Atlas** (Spot Quiz & 4-Layer Anatomy), **History Almanac**, and **HYDRA-1 Upgrade Lab**.
- **Quoted code:**
  ```swift
  // L10n.swift:145 — pattern slots only check exact[], never lookup()/matchPatterns()
  if !core.isEmpty, let hit = exact[core] {
  ```
  ```swift
  // DentalChart.swift:781 & DentalChartSheet.swift:118
  prompt: "Find the \(tooth.clinicalName)!",
  ...
  Text(L10n.t(currentQuestion.prompt))
  ```
  ```swift
  // HistoryAlmanacSheet.swift:56
  Text(L10n.t(note.locationLabel + " • " + note.scientistOrCulture))

  // DentalChartSheet.swift:303
  Text(L10n.t("\(layer.emoji) \(layer.layerKind.rawValue.capitalized)"))

  // UpgradeLabSheet.swift:108
  Text(L10n.t("• or Clear \(worldId.replacingOccurrences(of: "_", with: " ").capitalized)"))
  ```
- **Suggested fix:**
  1. Pass a `toothName: (AdultToothEntry) -> String = { L10n.t($0.clinicalName) }` formatter into `DentalChart.generateSpotQuizQuestion` and `gradeSpotAnswer` (matching Web's `buildSpotQuizQuestion` / `judgeSpotQuizAnswer`), and also translate `tooth.commonNickname` in `styleIndex == 0`.
  2. In `HistoryAlmanacSheet.swift:56`, render `Text("\(L10n.t(note.locationLabel)) • \(L10n.t(note.scientistOrCulture))")`.
  3. In `DentalChartSheet.swift:303`, map `.ligament` to `"Sling"` and translate the word before prepending `layer.emoji`.
  4. In `UpgradeLabSheet.swift:108`, look up `WorldRegistry.cartridge(forId: worldId)?.title` and pass `L10n.t(title)` into `"• or Clear \(...)"`.

---

### 8. Apple Watch `"Done"` spoken cue is silenced when `WatchMusic` deactivates `AVAudioSession` before `WatchVoice.say` runs
- **Severity:** `important`
- **Location:** [WatchController.swift:231-235](../../native-apple/MouthLifeWatch/WatchController.swift#L231-L235), [WatchController.swift:279-281](../../native-apple/MouthLifeWatch/WatchController.swift#L279-L281), [WatchMusic.swift:61-65](../../native-apple/MouthLifeWatch/WatchMusic.swift#L61-L65), [WatchMusic.swift:90-96](../../native-apple/MouthLifeWatch/WatchMusic.swift#L90-L96), [WatchMusic.swift:107-115](../../native-apple/MouthLifeWatch/WatchMusic.swift#L107-L115), [WatchVoice.swift:30-37](../../native-apple/MouthLifeWatch/WatchVoice.swift#L30-L37)
- **What a user or App Review would see:** Sprint 4 (`BUG-16c`) added `speechActive` so `WatchMusic.release()` waits for `WatchVoice` when fading out at the end of a brush. However, in both `tick()` and `confirm()`, `music.follow(r)` is called **before** `handle(cue)` → `speak(.done)`. Whenever `player.isPlaying` is already `false`—such as tapping **Skip** twice on the Floss Start card (`includeRinse == false`), tapping **End** while paused, or when non-looping `watch_brush.m4a` / `watch_floss.m4a` (`numberOfLoops = 0`) finishes at 2:00 / 0:45 just before `.done`—`fadeOut` hits `guard p.isPlaying else { return release() }`. Because `speak(.done)` has not run yet, `voice.isSpeaking` is still `false`, `release()` immediately deactivates `AVAudioSession`, and `WatchVoice.say` calls `synth.speak` on an inactive audio session.
- **Exact trigger:** On Apple Watch with Voice Coach on and Rinse off, finish the 2:00 brush onto the Floss Start card (where `music.follow` already paused and released the player), then double-tap **Skip** to finish—or let non-looping `watch_floss.m4a` reach `player.isPlaying == false` right as the stage ends.
- **Quoted code:**
  ```swift
  // WatchController.swift:231-234 (and 279-281 in tick())
  let cue = action(&r)
  set(r)          // calls music.follow(r) -> stop() -> fadeOut() -> release() BEFORE handle(cue)!
  showControls = false
  handle(cue)     // calls speak(.done) AFTER AVAudioSession was already deactivated
  ```
  ```swift
  // WatchMusic.swift:113-114
  private func fadeOut(_ p: AVAudioPlayer, over seconds: TimeInterval) {
      guard p.isPlaying else { return release() }
  ```
- **Suggested fix:** Call `speak(cue)` (or activate `AVAudioSession` inside `WatchVoice.say` before `synth.speak`) **before** `music.follow(r)` runs in `tick()` and `confirm()`.

---

### 9. Native `CityFinaleView` starts its 30 s / 72 s show unseen if the app is already away or interrupted before `FinaleSceneView` finishes preparing
- **Severity:** `important`
- **Location:** [CityFinaleView.swift:217-219](../../native-apple/MouthLifeApp/UI/CityFinaleView.swift#L217-L219), [CityFinaleView.swift:428-451](../../native-apple/MouthLifeApp/UI/CityFinaleView.swift#L428-L451), [CityFinaleView.swift:462-490](../../native-apple/MouthLifeApp/UI/CityFinaleView.swift#L462-L490), [CityFinaleView.swift:525-530](../../native-apple/MouthLifeApp/UI/CityFinaleView.swift#L525-L530)
- **What a user or App Review would see:** Per `AGENTS.md` Rule 7, a finale interrupted by backgrounding, hiding/minimizing on Mac, or a call/Siri must wait and never play unseen. However, `clock.appAway` and `clock.interrupted` initialize to `false`, `.onChange(of: scenePhase)` omits `initial: true`, and `onAppear` checks neither `scenePhase`, `NativeSoundEngine.macAppIsAway`, nor whether an audio interruption is already active. If the app is already backgrounded/hidden or in a phone/Siri interruption when `CityFinaleView` mounts, `beginWhenReady()` sees `appAway == false` and `interrupted == false` and starts the finale clock while the user is away.
- **Exact trigger:** Trigger the last zone Surge/seal (or tap Starlight Sparkle / Watch Ending) while an audio interruption begins or immediately `⌘H` / background before `CityFinaleView.onAppear` attaches its `onChange`/`onReceive` observers; once `FinaleScene3D` finishes building (or at the 1.5 s timeout), `beginWhenReady()` starts the show unseen.
- **Quoted code:**
  ```swift
  // CityFinaleView.swift:217-219
  var appAway = false
  var interrupted = false
  ```
  ```swift
  // CityFinaleView.swift:462 & 525-530
  .onChange(of: scenePhase) { _, phase in
  ...
  private func beginWhenReady() {
      // Not while the app is away or a call has the sound: it starts when that is over.
      guard !clock.started, !clock.closed, stage != nil, !clock.appAway, !clock.interrupted else { return }
      clock.begin()
  }
  ```
- **Suggested fix:** Initialize `clock.appAway` and `clock.interrupted` inside `onAppear` (and add `initial: true` to `.onChange(of: scenePhase)`) using `scenePhase == .background`, `NativeSoundEngine.macAppIsAway` on macOS, and a live `NativeSoundEngine.shared.isInterrupted` getter.

---

### 10. External dismissal of the `"Save brushes to Apple Health?"` alert drops the pending first brush and leaves `brushAfterHealthAnswer` stuck `true`
- **Severity:** `minor`
- **Location:** [RootContentView.swift:168-174](../../native-apple/MouthLifeApp/UI/RootContentView.swift#L168-L174), [AppCoordinator.swift:569-584](../../native-apple/MouthLifeApp/AppCoordinator.swift#L569-L584), [AppCoordinator.swift:1514-1524](../../native-apple/MouthLifeApp/AppCoordinator.swift#L1514-L1524)
- **What a user or App Review would see:** If SwiftUI dismisses the `"Save brushes to Apple Health?"` alert without one of its buttons running (for example, pressing `Esc` on an iPad keyboard or a scene presentation interruption), the `Binding` setter sets `coordinator.healthPrompt = nil` directly without calling `answerHealthPrompt(false)`. The first 2-Min Brush the user tapped to start never opens, and `brushAfterHealthAnswer` stays `true` in memory.
- **Exact trigger:** On a fresh install on iPad with a hardware keyboard, tap `2 min Brush` → `Start 2-Min Brush`, then press `Esc` when `"Save brushes to Apple Health?"` appears.
- **Quoted code:**
  ```swift
  // RootContentView.swift:168-173
  .alert(
      L10n.t("Save brushes to Apple Health?"),
      isPresented: Binding(
          get: { coordinator.healthPrompt != nil },
          set: { shown in if !shown { coordinator.healthPrompt = nil } }
      ),
  ```
- **Suggested fix:** Change the `set` closure to `set: { shown in if !shown, coordinator.healthPrompt != nil { coordinator.answerHealthPrompt(false) } }`.

---

### 11. Web & Android Post-Mission Report Hub button violates the single Home-button rule (`AGENTS.md` Rule 6)
- **Severity:** `minor`
- **Location:** [MissionReportOverlay.ts:309](../../src/ui/MissionReportOverlay.ts#L309), [MissionReportView.swift:216-224](../../native-apple/MouthLifeApp/UI/MissionReportView.swift#L216-L224)
- **What a user or App Review would see:** `AGENTS.md` Rule 6 requires every button returning to the Hub to be the bright white pill with a house icon (`.btn-home` + `HOME_ICON_SVG` on Web/Android, `MLHomeButtonStyle` + `house.fill` on Native) so young readers always recognize the way Home. Native `MissionReportView` uses `MLHomeButtonStyle()`, but Web/Android `MissionReportOverlay` renders a dark/cyan text button (`Smooth Bask Hub →`) with no house icon or `.btn-home` class.
- **Exact trigger:** Finish any Arcade Dive or Pulp Rescue stage on Web or Android and view the bottom action row on the Mission Report screen.
- **Quoted code:**
  ```ts
  // src/ui/MissionReportOverlay.ts:309
  <button type="button" id="btn-report-hub" class="btn ${nextDive ? '' : 'btn-primary'}">Smooth Bask Hub →</button>
  ```
- **Suggested fix:** Style `#btn-report-hub` with `btn-home` and prepend `HOME_ICON_SVG` (matching `BrushAlongOverlay.ts` and `TelemetryHudOverlay.ts`).

---

### 12. Native `SyncSaveSheet` runs the ~1.2 KB `ML2:` Base64 Sync Code through `L10n.t(...)`
- **Severity:** `minor`
- **Location:** [SyncSaveSheet.swift:42](../../native-apple/MouthLifeApp/UI/Sheets/SyncSaveSheet.swift#L42), [L10n.swift:128-133](../../native-apple/Sources/MouthLifeCore/Config/L10n.swift#L128-L133), [L10n.swift:160-186](../../native-apple/Sources/MouthLifeCore/Config/L10n.swift#L160-L186)
- **What a user or App Review would see:** When a non-English language is active, opening `Save & ML2: Sync` passes the raw `ML2:...` Base64URL payload into `L10n.t(exportedCode)`. Because it contains ASCII letters and misses `exact`, `L10nMatcher` evaluates every compiled regex pattern against the ~1.2 KB Base64 string, caches the miss per save revision, and risks accidental pattern substitution if a Sync Code ever matched a broad `{0}` pattern.
- **Exact trigger:** Switch language away from English and open **Menu → Save & ML2: Sync** on iOS/iPadOS/macOS.
- **Quoted code:**
  ```swift
  // SyncSaveSheet.swift:42
  Text(L10n.t(exportedCode))
  ```
- **Suggested fix:** Replace `Text(L10n.t(exportedCode))` with `Text(verbatim: exportedCode)`.

---

## Files Actually Read (133)

1. [AGENTS.md](../../AGENTS.md)
2. [CLAUDE.md](../../CLAUDE.md)
3. [native-apple/README.md](../../native-apple/README.md)
4. [docs/review-fixes-sprint-plan.md](../../docs/review-fixes-sprint-plan.md)
5. [docs/beta-feedback-sprint-plan.md](../../docs/beta-feedback-sprint-plan.md)
6. [docs/android-plan.md](../../docs/android-plan.md)
7. [docs/watch-face-plan.md](../../docs/watch-face-plan.md)
8. [docs/reviews/agy-review-2026-11-29-verified.md](../../docs/reviews/agy-review-2026-11-29-verified.md)
9. [docs/reviews/agy-review-2026-11-29.md](../../docs/reviews/agy-review-2026-11-29.md)
10. [store/app-store/listing.md](../../store/app-store/listing.md)
11. [store/google-play/listing.md](../../store/google-play/listing.md)
12. [public/privacy.html](../../public/privacy.html)
13. [public/sw.js](../../public/sw.js)
14. [public/manifest.webmanifest](../../public/manifest.webmanifest)
15. [package.json](../../package.json)
16. [capacitor.config.ts](../../capacitor.config.ts)
17. [vite.config.ts](../../vite.config.ts)
18. [index.html](../../index.html)
19. [native-apple/Package.swift](../../native-apple/Package.swift)
20. [native-apple/MouthLife.xcodeproj/project.pbxproj](../../native-apple/MouthLife.xcodeproj/project.pbxproj)
21. [native-apple/MouthLifeApp/Info.plist](../../native-apple/MouthLifeApp/Info.plist)
22. [native-apple/MouthLifeApp/PrivacyInfo.xcprivacy](../../native-apple/MouthLifeApp/PrivacyInfo.xcprivacy)
23. [native-apple/MouthLifeApp/MouthLife.entitlements](../../native-apple/MouthLifeApp/MouthLife.entitlements)
24. [native-apple/MouthLifeApp/MouthLifeApp.entitlements](../../native-apple/MouthLifeApp/MouthLifeApp.entitlements)
25. [native-apple/MouthLifeApp/MouthLifeApp.swift](../../native-apple/MouthLifeApp/MouthLifeApp.swift)
26. [native-apple/MouthLifeApp/AppCoordinator.swift](../../native-apple/MouthLifeApp/AppCoordinator.swift)
27. [native-apple/MouthLifeApp/Audio/NativeSoundEngine.swift](../../native-apple/MouthLifeApp/Audio/NativeSoundEngine.swift)
28. [native-apple/MouthLifeApp/Audio/HapticsEngine.swift](../../native-apple/MouthLifeApp/Audio/HapticsEngine.swift)
29. [native-apple/MouthLifeApp/Audio/MotionTiltMonitor.swift](../../native-apple/MouthLifeApp/Audio/MotionTiltMonitor.swift)
30. [native-apple/MouthLifeApp/Render/MouthLife3DViewport.swift](../../native-apple/MouthLifeApp/Render/MouthLife3DViewport.swift)
31. [native-apple/MouthLifeApp/Render/MouthLifeSceneController.swift](../../native-apple/MouthLifeApp/Render/MouthLifeSceneController.swift)
32. [native-apple/MouthLifeApp/Render/CityFinaleScene.swift](../../native-apple/MouthLifeApp/Render/CityFinaleScene.swift)
33. [native-apple/MouthLifeApp/Render/EnamelShaders.swift](../../native-apple/MouthLifeApp/Render/EnamelShaders.swift)
34. [native-apple/MouthLifeApp/Render/ProceduralMeshBuilder.swift](../../native-apple/MouthLifeApp/Render/ProceduralMeshBuilder.swift)
35. [native-apple/MouthLifeApp/Render/CitySkylineBuilder.swift](../../native-apple/MouthLifeApp/Render/CitySkylineBuilder.swift)
36. [native-apple/MouthLifeApp/Sync/AppDiagnostics.swift](../../native-apple/MouthLifeApp/Sync/AppDiagnostics.swift)
37. [native-apple/MouthLifeApp/Sync/BrushReminderScheduler.swift](../../native-apple/MouthLifeApp/Sync/BrushReminderScheduler.swift)
38. [native-apple/MouthLifeApp/Sync/HealthBrushLog.swift](../../native-apple/MouthLifeApp/Sync/HealthBrushLog.swift)
39. [native-apple/MouthLifeApp/Sync/PhoneWatchBridge.swift](../../native-apple/MouthLifeApp/Sync/PhoneWatchBridge.swift)
40. [native-apple/MouthLifeApp/UI/RootContentView.swift](../../native-apple/MouthLifeApp/UI/RootContentView.swift)
41. [native-apple/MouthLifeApp/UI/CompanionHubView.swift](../../native-apple/MouthLifeApp/UI/CompanionHubView.swift)
42. [native-apple/MouthLifeApp/UI/BrushAlongView.swift](../../native-apple/MouthLifeApp/UI/BrushAlongView.swift)
43. [native-apple/MouthLifeApp/UI/BrushOverviewPanel.swift](../../native-apple/MouthLifeApp/UI/BrushOverviewPanel.swift)
44. [native-apple/MouthLifeApp/UI/ArcadeHudView.swift](../../native-apple/MouthLifeApp/UI/ArcadeHudView.swift)
45. [native-apple/MouthLifeApp/UI/CityFinaleView.swift](../../native-apple/MouthLifeApp/UI/CityFinaleView.swift)
46. [native-apple/MouthLifeApp/UI/CosmicIntroView.swift](../../native-apple/MouthLifeApp/UI/CosmicIntroView.swift)
47. [native-apple/MouthLifeApp/UI/MissionReportView.swift](../../native-apple/MouthLifeApp/UI/MissionReportView.swift)
48. [native-apple/MouthLifeApp/UI/TutorialView.swift](../../native-apple/MouthLifeApp/UI/TutorialView.swift)
49. [native-apple/MouthLifeApp/UI/DesignSystem.swift](../../native-apple/MouthLifeApp/UI/DesignSystem.swift)
50. [native-apple/MouthLifeApp/UI/Sheets/CharitySheet.swift](../../native-apple/MouthLifeApp/UI/Sheets/CharitySheet.swift)
51. [native-apple/MouthLifeApp/UI/Sheets/DentalChartSheet.swift](../../native-apple/MouthLifeApp/UI/Sheets/DentalChartSheet.swift)
52. [native-apple/MouthLifeApp/UI/Sheets/HistoryAlmanacSheet.swift](../../native-apple/MouthLifeApp/UI/Sheets/HistoryAlmanacSheet.swift)
53. [native-apple/MouthLifeApp/UI/Sheets/ProfileAndSettingsSheet.swift](../../native-apple/MouthLifeApp/UI/Sheets/ProfileAndSettingsSheet.swift)
54. [native-apple/MouthLifeApp/UI/Sheets/SyncSaveSheet.swift](../../native-apple/MouthLifeApp/UI/Sheets/SyncSaveSheet.swift)
55. [native-apple/MouthLifeApp/UI/Sheets/UpgradeLabSheet.swift](../../native-apple/MouthLifeApp/UI/Sheets/UpgradeLabSheet.swift)
56. [native-apple/MouthLifeApp/Assets.xcassets/AppIcon.appiconset/Contents.json](../../native-apple/MouthLifeApp/Assets.xcassets/AppIcon.appiconset/Contents.json)
57. [native-apple/MouthLifeWatch/Info.plist](../../native-apple/MouthLifeWatch/Info.plist)
58. [native-apple/MouthLifeWatch/PrivacyInfo.xcprivacy](../../native-apple/MouthLifeWatch/PrivacyInfo.xcprivacy)
59. [native-apple/MouthLifeWatch/MouthLifeWatchApp.swift](../../native-apple/MouthLifeWatch/MouthLifeWatchApp.swift)
60. [native-apple/MouthLifeWatch/WatchController.swift](../../native-apple/MouthLifeWatch/WatchController.swift)
61. [native-apple/MouthLifeWatch/WatchMusic.swift](../../native-apple/MouthLifeWatch/WatchMusic.swift)
62. [native-apple/MouthLifeWatch/WatchVoice.swift](../../native-apple/MouthLifeWatch/WatchVoice.swift)
63. [native-apple/MouthLifeWatch/WatchLog.swift](../../native-apple/MouthLifeWatch/WatchLog.swift)
64. [native-apple/MouthLifeWatch/Assets.xcassets/AppIcon.appiconset/Contents.json](../../native-apple/MouthLifeWatch/Assets.xcassets/AppIcon.appiconset/Contents.json)
65. [native-apple/MouthLifeWidgets/Info.plist](../../native-apple/MouthLifeWidgets/Info.plist)
66. [native-apple/MouthLifeWidgets/PrivacyInfo.xcprivacy](../../native-apple/MouthLifeWidgets/PrivacyInfo.xcprivacy)
67. [native-apple/MouthLifeWidgets/MouthLifeWidgets.swift](../../native-apple/MouthLifeWidgets/MouthLifeWidgets.swift)
68. [native-apple/Sources/MouthLifeWatchUI/WatchFaces.swift](../../native-apple/Sources/MouthLifeWatchUI/WatchFaces.swift)
69. [native-apple/Sources/MouthLifeWidgetUI/WidgetViews.swift](../../native-apple/Sources/MouthLifeWidgetUI/WidgetViews.swift)
70. [native-apple/Sources/MouthLifeCore/Types.swift](../../native-apple/Sources/MouthLifeCore/Types.swift)
71. [native-apple/Sources/MouthLifeCore/Config/GameConfig.swift](../../native-apple/Sources/MouthLifeCore/Config/GameConfig.swift)
72. [native-apple/Sources/MouthLifeCore/Config/HostsAndHistory.swift](../../native-apple/Sources/MouthLifeCore/Config/HostsAndHistory.swift)
73. [native-apple/Sources/MouthLifeCore/Config/UpgradeCatalog.swift](../../native-apple/Sources/MouthLifeCore/Config/UpgradeCatalog.swift)
74. [native-apple/Sources/MouthLifeCore/Config/BrushCoachSystem.swift](../../native-apple/Sources/MouthLifeCore/Config/BrushCoachSystem.swift)
75. [native-apple/Sources/MouthLifeCore/Config/ParentGate.swift](../../native-apple/Sources/MouthLifeCore/Config/ParentGate.swift)
76. [native-apple/Sources/MouthLifeCore/Config/BrushCheckpoint.swift](../../native-apple/Sources/MouthLifeCore/Config/BrushCheckpoint.swift)
77. [native-apple/Sources/MouthLifeCore/Config/QualityGovernor.swift](../../native-apple/Sources/MouthLifeCore/Config/QualityGovernor.swift)
78. [native-apple/Sources/MouthLifeCore/Config/StardustMetal.swift](../../native-apple/Sources/MouthLifeCore/Config/StardustMetal.swift)
79. [native-apple/Sources/MouthLifeCore/Config/StardustSim.swift](../../native-apple/Sources/MouthLifeCore/Config/StardustSim.swift)
80. [native-apple/Sources/MouthLifeCore/Config/CityFinale.swift](../../native-apple/Sources/MouthLifeCore/Config/CityFinale.swift)
81. [native-apple/Sources/MouthLifeCore/Config/DentalChart.swift](../../native-apple/Sources/MouthLifeCore/Config/DentalChart.swift)
82. [native-apple/Sources/MouthLifeCore/Config/CharityInfo.swift](../../native-apple/Sources/MouthLifeCore/Config/CharityInfo.swift)
83. [native-apple/Sources/MouthLifeCore/Config/TutorialGuide.swift](../../native-apple/Sources/MouthLifeCore/Config/TutorialGuide.swift)
84. [native-apple/Sources/MouthLifeCore/Config/L10n.swift](../../native-apple/Sources/MouthLifeCore/Config/L10n.swift)
85. [native-apple/Sources/MouthLifeCore/Persistence/SaveSystem.swift](../../native-apple/Sources/MouthLifeCore/Persistence/SaveSystem.swift)
86. [native-apple/Sources/MouthLifeCore/Persistence/HabitBank.swift](../../native-apple/Sources/MouthLifeCore/Persistence/HabitBank.swift)
87. [native-apple/Sources/MouthLifeCore/Persistence/TestDiary.swift](../../native-apple/Sources/MouthLifeCore/Persistence/TestDiary.swift)
88. [native-apple/Sources/MouthLifeCore/Companion/CompanionArchSim.swift](../../native-apple/Sources/MouthLifeCore/Companion/CompanionArchSim.swift)
89. [native-apple/Sources/MouthLifeCore/Sim/WorldSession.swift](../../native-apple/Sources/MouthLifeCore/Sim/WorldSession.swift)
90. [native-apple/Sources/MouthLifeCore/Sim/HudHelpers.swift](../../native-apple/Sources/MouthLifeCore/Sim/HudHelpers.swift)
91. [native-apple/Sources/MouthLifeCore/Surface/OralSurfaceGrid.swift](../../native-apple/Sources/MouthLifeCore/Surface/OralSurfaceGrid.swift)
92. [native-apple/Sources/MouthLifeCore/Surface/OralChemistrySim.swift](../../native-apple/Sources/MouthLifeCore/Surface/OralChemistrySim.swift)
93. [native-apple/Sources/MouthLifeCore/Watch/WatchRitual.swift](../../native-apple/Sources/MouthLifeCore/Watch/WatchRitual.swift)
94. [native-apple/Sources/MouthLifeCore/Watch/WatchCopy.swift](../../native-apple/Sources/MouthLifeCore/Watch/WatchCopy.swift)
95. [native-apple/Sources/MouthLifeCore/Widget/WidgetSnapshot.swift](../../native-apple/Sources/MouthLifeCore/Widget/WidgetSnapshot.swift)
96. [native-apple/Sources/MouthLifeCore/Widget/WidgetCopy.swift](../../native-apple/Sources/MouthLifeCore/Widget/WidgetCopy.swift)
97. [android/variables.gradle](../../android/variables.gradle)
98. [android/app/src/main/AndroidManifest.xml](../../android/app/src/main/AndroidManifest.xml)
99. [android/app/build.gradle](../../android/app/build.gradle)
100. [android/app/proguard-rules.pro](../../android/app/proguard-rules.pro)
101. [android/app/src/main/java/org/mouthlife/plaque/MainActivity.java](../../android/app/src/main/java/org/mouthlife/plaque/MainActivity.java)
102. [android/app/src/main/java/org/mouthlife/plaque/MouthLifePlugin.java](../../android/app/src/main/java/org/mouthlife/plaque/MouthLifePlugin.java)
103. [android/app/src/main/res/xml/data_extraction_rules.xml](../../android/app/src/main/res/xml/data_extraction_rules.xml)
104. [android/app/src/main/res/xml/backup_rules.xml](../../android/app/src/main/res/xml/backup_rules.xml)
105. [android/app/src/main/res/xml/file_paths.xml](../../android/app/src/main/res/xml/file_paths.xml)
106. [android/app/src/main/res/values/strings.xml](../../android/app/src/main/res/values/strings.xml)
107. [android/app/src/main/res/values/styles.xml](../../android/app/src/main/res/values/styles.xml)
108. [src/main.ts](../../src/main.ts)
109. [src/i18n/uiTranslator.ts](../../src/i18n/uiTranslator.ts)
110. [src/i18n/strings.en.json](../../src/i18n/strings.en.json)
111. [src/i18n/locales/es.json](../../src/i18n/locales/es.json)
112. [src/config/dentalChart.ts](../../src/config/dentalChart.ts)
113. [src/ui/CompanionHubOverlay.ts](../../src/ui/CompanionHubOverlay.ts)
114. [src/ui/BrushAlongOverlay.ts](../../src/ui/BrushAlongOverlay.ts)
115. [src/ui/TelemetryHudOverlay.ts](../../src/ui/TelemetryHudOverlay.ts)
116. [src/ui/CityFinaleOverlay.ts](../../src/ui/CityFinaleOverlay.ts)
117. [src/ui/MissionReportOverlay.ts](../../src/ui/MissionReportOverlay.ts)
118. [src/ui/CosmicIntroOverlay.ts](../../src/ui/CosmicIntroOverlay.ts)
119. [src/ui/TutorialOverlay.ts](../../src/ui/TutorialOverlay.ts)
120. [src/ui/brushIntroCard.ts](../../src/ui/brushIntroCard.ts)
121. [src/ui/privacyNotice.ts](../../src/ui/privacyNotice.ts)
122. [src/ui/parentGate.ts](../../src/ui/parentGate.ts)
123. [src/engine/zoomGuard.ts](../../src/engine/zoomGuard.ts)
124. [src/engine/nativePlatform.ts](../../src/engine/nativePlatform.ts)
125. [src/engine/audio/SoundEngine.ts](../../src/engine/audio/SoundEngine.ts)
126. [src/engine/audio/VoiceCoach.ts](../../src/engine/audio/VoiceCoach.ts)
127. [src/engine/persistence/SaveSystem.ts](../../src/engine/persistence/SaveSystem.ts)
128. [src/engine/persistence/pendingBrush.ts](../../src/engine/persistence/pendingBrush.ts)
129. [src/engine/render/SceneManager.ts](../../src/engine/render/SceneManager.ts)
130. [src/engine/render/FinaleStage3D.ts](../../src/engine/render/FinaleStage3D.ts)
131. [src/engine/render/FinaleStardustGpu.ts](../../src/engine/render/FinaleStardustGpu.ts)
132. [src/engine/diagnostics/testDiary.ts](../../src/engine/diagnostics/testDiary.ts)
133. [src/styles/main.css](../../src/styles/main.css)

---

**Verdict:** Not ready to submit until the three blockers (macOS window-close termination/audio, Guideline 2.5.1 Apple Health disclosure in `store/app-store/listing.md`, and `MouthLifeWidgets/PrivacyInfo.xcprivacy`) and the Privacy Policy / native localization / VoiceOver Floss gaps are resolved.
