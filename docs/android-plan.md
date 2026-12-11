# MouthLife on Android, including foldables (plan, 2026-11-19)

The plan for this Mac mini (originally written for a PC session; updated 2026-11-25). Read
`AGENTS.md`, `docs/duo-plan.md` (the two-screen layouts built for the iPhone Duo) and
`docs/widget-plan.md` first. Reviewed by agy ("approve with changes"; its changes are folded in
below and marked *agy*).

## 1. The decision

- **Build on the web edition, packaged with Capacitor.** The web edition (`src/`, TypeScript +
  Three.js) already plays the same game with the same rules and the same `ML2:` Sync Codes as the
  iPhone, so a save moves between an iPhone and an Android phone. Capacitor puts the built web
  files inside the Android app: it works offline and nothing leaves the device. A native Kotlin
  rewrite of the SceneKit game would take months and drift from the other two editions; it is not
  planned.
- **Capacitor rather than a Trusted Web Activity:** a TWA needs the game hosted on a website (and
  Digital Asset Links proving ownership), runs from that site, and has no room for native pieces.
  Capacitor bundles the files and lets us add the small native pieces below (back button, screen
  awake, the fold, reminders, widgets).
- **Store: Google Play.** The listing needs a public developer contact email. The owner agreed to
  use their own: **the owner types it into Play Console themselves.** It is never written in the
  repo, in either edition, in commit messages or in prompts to other AIs. The app itself still
  ships with no contact details (`AGENTS.md`: no email, `mailto:` or feedback form).
- **App id:** `org.mouthlife.plaque`, the same as on Apple devices.

## 2. What the owner does (accounts and forms)

**Status (2026-11-28):** the Play app is created, every form and the store listing are done, and the closed test's first release (versionCode 3) is with Google for review; the 12-tester, 14-day test starts once it is approved (`docs/beta-feedback-sprint-plan.md`, Sprint 9).

**Earlier status (2026-11-25):** the owner's personal Play Console account is created and the one-time
real-phone check is verified on the Pixel 8a. Phase 1 is built and running on the Pixel 8a; next
store steps are the listing forms, upload key (backed up off this Mac), and the 12-tester, 14-day
closed test.

1. **A Google Play developer account** (Play Console, personal account): a one-time fee, ID and
   phone checks. The Chrome Web Store developer account is separate and does not cover Play.
2. **A closed test:** new personal accounts need at least 12 testers opted in for 14 days in a
   row before Google reviews the app for production. Testers need an Android phone and a Google
   account.
3. **The listing's forms:**
   - the privacy policy link (`public/privacy.html`, hosted somewhere public, for example GitHub
     Pages for this repository)
   - Data safety: no data collected or shared (for the Wear OS watch app, the owner decides the
     answer: options and Google's definitions in `docs/wearos-plan.md` §21, Q5)
   - the content rating questionnaire
   - target audience: children, which puts the app under Google's Families policy (no ads, no
     tracking, no chat: nothing in MouthLife conflicts)
4. **Signing:** Play App Signing, with an upload key that the owner keeps and **backs up off the
   computer** (losing it means asking Google to reset it).

Current rules to re-check on the day (they change): new apps must target Android 16 (API 36);
the 12-tester, 14-day closed test; the Families policy.

## 3. Phase 1: the Android app

On this Mac mini: Node 26, OpenJDK 21 (for Gradle 8.14 / Capacitor 8), Android Studio 2026.2 with
SDK 36, the Pixel 8a over USB, and emulators for a phone (Pixel), foldables (Pixel Fold, Galaxy Z
Fold, open flat and half open) and a tablet.

