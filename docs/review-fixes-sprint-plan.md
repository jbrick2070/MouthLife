# MouthLife: fixing the verified review findings (plan, 2026-11-29)

**Status (1 December):** all seven sprints done. Build 10 (iPhone and Mac) is in Testing
with Friends and Family; build 11 (the starry-sky icon) processed and went to Team only. Build 12
was built from a pre-release review: Gemini 4 Carbon and GPT-6.1 Terra reviewed the code
(`docs/reviews/pre-release-2026-11-30-checked.md` lists what was real); the fixes in build 12 are the
widget's first brush after the Health question, VoiceOver on Floss, the native tooth quiz, history
book, layer names and Upgrade Lab in the chosen language, the Sync Code shown verbatim, a size check
before reading a backup, the widget's privacy manifest, OpenGL ES 3.0 on Android and the web score
screen's Home pill. Wording: Gemini 4 Neon proposed every change against Apple's own words and Claude
Opus had to agree (owner's rule: two frontier models), about 500 strings in eight languages, the App
Store and Google Play text and the privacy page; no adult/child wording beyond the standard (owner,
30 November; Apple guideline 2.3.8). Version 1.0 (build 12) was submitted to App Review for iPhone/iPad (with the Apple Watch app) and for Mac on 30 November at about 11:05 PM; both were Waiting for Review, set to release automatically on approval. Apple approved iPhone/iPad (with the Apple Watch app) on 1 December at 12:15 PM Pacific, and it is live in the App Store (https://apps.apple.com/app/mouthlife/id6838858686); the Mac version was still in review then. Version 1.0.1 (build 13) was uploaded for iPhone/iPad and Mac the same day: on iPhone Duo a city plays under the steering hand (Tabletop: on the flat page, the map upright; open flat: the right page, or the left with Settings' new Left-Handed switch). iOS 1.0.1 was created in App Store Connect with five new Tabletop iPhone Duo screenshots and submitted to App Review the same evening with build 13; at the owner's word it was pulled from review that night and resubmitted with build 14 (Home's mouth opens with the iPhone Duo's hinge; the Apple Health question on the page that asked, with a left-page note), What's New proposed by Gemini 4 Neon and agreed by Claude Opus, age rating left at 9+. The Mac stays on 1.0 in review. Android: Testers Community started on 1 December (25 testers, Day 1 of 16), so production access can be requested about 17 December. Age rating 9+ (Health or Wellness Topics: Yes); the owner may move to 4+ in 1.0.1. Google Play: on 1 December version code 4 (all fixes through build 12, OpenGL ES 3.0 required) went to the closed test with the new icon and listing, and the tester list became the Testers Community group; all sent to Google for review, and Google approved and published it on 1 December. MouthLife was submitted to Testers Community (Pro plan, 25 testers, 16 days: Day 0 on 1 December), so production access can be requested about 17 December. Owner
checks still open: the web game offline in a real browser and in Safari from the Home Screen; the
Mac clicks.

Written by Fable (Claude Fable 5.2) from `docs/reviews/agy-review-2026-11-29-verified.md`, read
against the code at `28e4d4a`; kept here as the plan of record and updated as sprints land. Scope:
the verified list's "Fix first", "Small fixes" and "Optimizations ▸ Worth doing".

## Order

| Sprint | What | Why here |
|---|---|---|
| 1 | Mac clicks | One file; ships alone as the next Mac build |
| 2 | The finale, both editions | Fixes 3 and 4 and the finale small fixes share the same four files |
| 3 | Shared rules (twins in Core and `src/engine`) | Companion clock, saves, smart floss, chemistry, bicarb |
| 4 | Apple app, watch, widget | Health time, watch, Reduce Motion sweep, hardening |
| 5 | Words and web Erase Save | Finishes patch 1; all catalog changes in one regeneration |
| 6 | Web shell and Android | Finishes patch 2 (service worker), Android fixes, R8 |
| 7 | Songs at 128 kbps (owner said yes, listening first) | Assets only, own commit, easy to revert |

The service worker cannot be undone from the page, so it does not share a commit with translations.

Verification after every sprint: `swift test` (with `DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer`),
`npx vitest run`, the iOS and macOS Release builds, and for sprints touching the web build
`npm run build && npm run android:sync && cd android && JAVA_HOME=/opt/homebrew/opt/openjdk@21 ./gradlew assembleDebug`.
A Sonnet 5.6 review of each sprint's diff before its commit.

## Sprint 1: Mac clicks land where the pointer is

`InteractiveMetalSCNView` passes top-left points (right for drag deltas and the double-tap test,
which share code with iOS); SceneKit on macOS counts from the bottom-left. Convert in
`MouthLifeSceneController` only at the three SceneKit calls (the `mohs_` hitTest, both
`unprojectPoint` calls in `arcadeGroundPoint`, the crown hitTest), honouring `SCNView.isFlipped`.
Leave `lastTapPt`, `isDoubleTap` and the orbit deltas alone; the finale's touch uses SwiftUI and its
own lens. Check on a Mac: click above and below HYDRA-1, right-click north, rub upper and lower
teeth on Home, tap each Mohs crystal, drag Home's arch (orbit unchanged); run the iPhone build once.

## Sprint 2: the finale

### 2.1 The pause at the start of every finale

The scene is already built off the main thread before the clock. What remained: SceneKit's first
frame (HDR, MSAA and bloom targets, the studio image's prefilter, every shader), `view.prepare`
given only the stardust, `FinaleSceneClock` counting from its creation, and four reliefs plus the
ledge and flying coins built on the render thread mid-show.

1. Build every relief and coin the show needs in `FinaleScene3D.init` (hidden).
2. Prepare the whole scene, plus the materials swapped in later (`ledgeLit`, `ledgeDim`, the molar
   bodies), plus the stardust.
3. The scene clock returns 0 until the show begins, and can freeze.
4. Start the show's clock and song when SceneKit reports the scene prepared, or after a timeout.
5. Don't count the warm-up gap as a late frame (the kill switch must not latch the closed-form
   swarm because of it).

Web twin (`FinaleStage3D.ts`): build all five reliefs when the parts include the ending; after
`renderer.compile`, warm the glow pass and the later-swapped materials once; start the clock after.

### 2.2 The finale while the app is away (owner: pause and resume)

Apple: `FinaleClock.pause/resume` (time frozen, notes held, the scene clock frozen, the song held and
restarted at the show's time on return); the scene going to the background, a call or Siri (a
notification from `NativeSoundEngine` after its own state changes), and on the Mac a hidden or
minimised app. `NativeSoundEngine.setAppHidden` silences a hidden Mac app outside finales too.
Web and Android: `CityFinaleOverlay` pauses its clock while the page is hidden or the Android app is
away (`setAppAway` from the native lifecycle), when `SoundEngine` suspends the AudioContext, which
holds the song's place. A song still loading when the page hides can drift: re-sync if off by more
than 0.25 s. Add the rule to `AGENTS.md` 2.7.

### 2.3 Finale small fixes

- `FinaleStage3D.dispose()`: `forceContextLoss()` before `dispose()`.
- The finale honours the quality tier (no MSAA on low; the game's pixel-ratio rule instead of
  `min(2, dpr)`), with a test in `tests/qualityGovernor.test.ts`.
- `graphicsFailureCard.ts`: the reload button gets `btn btn-primary`.
- 2D fallback meteors only without Reduce Motion (`CityFinaleOverlay.ts` ~1791).

## Sprint 3: shared rules (twins change together)

### 3.1 Idle ions and treat times

Whatever moves the companion's state first counts the time since the last check
(`reconcileOfflineElapsed`) and then leaves the clock where that put it: `restoreFullSmoothBask`,
`applyMiniPolish`, a lost `resolvePulpRescue`, both twins; `AppCoordinator` passes the time to the
mini-polish. Treat timestamps count only if not in the future and within the hour. Twin tests.

### 3.2 Saves (TypeScript only; Swift is already right)

Cap imported counters at 1,000,000,000 (`clampInt`'s default max; `saveRevision` explicitly);
`migrateSave` and `mergeSaves`'s `pick` require the upgrade's slot to match (and `brush` for the
version-1 field). Tests in `tests/saveIntegrity.test.ts`, the revision case pinned in Swift too.

### 3.3 Smart floss aims at biofilm bridges on the web

Copy the Swift intact-bridge midpoint loop into `WorldSession.ts findSmartFlossDirection` after the
sugar-crystal loop. Twin test: probe 3 units from an intact bridge, outside the 2.2 zip radius.

### 3.4 `hasActiveDeviation` in the TS chemistry

Set at the four writes to `spatialPh`/`gumIrritation`, cleared on reset; `step` returns early when
nothing deviates, tracking `stillDeviated` as the Swift twin does. Test pins a few cells.

### 3.5 The bicarb upgrade (owner: Fable proposes)

Options: A, a bigger rinse wave (radius ×1.25, every city, felt at the press); B, a fluoride
afterglow (gold trail for 9 s after a Surge); C, the Surge meter restarting at 25%. Recommended: A,
plus passing the buffered flag to the Apple app's rinse sound. Implementation: `RINSE_WAVE_BICARB_SCALE`
in both configs, a `rinseWaveRadius` on both `WorldSession`s used by `fireIonRinseActuator`, the
rings drawn from it (Apple from the snapshot), the tagline "Bigger rinse wave. Washes acid off more
enamel." Twin test of cells cleaned with and without; `tests/multiCityCartridges.test.ts`.

## Sprint 4: Apple app, watch, widget

- **Health time for watch brushes:** `WatchRitual.brushingEndedAt` (latched where brushing ends),
  an optional `brushAt` key in `WatchBrushRecord` (version stays 1), `importWatchBrush` saves to
  Health at `brushingEndedAt ?? completedAt`. Tests in `WatchRitualTests.swift`.
- **Watch:** the voice-coach switch sent in `WatchPhoneSettings` (optional `voice`), checked in
  `WatchController.speak`; `engine = r` when resuming an expired Start card; `WatchMusic` keeps the
  audio session while `WatchVoice` speaks.
- **Widget:** `todayStatus` returns `.next` only for a morning time still ahead.
- **Score screen:** `MLHomeButtonStyle` on the Home button, `ViewThatFits` for the action row.
- **Seal sweep:** ages as `SIMD4<Float>`, 99 under Reduce Motion, clamped at 2.0 (check the shader
  draws 2.0 like 99), written only while changing.
- **Erase Save** removes the diagnostics folder whatever the build.
- **Hardening:** theme and chord under one `OSAllocatedUnfairLock`; the config-change handler on
  the main thread; a snap-camera flag tried by the render thread; `ParentGateView` in a `ScrollView`
  with medium and large detents; `BrushOverviewPanel` follows `pacerAwaitingStage`.

## Sprint 5: words, and Erase Save on the web

How translations work: `npm run i18n:extract` writes `src/i18n/strings.en.json` from the TS and
Swift literals; `src/i18n/locales/<lang>.json` hold the seven languages (hand edits are fine;
`node scripts/i18n-translate.mjs <lang>` fills only missing keys); `node scripts/i18n-native.mjs`
generates `L10nCatalogs.swift`. The brushing coach's lines are separate, by hand, in
`src/config/brushCoach.ts` and `BrushCoachSystem.swift`.

- **Roots:** "1 root" / "{0} roots" (and "1 cusp" if line 206 has the same fault):
  de 1 Wurzel / {0} Wurzeln; es 1 raíz / {0} raíces; fr 1 racine / {0} racines; pt 1 raiz /
  {0} raízes; ja 1本の根 / {0}本の根; zh 1 个牙根 / {0} 个牙根; ko 뿌리 1개 / 뿌리 {0}개.
- **String Floss coaching lines** (top / bottom / action, every step showing the action):
  es HILO DENTAL • DIENTES ARRIBA / HILO DENTAL • DIENTES ABAJO / ABRAZA CADA LADO EN FORMA DE C;
  fr FIL DENTAIRE • DENTS DU HAUT / FIL DENTAIRE • DENTS DU BAS / ENTOUREZ CHAQUE DENT EN C;
  de ZAHNSEIDE • OBEN / ZAHNSEIDE • UNTEN / C-FÖRMIG UM JEDEN ZAHN LEGEN;
  ja デンタルフロス • 上の歯 / デンタルフロス • 下の歯 / Cの形で両側の歯をつつむ;
  ko 치실 • 윗니 / 치실 • 아랫니 / C자 모양으로 양쪽 치아 감싸기;
  pt FIO DENTAL • DENTES DE CIMA / FIO DENTAL • DENTES DE BAIXO / ABRACE OS DOIS LADOS EM C;
  zh 牙线 • 上排牙齿 / 牙线 • 下排牙齿 / 绕成C形贴紧两侧牙面.
  Machine drafts like the rest; a native speaker should check. (The Spanish Floss Pick title is
  already "HILO DENTAL", the word for plain floss.)
- **Tooth names:** build `clinicalName` from four literal templates ("Upper Right {0}" and its
  siblings) in `dentalChart.ts` and `DentalChart.swift` so each language orders the words itself;
  translate the name first where it sits inside a longer pattern; the quiz takes a `nameOf`.
- **Patch 1 by hand** (Erase Save behind the grown-up question with settle and auto-disarm, kept
  copies and settings cleared, `TutorialGate.reset`, `eraseSaveAndKeptCopies`, the joined-text
  splits, the HUD title translated before upper-casing), dropping its translation and tooth-name
  hunks. Privacy sentence on both editions: "A grown-up can erase all saved data at any time with
  Erase Save."; `public/privacy.html` names both places.
- Then once: extract, fill the seven locales, regenerate the Swift catalog, both test suites;
  delete the patch.

## Sprint 6: web shell and Android

- **Service worker (patch 2):** a page is stored only once every script and style it names is
  stored; a redirected page never. The patch's "keep this name" clashes with the builds' habit of
  bumping `CACHE_NAME`: freeze it at `mouthlife-shell-v8` from now on, and make `activate` carry the
  old caches' entries over before deleting them. `main.ts` re-posts the precache list on controller
  change. Tests in `tests/serviceWorker.test.ts` against the real `public/sw.js`; check offline in a
  real browser (and Safari from the Home Screen) before shipping.
- **Android:** pause a live stage on `onPause`; `setNativeBackIntercept` remembers the last value;
  the hidden pause summary is written only while paused; the backup picker has no `accept` in the
  native app and its sentence offers no download there; `__MOUTHLIFE_DEBUG__` only in dev and test
  builds (guide-shot scripts then run against the dev server or `build:test`).
- **Reduce Motion on the web:** bursts become a soft glow that fades in place; shatter one glow.
- **R8:** `minifyEnabled true` with `proguard-android-optimize.txt` and keep rules for
  `org.mouthlife.plaque.**` and Capacitor plugins; AGP stays 8.13; try `assembleRelease` on a phone.
- **Audio focus:** not now (taking focus would stop a podcast during a brush; the WebView may handle
  `<audio>` already); revisit if a tester reports sound over a call.

## Sprint 7: the songs

Re-encode the ten loops only (248–291 kbps, 74.3 MB); the six finale songs are already about
192 kbps and carry the cue timing. AAC-LC 48 kHz stereo at 128 kbps (owner: 90–128 is fine) with
`afconvert` from the originals if available, in a scratch folder; valid frame counts must equal the
originals'; listen to each loop seam; the owner listens on speaker and headphones before the commit.
Update `docs/music/README.md`.

## Housekeeping

`AGENTS.md`: the finale's away rule (Sprint 2), `__MOUTHLIFE_DEBUG__` dev and test only and the
cache name never changed (Sprint 6). Delete each patch in `docs/unfinished-fixes/` as its sprint
lands (the stage-lock patch is already in `master`); the folder goes after Sprint 6.
