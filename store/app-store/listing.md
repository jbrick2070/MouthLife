# MouthLife: App Store Connect Submission Copy (English, U.S. — Version 1.0)

Copy-paste ready for App Store Connect across **iOS, iPadOS, macOS, and watchOS** (Build `15`, version `1.0.2`). Every field below has been verified against App Store Connect's character limits and Apple's App Store Review Guidelines.

---

## 1. App Information

- **Name** (30 max - 9 chars):
  `MouthLife`
- **Subtitle** (30 max - 27 chars):
  `2-Min Brush Timer & 3D Game`
- **Primary Category:** `Health & Fitness`
- **Secondary Category:** `Games` ▸ `Family` (optional; note: leave **Made for Kids** unticked unless submitting specifically to the Kids Category)
- **Content Rights:** `No, it does not contain, show, or access third-party content` (all code, 3D assets, shaders, and commercial-plan audio are first-party; optional charity links open externally in Safari behind a math gate)
- **Age Rating Questionnaire:** Answer **None / No** to every violence, mature, medical/treatment, user-generated content, advertising, and **Unrestricted Web Access** item (expected rating: **4+**)
- **Privacy Policy URL:**
  `https://jbrick2070.github.io/MouthLife/privacy.html`

---

## 2. App Privacy ("Nutrition Label")

- **Data Collection:** Select **No, we do not collect data from this app** (`NSPrivacyTracking = false`, empty `NSPrivacyCollectedDataTypes`, zero analytics, zero third-party SDKs). The only network request is the macOS app's version check: at most once a day it asks Apple's own lookup (`itunes.apple.com/lookup?bundleId=org.mouthlife.plaque`) for the version on the App Store, sending nothing about the player, and keeps only the answer on the Mac. That is not data collection, so the answer stays **No**. iPhone, iPad and Apple Watch make no network request.

---

## 3. Pricing and Availability

- **Price:** `Free` (`$0.00`, no In-App Purchases)
- **China mainland:** Leave **China mainland unticked** for Version 1.0 (avoids the China mainland Security Assessment & AIGC filing banners).

---

## 4. Version 1.0 Page (iOS / iPadOS / watchOS & macOS)

**Promotional Text** (170 max — 140 chars):

```text
A calm 2-minute brushing timer with guided flossing, an Apple Watch app, and a 3D game. No ads, no accounts, and nothing leaves your device.
```

**Description** (4000 max):

```text
MouthLife turns daily brushing into a calm, rewarding routine.

2-MINUTE BRUSHING TIMER
• Follow a guided 2-minute brush across all four quarters of your mouth (outside, chewing, and inside surfaces), with a 3D mouth that matches what you see in the mirror.
• Works hands-free on the bathroom counter with any manual or electric toothbrush, guided by gentle chimes and minimal one-word voice cues.
• Continue with a guided 45-second floss (pick or string) and an optional fluoride rinse for ages 6 and up. The rinse step is enabled by default and can be turned off in Settings. Both steps wait for a tap.
• Stopped early? It still counts as a good try, with no scolding and no streaks to lose.

3D TOOTH-CLEANING GAME
• Pilot HYDRA-1, a tiny tooth-cleaning ship, across five cities: from Toronto, New Orleans, Tokyo, and Accra to Station Aurora in orbit.
• Scrub away plaque, floss tight gaps, wake helper germs, and seal zones with Fluoride Surge.
• Every city you clean adds a bright white piece to Starlight Sparkle, a glowing tooth at the top of a crystal mountain.

REAL DENTAL SCIENCE
• Explore an interactive 32-tooth chart with a Spot Quiz and a Tooth History Book spanning from 1498 Beijing to Skylab.
• Learn why tooth enamel is harder than iron, how saliva and fluoride protect against acid, and why flossing reaches the hidden sides of every tooth.

BUILT FOR YOUR APPLE DEVICES
• Works on iPhone, iPad, and Mac, with Home Screen and Lock Screen widgets for today’s brushes and your week at a glance.
• Includes an Apple Watch app with wrist taps and Always On support so you can brush right from your wrist.
• Optional morning and evening brush reminders, plus opt-in saving to Apple Health as Toothbrushing (MouthLife never reads data from Health).
• Move progress between devices using a portable Sync Code, no account required.

PRIVATE AND KIND BY DESIGN
• Free with no ads, no accounts, no tracking, and no in-app purchases. Everything stays on your device.
• Reminders, erasing progress, and links to dental charities wait behind a quick math question.

EIGHT LANGUAGES
• English, Spanish, French, German, Japanese, Korean, Portuguese, and Chinese.

MouthLife is an educational game and brushing timer, not a medical tool.
```