1. `npm i @capacitor/core @capacitor/android` and `npm i -D @capacitor/cli`; `npx cap init MouthLife
   org.mouthlife.plaque --web-dir dist`; `npx cap add android`. Commit the `android/` project. Each
   build starts from a clean checkout of the commit to ship (no uncommitted web changes):
   - **Release (Play production):** `npm run build && npm run android:sync`, then
     `cd android && ./gradlew :app:bundleRelease` (or Android Studio's Generate Signed Bundle,
     module `app`). Name the module: a plain `bundleRelease` now builds the Wear OS module
     (`:wear`, docs/wearos-plan.md) as well.
   - **Closed test (a test build with the test diary):** `npm run build:test && npm run
     android:sync:test`, then `cd android && ./gradlew :app:bundleRelease -PmouthlifeWebBuild=test`. In
     Android Studio, set `mouthlifeWebBuild=test` in the Gradle settings or in
     `~/.gradle/gradle.properties` for that build only. Forgetting it fails the build; leaving it set
     fails the next production build. Neither can ship the wrong web build.
   - Every phone release build (`:app:bundleRelease`, `:app:assembleRelease`, the signed-bundle
     wizard) first runs `verifyReleaseWebAssets` (`android/app/web-assets-guard.gradle`). It fails
     when the synced files in `android/app/src/main/assets/public` differ from `dist/` (a web rebuild with no sync),
     when a production build carries the test diary or the debug hook (or a `-PmouthlifeWebBuild=test`
     build lacks them), when the web sources changed between the embedded revision and HEAD, or when
     a web source has uncommitted changes or an untracked file (a new file in `public/` or the native
     Music folder would otherwise ship unnamed by the revision). A commit that touches only `android/`
     or docs after the sync (the versionCode bump, say) passes. Dotfiles such as `.DS_Store` and
     anything `.gitignore` names do not count.
   - Before signing, check the unsigned bundle (`android/app/build/outputs/bundle/release/app-release.aab`):
     `npm run android:check-bundle -- <bundle.aab> --min-version-code N` for production, or
     `npm run android:check-bundle -- <bundle.aab> --test --min-version-code N` for the closed test,
     where N is the highest phone versionCode Play has already seen (6 as of 2026-12-05: 1.1.0 in
     closed testing). Watch codes do not count: the Wear OS bundle has its own band, 1000000 + n
     (below), so once a watch code exists the next phone code is still N + 1. It compares the
     bundle's web files with `dist/`, checks the markers, the revision rule above, that every file vite
     copies verbatim (from `public/` and the Music folder) is committed byte for byte at that
     revision, that no web source is uncommitted or untracked, the package, and that versionCode is
     above N and below the watch band (required for production: it exits 2 without it, and exits 2
     if N is itself a watch code, 1000000 or more). Exit 0 is required before an
     upload. One gap: a file under `public/assets/` lands in vite's own `assets/` output, which the
     committed-file rule skips; the untracked rule still catches it while it is in the checkout.
   - **The Wear OS bundle** (the watch app, `docs/wearos-plan.md` §4; this block is W8's runbook).
     It ships in the same Play app as the phone (same package, `org.mouthlife.plaque`, and the same
     upload key: Wear OS quality item WO-G7), on its own Wear OS track.
     1. *Version.* In `android/wear/build.gradle`, `versionCode` is 1000000 + n: n is 1 for the
        first watch upload (1000001) and goes up by one for every watch upload on any track, never
        reused. `versionName` is the phone release the watch ships with (1.1.0 for the first). The
        phone's own codes stay below 1000000 and keep their sequence.
     2. *Build,* from the same clean commit as the phone build:
        `cd android && ./gradlew :wear:bundleRelease`, giving
        `android/wear/build/outputs/bundle/release/wear-release.aab` (unsigned). The watch has no
        web files, so no `npm run build` or sync is needed for it; never pass `-PmouthlifeQaId`
        (release builds refuse it; the QA id is for debug builds only).
     3. *Check* the unsigned bundle:
        `npm run android:check-wear-bundle -- <wear-release.aab> --min-version-code W`, where W is
        the highest watch versionCode Play has already seen, or 1000000 before the first watch
        upload (W must be 1000000 or more: a phone code exits 2). It checks the package, that the
        manifest never names the QA id `wearqa`, versionCode in the band (1000001 to 1999999) and
        above W, targetSdk at least 35 (Play's floor for Wear OS), the required
        `android.hardware.type.watch` feature, `com.google.android.wearable.standalone=false`, the
        merged permissions exactly `VIBRATE`, `FOREGROUND_SERVICE`, `WAKE_LOCK`,
        `POST_NOTIFICATIONS` and androidx.core's signature permission (no `INTERNET`), backups off
        (`allowBackup="false"`, both rule files excluding every domain), a launcher icon and round
        icon, not debuggable or testOnly, exactly one foreground service (the private
        `BrushRunService`, `shortService`), no QA or debug-only component and no QA code in the
        dex, an arm64-v8a copy of every native library, and that it is not a phone bundle. Exit 0 is required before signing.
     4. *Sign,* as the phone bundle is signed: the owner runs `jarsigner` in the Terminal panel and
        types the password; no tool reads the key, its path or the password, and none of them is
        written to the repo. For example, with the owner's own keystore path in place of
        `<upload keystore>`:
        `jarsigner -sigalg SHA256withRSA -digestalg SHA-256 -keystore <upload keystore> -signedjar wear-release-signed.aab wear-release.aab upload`,
        then `jarsigner -verify wear-release-signed.aab`, and the check again on the signed file
        (it must still print OK).
     5. *Play Console, once:* Test and release → Advanced settings → Form factors → **+ Add form
        factor** → **Wear OS**; add the Wear OS screenshots (`store/google-play/wear/`: 1:1, at
        least 384 × 384, app screens only) and, under **Manage** next to Wear OS, choose **Use a
        dedicated release track for Wear OS**. The store listing must name the Tile and the
        complication and be localized in the app's languages (WO-G2): the text is in
        `store/google-play/wear.md`.
     6. *Wear OS closed testing:* Test and release → Testing → Closed testing, on the **Wear OS
        only** track (create it there, or pick Wear OS only in the track or release selector,
        whichever the Console shows that day), add the same testers as the phone's closed test,
        create a release, upload `wear-release-signed.aab`, paste the release notes from
        `store/google-play/wear.md`, review and roll out. Once that release is on the track, the
        owner opts in to Wear OS under Advanced settings → Form factors and accepts the Wear OS
        review there (the owner does every form and agreement; no tool does). The review's state
        is in the Console's Wear OS section (Pending, Approved, or Not approved with an email
        listing the issues). Google's FAQ: an unapproved form-factor artifact can hold up later
        listing updates for other devices; replacing it with an empty submission frees them.
     7. *What Google's Wear OS review looks at* (developer.android.com
        `docs/quality-guidelines/wear-app-quality`, read 2026-12-05; each ID with where MouthLife
        stands): WO-V1 the user's font size (W3d, W4e; W6 rechecks) · WO-V2 48 dp touch targets
        (`docs/wearos-plan.md` §7) · WO-V3 swipe to close (W6 checks) · WO-V4 an Ongoing Activity
        while a stage runs (W4e) · WO-V5 state kept (checkpoint and Resume, W4e) · WO-V6 launcher
        icon and name (the phone's icon, added in W8) · WO-V8 a scroll bar on the scrolling Done
        face · WO-V9 (no sign-in: not applicable) · WO-V10 the Tile preview (`tile_preview`) ·
        WO-V13 black background · WO-V14 at least 12 sp for essential text · WO-V15 a start-up icon
        matching the launcher icon (the system splash draws the launcher icon; W6 looks at it) ·
        WO-V16 round and square screens, nothing cut off, 192 dp and up (`FaceSafeAreaTest`, W3c) ·
        WO-P1 target API (36) · WO-P2 installs, launches, no crash (W4e, W5b, W6) · WO-P5 the
        companion phone app connects (W5b) · WO-P6 no password on the watch · WO-G1 Play policies
        (Families) · WO-G2 listing · WO-G3 icon · WO-G5 screenshots (at least one of the current
        version, app screens only, no frame, no transparency or masking, 1:1) · WO-G7 same package
        and signing key. From 15 September 2026 Wear OS apps must support 64-bit devices: the
        watch's only native code is androidx's `libandroidx.graphics.path.so`, which ships for
        arm64-v8a too, and the check fails any library without an arm64-v8a copy. Google's common
        rejections also include
        screenshots that do not match the app and layouts broken on round screens.
     8. *Release order* (`docs/wearos-plan.md` §4): the phone build with the watch receiver
        (versionCode 7, `WatchListenerService`) goes to the phone's closed test first, or together
        with the first watch release on the Wear OS closed-testing track; a watch whose phone has
        an older build only says "Saved on watch" and keeps its brushes, so nothing is lost either
        way. **Public** Wear OS (the Wear OS production track) waits until a phone build with the
        receiver is in phone production. Phone versionCode 6 (1.1.0) has no receiver.
   - Debug builds (Run/Debug, `assembleDebug`, `connectedDebugAndroidTest`) skip `verifyReleaseWebAssets`.
     `./gradlew build` and `./gradlew test` include the release unit tests and so run it; in a
     checkout that has not been synced, use `./gradlew testDebugUnitTest`.
2. **Settings:** `targetSdk 36`; edge to edge, with `viewport-fit=cover` so the existing
   `env(safe-area-inset-*)` CSS works; dark system bars; any orientation, as in
   `manifest.webmanifest`.
3. **Offline and private:**
   - The files load from the app, so the service worker (`public/sw.js`) is not registered inside
     the app: guard it in `src/main.ts` with `!Capacitor.isNativePlatform()` (the app's
     `https://localhost` origin would otherwise pass the current check). *agy*
   - Remove the merged `INTERNET` permission (`tools:node="remove"`); the app's own files need no
     network. *agy*
   - Charity links open in the phone's browser through an Android `ACTION_VIEW` intent after the
     grown-up gate (`src/ui/parentGate.ts` uses `window.open` today). The privacy page shows inside
     the app; its charity links go behind the gate too (Families policy), and its header names
     Android. *agy*
   - Hide or replace the save-file download (`btn-download-json` in `CompanionHubOverlay.ts`):
     WebView ignores `blob:` downloads. Sync Codes still work. *agy*
   - `android:allowBackup="false"` with data extraction rules, so Android's Auto Backup never copies
     the save off the device; keep Capacitor's scheme and hostname fixed so local storage is never
     orphaned by an update. *agy*
4. **Phone behaviour:**
   - **The voice coach needs a native plugin.** `src/engine/audio/VoiceCoach.ts` uses
     `window.speechSynthesis`, which Android's WebView does not have: wrap Android's
     `TextToSpeech` (ducking the music) in a small plugin, or the hands-free brush ("One" to
     "Four", "Floss", "Rinse", "Done") is silent. *agy*
   - The back button (Android 16's predictive back, `OnBackPressedCallback`) pauses a stage (the
     same pause card as the house button), closes a sheet or How to Play, and pauses a brush rather
     than ending it (today `Escape` in `BrushAlongOverlay.ts` goes Home). *agy*
   - The screen stays awake during a brush with the native `FLAG_KEEP_SCREEN_ON` (the web Wake Lock
     is unreliable in WebView). *agy*
   - Edge to edge: pass the system bar and cutout insets (`WindowInsetsCompat`) into CSS variables
     from the native side; `env(safe-area-inset-*)` alone is unreliable in WebView. *agy*
   - Sound: `mediaPlaybackRequiresUserGesture = false`; suspend the audio when the app goes to the
     background. The ~76 MB of music in `dist/music/` must not be compressed in the APK
     (`noCompress` m4a/mp3/ogg); test streaming and looping from Capacitor's local server early
     (a failure falls back to the synth silently). *agy*
   - Haptics through `navigator.vibrate` or Capacitor Haptics.
   - Performance: the quality ladder (`FPS_UPGRADE_THRESHOLD`, `QUALITY_ROLLING_FRAMES` in
     `src/config/gameConfig.ts`) may promote a 120 Hz phone to the top setting too eagerly; profile
     the CSS `backdrop-filter` blur and multisampling on mid-range Adreno and Mali GPUs. *agy*
5. **Saves:** the web edition's local storage persists in the app; Sync Codes are unchanged.
6. **Checks:** `npx tsc --noEmit`, `npx vitest run`, `npm run build`; the emulators above and one
   real mid-range phone (frame rate in a stage, audio, back button, airplane mode, rotation); the
   Play pre-launch report.

## 4. Phase 2: foldables (the Duo idea on Android)

The same three two-screen layouts as on the iPhone Duo (`docs/duo-plan.md`, "Built: two screens,
not a big iPad"), in the web edition, so they work in the Android app and in any browser on a
foldable:

- **City stage:** the 3D city and the stick on one page; the city map (the scrubber, districts dim
  to mint, a gold check when sealed, Scan's ring), the stage panel (clean %, a card per district,
  timer, multiplier) and Scan, Surge and Floss on the other. Half open: the map lies flat with the
  stick and buttons under it.
- **2-Minute Brush:** the 3D "how" with the timer and every button on one page, the whole mouth
  "where" on the other, taking no touches.
- **Home:** the companion and the sky on one page; the readouts, the five cities and the deck on
  the other.
- **Finales and the ending:** one big screen.

How:

- **The fold, inside the app: a Jetpack WindowManager plugin (required).** The web's Viewport
  Segments and Device Posture APIs report two segments only for a half-open or separating fold; an
  unfolded, flat Pixel Fold or Galaxy Z Fold reports one. So a small Capacitor plugin reads
  `WindowInfoTracker`'s `FoldingFeature` (bounds, orientation, FLAT / HALF_OPENED) and passes the
  fold's rectangle to the page. In a browser on a foldable, the web APIs give the half-open case.
  *agy*
- `MainActivity` handles `screenLayout|smallestScreenSize|orientation|screenSize|density` itself, so
  folding never recreates the activity and the WebGL context; `SceneManager.ts` and
  `InputManager.ts` size and raycast from the canvas's own rectangle, not
  `window.innerWidth/Height`. *agy*
- **Port the native rules as they are:** `DuoSplit` (pages at least 300 pt, a 24 pt clear band
  each side of the fold, the 3D page left or upright, finales whole), `StageMapView` (a 2D canvas
  fitted to the playable boxes, +x to the right and +z downward like the stage camera) and the
  stage panel; give the web edition the whole-mouth brush map it lacks today (native
  `BrushOverviewPanel` and `MouthMap`); one Three.js canvas that is never rebuilt, only resized.
  Reuse the native tests' cases (`DuoSplitTests`).
- **Parity:** the web edition then has layouts the iPad-only brush overview does not; decide whether
  the overview and the city map come to wide screens everywhere.

## 5. Phase 3: Android extras (optional, in this order)

1. **Brush reminders:** local notifications (Capacitor Local Notifications) on the plan already in
   `src/config/brushDays.ts` (the same rules as the iPhone), asking for Android 13's notification
   permission only when a grown-up turns reminders on. Inexact alarms only (Play rejects
   `USE_EXACT_ALARM` here), rescheduled after a restart (`BOOT_COMPLETED`) and beyond the 7 days
   ahead. *agy*
2. **Home Screen widgets:** "Today" and "This week", as on the iPhone (`docs/widget-plan.md`, "v1 as
   built"): Jetpack Glance widgets reading a small JSON snapshot the app writes through a plugin,
   with the same fields and rules as `WidgetSnapshot` (the tooth's face from 5 AM to 5 AM, "Time to
   brush!", "Brush before bed", "Next · Tomorrow 7:30 AM", no "Good try", never "late"). Port the
   rules to Kotlin with the same test cases as `WidgetSnapshotTests`. A tap opens the 2-Minute
   Brush (Today) or Home (This week), from a cold start and from `onNewIntent`. *agy*
   - Glance has no WidgetKit-style timeline: schedule refreshes at midnight, 5 AM, noon and the two
     brush times with WorkManager or inexact alarms, plus time and time-zone change receivers.
   - Glance has no Compose canvas: draw the tooth faces as vector drawables or a bitmap.
   - The web edition keeps the last brush and last full brush times outside the save (as the
     iPhone does), for the snapshot.
3. Wear OS: the companion watch app, planned and built in `docs/wearos-plan.md` (which replaced
   "not planned"); its Play runbook is the Wear OS bundle block in §3 above.

## 6. Gaps against the iPhone today

The web edition has no whole-mouth brush overview, no reminders, no widgets and no watch. Phases 2
and 3 close the first three.

## 7. Risks

- Three.js in Android's WebView on low-end phones: test a mid-range device early; the quality
  setting already exists.
- Viewport Segments support inside the WebView (the plugin is the fallback).
- The Families policy review, and finding 12 testers for 14 days (who actually open the app during
  the test). Start the closed test as soon as Phase 1 works, and build Phases 2 and 3 meanwhile.
- Any native plugin library must be 16 KB page aligned for current Android. *agy*
- Do not lose the upload key.
