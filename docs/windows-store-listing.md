# MouthLife: Microsoft Store submission checklist and listing draft (English, United States)

Drafted 5 December 2026 for the first Partner Center submission of the MSIX app reserved as **MouthLife** (Store ID `9NLDHDVWDRL7`, package family `Fluxxuuss.MouthLife_nd3weheqf7a06`, first package version `1.0.0.0`). Since 6 December 2026 the submission is the MSIX game **MouthLife: Brush & Play** (Store ID `9PJQC97W6XFQ`, package family `Fluxxuuss.MouthLifeBrushPlay_nd3weheqf7a06`, package version `1.0.0.0`), because certification refused the app product under policy 10.1.21. Where this page names `Fluxxuuss.MouthLife` files, the game's files are named `Fluxxuuss.MouthLifeBrushPlay`. The package identity lives in the `store` profile of `windows/msix/store-identity.json`; how the package is built and checked is in `windows/README.md` under "Store candidate".

The text below is adapted from `store/app-store/listing.md` and `store/google-play/listing.md`, trimmed to what the Windows app does. The Windows app is the shared web game in an Electron host. It has no Apple Health, watch, widget or reminder features, so the listing does not mention them. Submission and publication stay with the owner. Contact details are typed by the owner in Partner Center and never written here.

Partner Center field rules quoted here come from Microsoft's MSIX publishing pages on learn.microsoft.com ("Add and edit Store listing info", "App screenshots, images, and trailers", "Enter app properties", "Product declarations", "Age ratings", "Manage submission options" and "Reserve your app's name"), read on 5 December 2026.

## Deadline

The name was reserved on **5 December 2026**. Microsoft removes a reserved name that is not used within three months, so the first submission is due by **5 March 2027**. Leave time for certification and a possible resubmission before that date. The Game name MouthLife: Brush & Play was reserved and submitted on 6 December 2026, so its submission already meets this rule.

## Submission checklist

Do these in order. Steps 1 and 2 were done on 2026-12-05 (see "Certification" in `windows/README.md`: WACK PASS on `a35a899`, with only the optional Blocked executables false positive). Steps 3 and 4 need the owner's own machine access or account.

1. **Signing for the local install test.** Create or choose a code-signing certificate in `Cert:\CurrentUser\My` whose subject equals the `store` profile's `publisher` exactly. Run `build-msix.ps1 -IdentityProfile store ... -SignThumbprint <thumbprint>`. The script signs a separate copy in `windows/.build/msix/store/signed/` and leaves the upload package unsigned. Trust the certificate only for the test, and remove the trust afterwards. Never commit the certificate, its key, password or thumbprint.
2. **Elevated WACK run.** From an elevated PowerShell, run the same command with `-SignThumbprint <thumbprint> -Wack` (see "Certification" in `windows/README.md`). Review every warning or failure in `wack-report.xml`. The receipt from that run records the unsigned upload package and the signed copy together. Upload the unsigned package from that same run, so the bytes WACK tested match the upload.
3. **Physical acceptance on the exact package.** Under an ordinary desktop user, install the signed copy and repeat the checks in "Physical Windows acceptance" in `windows/README.md`: Start entry and launch, hardware WebGL in Toronto, music playback and seek, keyboard, mouse and the real Xbox controller, a save that survives an offline relaunch, ML2 Sync Code and JSON backup export and import, the math question before a charity link, an upgrade to a higher version, and uninstall. Saves live in the package's `LocalState` and leave with the package on uninstall, so export a backup first.
4. **Screenshots from the Windows app.** Capture at least four 1920 x 1080 (or 3840 x 2160) PNGs during step 3. See "Screenshots" below.
5. **Privacy policy check.** `public/privacy.html` says it applies to "Web, iOS & Android builds". The Windows app runs the web game, and the page's web wording covers it (Erase Save is in Profile & Settings). Windows was added to that line on 2026-12-11, with a sentence on the Windows app's local log.
6. **Partner Center pages.** Fill in Pricing and availability, Properties, Age ratings, Packages, Store listings and Submission options as drafted below.
7. **Submit.** The owner submits for certification and decides when to publish. Choose **Don't publish this submission until I select Publish now** under Publishing hold options if the release should wait for the other stores.

## Packages