**Keywords** (100 max, commas, no spaces — 100 chars):

```text
toothbrush,brushing,floss,rinse,teeth,dental,oral,plaque,fluoride,family,habit,routine,watch,dentist
```

**Support URL:**
`https://github.com/jbrick2070/MouthLife/issues`

**Marketing URL** (optional):
`https://jbrick2070.github.io/MouthLife/`

**Version:** `1.0.2`

**Copyright:**
`2026 Jeffrey A. Brick`

**Build:** Select `1.0.2 (15)` after it has processed for the platform.

**Export Compliance:** `None of the algorithms mentioned above` (`ITSAppUsesNonExemptEncryption = false` is already set in `Info.plist`).

**App Store Version Release:** `Manually release this version` (or `Automatically release this version` if you want it live the moment Apple approves).

---

## 5. Screenshots Ready in `store/app-store/screenshots/`

All screenshots are already captured at exact App Store Connect dimensions from Build 12:

- **iPhone 6.3" Display (`1206 × 2622`):** `store/app-store/screenshots/iphone-6.3/01-home.png` … `05-city-finale.png` (5 shots; App Store Connect scales down automatically to smaller iPhone sizes)
- **iPad 13" Display (`2064 × 2752`):** `store/app-store/screenshots/ipad-13/01-home.png` … `05-city-finale.png` (5 shots)
- **Apple Watch (`422 × 514`):** `store/app-store/screenshots/watch/01-home.png` … `03-done.png` (3 shots)
- **Mac (`2560 × 1600`, 16:10):** `store/app-store/screenshots/mac/01-home.png` … `04-city-finale.png` (4 shots)

---

## 6. App Review Information

- **Sign-in required:** Leave **unticked** (no accounts or login).
- **Contact information:** Enter your first name, last name, phone number, and email directly in App Store Connect.
- **Notes** (4000 max - 2201 chars, copy-paste block below):

```text
MouthLife requires no account, has no ads or in-app purchases, and works 100% offline. (On the Mac it checks at most once a day whether a newer version is on the App Store and shows a small note if so; nothing else goes online.)

HOW TO TRY CORE FEATURES
• 2-Minute Brushing Timer: On Home, tap the green "2-Min Brush" button to run the hands-free 2-minute brush (you can tap the Home button to stop early), followed by optional 45-second guided flossing and an optional fluoride rinse for ages 6 and up. The rinse step is enabled by default and can be turned off in Settings.
• 3D Game: On Home, tap the city card below "2-Min Brush" to pilot HYDRA-1 (on Mac: click-and-drag on a tooth to steer, right-click to floss).
• Apple Watch & Widgets: Includes a standalone Apple Watch brushing timer with haptics and Always On display, plus Home Screen ("Today", "This Week") and Lock Screen widgets.

APPLE HEALTH INTEGRATION (iPhone & iPad)
• Before the first brush starts (or via the heart icon on the brush screen, or Settings → Brushing), the user can optionally save completed brushing sessions (10+ seconds) to Apple Health as Toothbrushing (HKCategoryTypeIdentifier.toothbrushingEvent).
• Write-only: MouthLife requests zero Health read permissions and never transmits data off the device.

EXTERNAL CHARITY LINKS & MATH GATE
• Reminders, Erase Save, and outbound links to independent registered 501(c)(3) dental charities (SmileOnU, Remote Area Medical, and Mission of Mercy by America's Dentists Care Foundation) require answering a multiplication question first (a wrong answer pauses for 30 seconds).
• MouthLife is not affiliated with these charities, takes no fee, and processes no donations in the app; links open externally in the system browser.

SANDBOX / TESTFLIGHT DIAGNOSTIC BUTTON NOTE
• Because App Review runs in the sandbox receipt environment (sandboxReceipt), Profile & Settings displays a "Share test diary" button used by TestFlight beta testers to export a local text log via the system share sheet (zero network calls). In production App Store installs (production receipt), this button is hidden automatically and no diagnostic log is written.

AUDIO & CONTENT RIGHTS
• All source code, 3D geometry, Metal shaders, vector city skylines, and procedural synth audio are original first-party work; the bundled .m4a music tracks were made by the developer with Suno on a paid plan (Premier) that includes commercial use.
```