- **Upload:** `windows/.build/msix/store/Fluxxuuss.MouthLife_1.0.0.0_x64.msix` from the run in step 2. It is unsigned on purpose, because Partner Center signs Store packages.
- **Device family:** Windows 10/11 Desktop, x64. The manifest's minimum is Windows 10 version 1809 (`10.0.17763.0`), and it was tested up to `10.0.26100.0`.
- **Language:** the package declares `en-us`. The game itself offers ten languages (below), and extra Store listing languages can be added later.
- **Later updates:** every new package needs a higher `version` whose last part is `0`.

## Pricing and availability

- **Price:** Free. No in-app purchases, no ads, no subscriptions.
- **Markets:** the owner's choice. The App Store release left China mainland out. Decide the same question here.
- **Visibility:** Public, or Private until all stores are ready.

## Properties

- **Category:** Games > Educational, on the Game product MouthLife: Brush & Play. The first app product used Health + fitness, which matches Health & Fitness on the App Store and Google Play, but certification refused it (below).
  - **Certification finding, 2026-12-06:** Microsoft failed Submission 1 under policy 10.1.21 because a product with game features sat in an app category. App products cannot pick a Games category; a game needs a product created as a Game in Partner Center. The game was submitted again on 2026-12-06 as the Game product MouthLife: Brush & Play. See `windows/README.md` under "Submission".
- **Secondary category (optional):** Kids + family or Education could fit, but the audience is all ages and the app is not made mainly for children. Leaving it empty is fine.
- **Privacy policy:** MouthLife does not access, collect or transmit personal information. Saves stay on the PC. Still give the URL the other stores use: `https://jbrick2070.github.io/MouthLife/privacy.html`
- **Website:** `https://jbrick2070.github.io/MouthLife/`
- **Support contact:** `https://github.com/jbrick2070/MouthLife/issues`. The owner may add their own support email in Partner Center.
- **Display mode:** leave unchecked unless Partner Center asks for a specific mode.
- **Product declarations:**
  - Purchases without Microsoft commerce: **unchecked**. There are no purchases.
  - Tested to meet accessibility guidelines: **unchecked** until the Narrator, High Contrast and keyboard-only checks Microsoft lists have been run on Windows.
  - Install to alternate drives or removable storage: **checked** (default).
  - Include this product's data in automatic OneDrive backups: the owner's choice. The Android build turns off cloud backup (`allowBackup="false"`). To match it, uncheck this. Leaving it checked lets Windows back up the save to the player's own OneDrive.
  - Pen and ink input: **unchecked**.
  - Generative AI features: **unchecked**. The app generates nothing with AI. Its music tracks were made ahead of time, as the App Store notes say.
- **System requirements:** keyboard and mouse, or an Xbox controller, as input. A GPU with hardware WebGL is recommended for the 3D cities. Additional system requirements (optional, one per line):
  - Minimum hardware: `Graphics that support hardware-accelerated WebGL`
  - Minimum hardware: `Keyboard and mouse, or an Xbox controller`

## Age ratings (IARC questionnaire)

The ratings describe the app's content, not who it is for. Google Play already holds an IARC rating for MouthLife (ESRB Everyone, PEGI 3). The quickest route is to choose **I have an IARC rating ID** and paste the ID from the IARC certificate email for the Play listing. That keeps the ratings consistent across stores.

If the questionnaire is answered fresh, these answers match what the Windows app does:

| Topic | Answer | Why |
| --- | --- | --- |
| Category | Game | It is a 3D game with a brushing timer. Use the category the Play questionnaire used if it differs. |
| Violence, blood, gore | None | HYDRA-1 scrubs plaque, flosses gaps and wakes helper germs. There is no combat, no weapons aimed at characters and no injury. |
| Fear or horror | None | The cities are bright and calm, with no jump scares. |
| Sexuality or nudity | None | |
| Language or crude humor | None | |
| Drugs, alcohol, tobacco | None | Fluoride rinse is a dental hygiene step, not a drug reference. |
| Gambling or simulated gambling | None | There are no wagers, loot boxes or chance purchases. |
| Users interact or chat | No | No chat, multiplayer, accounts or user-made content. |
| Shares the user's location | No | No location access. |
| Shares personal information with third parties | No | Saves stay on the PC. The Sync Code and backup file are made on the PC and moved only by the player. |
| Digital purchases | No | Free, with no in-app purchases. |
| Unrestricted internet access | No | The app loads only its packaged files. A short allowlist of dental charity pages (`windows/outbound.json`) opens in the default browser, and only after a math question. |

Expected result: the lowest ratings (for example ESRB Everyone, PEGI 3, IARC 3+). If IARC assigns anything higher, review the answer that raised it before continuing.

## Store listing (English, United States)

**Product name:** MouthLife

**Short description** (1000 max, keep under 270 so it shows in full; 87 characters):

```text
A calm 2-minute brushing timer and a 3D tooth-cleaning game. Everything stays on your PC.
```

**Description** (10,000 max, plain text, no URLs):

```text
MouthLife turns brushing your teeth into something to look forward to.

BRUSH ALONG
The 2-Minute Brush guides you around your mouth one quarter at a time, with gentle chimes and a calm voice, and a 3D mouth that matches what you see in the mirror. Set your PC or laptop where you can see it and follow along with any manual or electric toothbrush. Then floss with a guided pick or string, and an optional fluoride rinse for ages 6 and up. The rinse step is on by default and can be turned off in Settings. Stopped early? It still counts as a good try.

PLAY
Pilot HYDRA-1, a tiny tooth-cleaning ship, across five cities, from Toronto, New Orleans, Tokyo and Accra to Station Aurora in orbit. Scrub away plaque, floss tight gaps, wake helper germs and seal zones with Fluoride Surge. Every city you clean adds a bright white piece to Starlight Sparkle, a glowing tooth at the top of a crystal mountain.

PLAY YOUR WAY
Play with keyboard and mouse or an Xbox controller. Change the keys and buttons in Controls, and How to Play shows each way to control MouthLife.

LEARN
Explore an interactive 32-tooth chart with a Spot Quiz and a Tooth History Book. Find out why enamel is harder than iron, how saliva and fluoride protect against acid, and why flossing reaches the hidden sides of every tooth.

KIND BY DESIGN
No scolding and no streaks to lose. No ads, no accounts, no tracking and no in-app purchases. Everything stays on your PC, and the game works offline. Move your progress to your other devices with a Sync Code or a backup file, no account needed. Links to dental charities wait behind a quick math question.

TEN LANGUAGES
English, Spanish, French, German, Japanese, Korean, Portuguese, and Chinese (Simplified, Traditional for Taiwan and Traditional for Hong Kong).

MouthLife is an educational game and brushing timer, not a medical tool.
```

**Product features** (up to 20, 200 characters each, no bullets):

```text
Guided 2-minute brush, one quarter of the mouth at a time
Guided flossing and an optional fluoride rinse
3D tooth-cleaning game across five cities
Keyboard and mouse or Xbox controller, with keys you can change
Interactive 32-tooth chart, Spot Quiz and Tooth History Book
Works offline; no ads, accounts or tracking
Move progress between devices with a Sync Code or backup file
Ten languages
```

**What's new in this version:** leave empty for the first submission.

**Search terms** (if Partner Center shows the field; older guidance allows up to 7 terms of up to 30 characters each):

```text
toothbrush timer
brushing teeth
flossing
dental health
plaque
fluoride
healthy habits
```

**Copyright and trademark info:** `2026 Jeffrey A. Brick` (the same line as the App Store listing).

## Screenshots and images

Partner Center needs at least one screenshot. Microsoft recommends four or more for each device family. Desktop screenshots are PNG files of at least 1366 x 768, up to 3840 x 2160, in landscape or portrait, at most 50 MB each, up to 10 of them. Each can have a caption of up to 200 characters. Keep important visuals in the top two-thirds, because text overlays may cover the bottom third. Don't add logos or marketing text.

Best: capture fresh **1920 x 1080** (or 3840 x 2160) PNGs from the installed Windows app during the physical acceptance run: Home, the 2-Minute Brush, a city stage (Toronto), the city finale and the 32-tooth chart. The Store wants screenshots that show the Windows app as players will see it.

Existing captures in the repo, and how far they go:

| Capture | Size | Use |
| --- | --- | --- |
| `store/google-play/tablet-10in/01-home.png` to `04-ending.png` | 1440 x 2560, portrait | Same web game the Windows app runs, so the screens match. They meet the portrait minimum. Use them only as a stopgap, because they come from an Android tablet and are portrait. |
| `store/app-store/screenshots/mac/01-home.png` to `04-city-finale.png` | 2560 x 1600, landscape | Big enough, but they show the native Mac app, whose screens differ from the web game. Use them as a framing reference, not as uploads. |
| `docs/lighting-pass/dive-lighting-desktop.jpg` | 1832 x 1843, JPEG | Not a PNG, and a lighting study. Not suitable. |

Other images:

- **1:1 app tile icon, 300 x 300 PNG** (strongly recommended; otherwise the Store uses the package's logo). Scale it from `public/icon-512.png`, the same art as `store/google-play/icon-512.png`.
- **16:9 Super hero art, 1920 x 1080 or 3840 x 2160 PNG** (recommended). No text and no app UI. The Play banner `store/google-play/feature-1024x500.png` is too small and has the wrong shape. A new render from the same sunrise scene with HYDRA-1 would fit. Use five-point stars in any sparkle.
- 2:3 poster art and 1:1 box art apply to games and Xbox. MouthLife is listed as an app, so skip them.
- Trailers are optional. Skip them for now.

## Submission options

**Restricted capabilities: `runFullTrust`** (Partner Center asks why the package declares it):

```text
MouthLife is a desktop app built with Electron and packaged as MSIX. runFullTrust is required because the app's entry point is the Win32 executable MouthLife.exe (Windows.FullTrustApplication), which Electron needs in order to run. The app loads only the files in its package. It keeps its save in the package's LocalState folder, and opens a short list of dental charity web pages in the default browser only after the player answers a math question. It runs no services or drivers and needs no administrator rights.
```

**Notes for certification:**

```text
MouthLife needs no account or sign-in, has no ads or in-app purchases, and works fully offline. Its only network request: at most once a day it reads one small file on the MouthLife website (https://jbrick2070.github.io/MouthLife/store-versions.json) to learn the version in the Microsoft Store. It sends nothing about the player. If that version is newer, Home shows a small note whose Update button opens this game's Store page after a math question.

HOW TO TRY CORE FEATURES
- 2-Minute Brush: on Home, select the green "2-Min Brush" button. The brush runs on its own for two minutes with chimes and voice cues and can be stopped early, followed by guided flossing and an optional fluoride rinse.
- 3D game: on Home, select the city card below "2-Min Brush" to pilot HYDRA-1. Keyboard and mouse or an Xbox controller both work. Pause shows the controls, and How to Play explains each way to play.
- Progress transfer: the Sync menu makes a Sync Code or a JSON backup file on the PC and restores one. Nothing is uploaded.

EXTERNAL LINKS
- The Charity view links to three independent dental charities. Each link opens in the default browser only after a multiplication question. MouthLife is not affiliated with them and handles no donations.

AUDIO
- Music plays only while the app is open. There is no background audio.
```

## After submission

- Record the submission date, the package SHA-256 from the build receipt and the certification result in `windows/README.md` under "Store candidate".
- Keep `windows/msix/store-identity.json` at the package version that was submitted. Raise it before the next submission.
- **Only after the Store shows the new package live**, set `"windows"` in `store/store-versions.json` to its version (for example `1.0.6.0`) and merge to master, which publishes it on the website. Installed copies of the Store app read that file at most once a day and, when it names a newer version than their own, show "MouthLife 1.0.6 is in the Microsoft Store" with an Update button. Changed too early, it would send players to a Store page that still offers the old version. To confirm what is live, the Store's public catalog names the package version: `https://displaycatalog.mp.microsoft.com/v7.0/products?bigIds=9PJQC97W6XFQ&market=US&languages=en-us` (look for `PackageFullName` `Fluxxuuss.MouthLifeBrushPlay_<version>_x64__nd3weheqf7a06`). A test of the file (`tests/storeUpdateNotice.test.ts`) refuses a version above the Store profile's in `windows/msix/store-identity.json`, and the website's deploy runs the tests first, so raise the profile (done before submitting) before this file. Until master deploys a change, the site keeps the old file (GitHub Pages may serve it for up to 10 more minutes).
