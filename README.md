# MouthLife: The Plaque Dimension

A stylized-3D biophysical dental arcade adventure and daily **"Smooth Bask"** oral-care ritual — featuring **two complete implementations** in one repository:

1. **🍎 `native-apple/` — Primary 100% Native Swift + Metal 120Hz ProMotion App (iOS / iPadOS / macOS / watchOS):** Zero WebViews, zero JS wrappers, zero third-party packages — pure Swift 6, custom Metal enamel/gingiva/Earth shaders, dual-deck hardware AAC Live Earth Radio + 48-voice `AVAudioEngine` procedural DSP synth, 8-language hands-free `AVSpeechSynthesizer` mirror coach, `CoreMotion` 120Hz gyroscope liquid-slosh spirit-level physics, `CoreHaptics` enamel feedback, Apple Watch app + Home/Lock Screen widgets, opt-in Apple Health Toothbrushing logging, and Liquid-Glass `SwiftUI` overlays.
2. **🌐 `src/` & `android/` — Cross-Platform Web / Offline PWA & Android Edition (`TypeScript` + `Vite 6` + `Three.js r174` + `Capacitor 8`):** Runs in any desktop or mobile browser and on Android with byte-compatible `ML2:` Base64URL Sync Codes shared with `native-apple/`.

---

## 🍎 Quick Start — Native iOS / iPadOS / macOS (`native-apple/`)

```bash
cd native-apple

# 1. Run all 16 deterministic MouthLifeCore biophysics, coach & gyro unit tests
swift test

# 2. Open in Xcode (Simulator, Mac, or Physical 120Hz ProMotion iPhone)
open MouthLife.xcodeproj

# 3. Headless CLI Release Builds (iOS + macOS)
xcodebuild -project MouthLife.xcodeproj -scheme MouthLife -configuration Release -destination 'generic/platform=iOS' CODE_SIGNING_ALLOWED=NO build
xcodebuild -project MouthLife.xcodeproj -scheme MouthLife -configuration Release -destination 'generic/platform=macOS' CODE_SIGNING_ALLOWED=NO build
```

See **[`native-apple/README.md`](native-apple/README.md)** and **[`AGENTS.md`](AGENTS.md)** for the full native Swift/Metal architecture map, shader uniform layout, audio/gyro pipelines, and AI coding-agent handoff notes.

---

## 🌐 Quick Start — Web / PWA (`src/`)

```bash
npm install
npm test          # Run all the Vitest unit tests
npm run dev       # Start local Vite dev server (http://localhost:5173)
npm run build     # Type-check & build production PWA bundle into dist/
```

---

## 🌐 Languages (Apple, Web & Android)

Every edition of MouthLife (`native-apple/`, web, and Android) runs in English, Spanish, French, German, Brazilian Portuguese, Japanese, Korean and three kinds of Chinese (简体中文 Simplified, 繁體中文（台灣）Traditional for Taiwan, 繁體中文（香港）Traditional for Hong Kong), picked from the device or browser language and changeable in Profile & Settings or during Brush-Along. The spoken brushing coach follows the same setting. It is deliberately minimal: it counts the four quadrants ("One" to "Four") and says one word at each stage change ("Floss", "Rinse", "Done"); chimes and the screen carry everything else. Simplified Chinese speaks with a Mainland Mandarin voice, Taiwan with a Taiwan Mandarin voice, and Hong Kong with a Cantonese voice; Hong Kong's screen text is standard written Chinese, and only its spoken cues use Cantonese wording.

- `npm run i18n:extract` collects every on-screen string into `src/i18n/strings.en.json` (a test fails if it is out of date).
- `npm run i18n:translate -- <lang>` translates missing strings with the Antigravity CLI (`agy`), using a per-language glossary of game terms.
- `node scripts/i18n-review.mjs <lang>` has a second model review every pair; changes are listed in `src/i18n/locales/<lang>.review.md`.
- `node scripts/i18n-native.mjs` writes the shared catalogs into `native-apple/Sources/MouthLifeCore/Config/L10nCatalogs.swift` so the native Apple app, Apple Watch app, and widgets share the exact reviewed translations.

## 🎮 Playable Modes & Features

- **🪥 3-Stage Hands-Free Bathroom Mirror Ritual (`native-apple/` and web, `+100 F⁻` Total):** *(The web edition has the same timeline, mirror compass, 8-language voice coach via the browser's speech synthesis, upper + lower arches, and rewards. The web edition also shows a guided 3D toothbrush, a floss pick and a purple rinse wash. Both editions play the same bundled music tracks. Still native-only: the rinse cup model, haptics and tilt slosh on desktop.)*
  1. **Stage 1 (`2:00` Brushing, `+50 F⁻`):** Hands-free, eyes-optional progression (`12 × 10s`: `Q1 → Q2 → Q3 → Q4`, `Outer 45° Gumline → Chewing Grooves → Inner Vertical`), body-locked **Mirror Arch Compass** (`Screen-Left = Patient Left`, `Screen-Right = Patient Right`), 3D **45° Bristle Angle Wedge**, **3-State Metal Enamel Awakening**, **10-Language Minimal Voice Coach** (`EN`, `ES`, `FR`, `JA`, `ZH`, `ZH-Hant`, `ZH-HK`, `KO`, `PT`, `DE`; speaks only the quadrant number `One`–`Four`, matched by a step number beside the headline, then `Floss` / `Rinse` / `Done`; surface changes are earcons only) with `-8.4 dB` music ducking, and `3… 2… 1…` final 3-second musical anticipation.
  2. **Stage 2 (`0:45` 3D Y-Bow Floss Pick Bonus, `+25 F⁻`):** Animated 3D Y-bow floss pick (`Pick` / `String` toggle) demonstrating gentle wiggle-glide past contact points and two-wall C-hug sweeps across all 26 interdental gaps (Upper → Lower arch).
  3. **Stage 3 (`1:00` Fluoride Rinse, `+25 F⁻`):** Follows common fluoride-rinse label directions; optional, age 6+ (`10 mL`, `[60s | 30s]` toggle, 30-minute post-rinse no-water lock-in reminder) with a 3D `10 mL` pouring cup, swirling Royal Amethyst vortex + `24` `F⁻` bubbles, 28-crown purple-to-24k-gold Fluorapatite Metal shader seal, and **auto-detecting 120Hz `CoreMotion` Gyroscope Liquid Slosh + Cheek-to-Cheek Spirit-Level Bubble Gauge** when picked up during the swish!
- **✦ Cosmic Stardust & Mohs Hardness Intro** — Interactive 3D journey from stellar nucleosynthesis (`⁴⁰Ca`, `³¹P`) to hydroxyapatite (`Mohs 5`, harder than iron) vs. bacterial acid (`pH 5.5` vs. fluorapatite `pH 4.5`).
- **🦷 Smooth Bask Companion Hub & Live Earth Radio** — Interactive 14-crown 3D dental arch (rub teeth for crystalline glass-harp chimes + handheld wet-enamel specular glint), **10-Track Mastered AAC Soundtrack** (`Sanctuary`, `Toronto`, `New Orleans`, `Tokyo`, `Accra`, `Aurora`, `Brush-Along`, `Cosmic`, `Pulp Rescue`, `Victory`, plus 6 city and ending finale songs) driving 3-band 120Hz audio-reactive shaders, **Interactive 32-Tooth Clinical Chart** (`ADA Universal #1–#32`, `ISO 3950 FDI 11–48`, `Palmer` + Spot Quiz + 4-layer Cross-Section), non-punitive **Saliva Stasis** (`>= 45%`), and portable `ML2:` sync codes.
- **🌍 5-World Earth-to-Orbit Arcade Campaign + 90s Pulp Rescue:**
  1. **`world_1` — Plaque City** *(Toronto • 1498 Beijing & 1683 Leeuwenhoek)* — Pellicle shear, interdental Floss Tether-Zips & molar fissures.
  2. **`world_2` — Gumline Crescent** *(New Orleans • 1819 Parmly & 1948 Dr. Charles Bass)* — Gentle moving 45° sulcus care vs. heavy stationary gum irritation.
  3. **`world_3` — Neon Acid Clock** *(Tokyo & Chicago • 1940 Dr. Robert Stephan)* — Repeating sweet-sip pH plunges below `5.5` & salivary bicarbonate buffering.
  4. **`world_4` — Fluoride Coast** *(Accra & Colorado Springs • Ancient Miswak & 1901–1945 Fluoride Discovery)* — Tart organic-acid basins & live enamel conversion into acid-defying fluorapatite (`pH 4.5` critical).
  5. **`world_5` — Slime Dome** *(Station Aurora, 408 km LEO • 1973 NASA Skylab & 1978 Costerton Biofilms)* — Zero-G quorum-sensing EPS polymer shields cracked via Floss shear & Fluoride-Bicarb Surge waves.
  6. **`pulp_rescue` — 90s Emergency Molar Scramble** — Fast non-punitive rescue when repeated treats breach Enamel → Dentin → Pulp (with a safe `50%` Calcium-Hydroxide stabilization floor on timeout).
- **🏙️ City skylines that wake up as you clean (both editions):** every stage has a flat vector skyline of its real city standing along the far edge, under that city's own sky, with small props down the sides: Toronto at sunrise (CN Tower, City Hall's curved towers, the low stadium dome, the bank towers, a red streetcar, the islands' lighthouse); New Orleans at dusk (the cathedral between its arcaded halls, iron galleries hung with Mardi Gras beads, a neon trumpet, the riverboat and the cantilever bridge); Tokyo by night (Fuji and the bullet train, a pagoda under cherry blossom, Tokyo Tower, the Skytree and a giant neon acid clock) with 1940 Chicago to the east (Board of Trade, the Wrigley clock tower, the Palmolive beacon); Accra at sunset (lighthouse, Nkrumah Mausoleum, Black Star Gate) with Pikes Peak and the Garden of the Gods beyond; and the curve of the Earth under Station Aurora, an astronaut on a spacewalk and gold-foil Skylab. The sky over each district brightens as it gets clean, and its windows, signs and lamps switch on a few at a time, then blaze when the district is sealed. Small things move: streetcars glide, clock hands turn, beacons blink, palms sway (all still with Reduce Motion on). Each city is one small text drawing in `src/config/skylines/` that both editions read.
- **🎆 A finale for every city, and the Starlight Sparkle (both editions):** sealing a city's last zone freezes the game and fades into that city at night. The probe flies up and sweeps the skyline, every light coming on behind it to a climbing tune; the camera pulls back on the whole city; then the city celebrates in its own way (red-and-white fireworks over Toronto's lake, Mardi Gras beads in New Orleans, Tokyo pulsing to the beat, hot-air balloons over Colorado, shooting stars round Station Aurora) and its host pops up to say thank you. A last rocket bursts into the city's sign (maple leaf, fleur-de-lis, neon acid clock, black star, crescent Moon), the sparks pull together into a coin, and the probe rises to hold it up to a fanfare before it clicks into its cusp of the **Starlight Sparkle**, a big white tooth. Then a mountain rises with a ledge per city and the Starlight Sparkle on its peak, up among the stars where the game began, and the probe hops up to its ledge ("2 more to the top", the next city named) while the music hangs on a chord that is not finished yet; the city that completes the set climbs all the way to the top. A lower first molar has five cusps, one per city, finished Clean, Polished or Pristine (white enamel that gets brighter; round a Pristine piece the stardust of the opening swims like a school of fish) by your best grade there, so replays can upgrade a piece. The fifth city also plays the ending: the molar assembles, the five cities roll by as credits, then the molar smiles (gold in every city makes it wink) and gives you a long hug, squeezing and sending up hearts to a little music-box lullaby. Each city has its own instrument; everything is computed from one shared timeline (`src/config/cityFinale.ts`, Swift twin `CityFinale.swift`) so both editions play the same show. Each finale is exactly 30 s and the ending 72 s (its song 60 s, then the hug), so drop-in songs (`finale_<city>.m4a`, `finale_ending.m4a`, cue sheet in `docs/music/README.md`) can be made to fit; with a song, the synth plays only the show's sound effects (and, after the ending's 60 s song, the lullaby under the hug). Skip after a moment; Reduce Motion fades instead of flying. The molar on the Home screen shows your pieces and, once complete, replays the ending. The whole show is filmed in 3D like a little movie: the city is a glowing cut-paper diorama reflected in the water under an aurora, the camera swoops through it, the fireworks burst and burst again, each city's sign blooms into a fractal of itself (a maple tree of maple leaves, a rosette of fleurs-de-lis, clocks within a clock, stars on a star, a galaxy of moons), the Starlight Sparkle is a white enamel tooth with a socket for each piece, the mountain is a spire of hexagonal crystal columns like the rods in enamel, and the grand finale ends with the white tooth smiling in front of a fractal of starlight (`src/config/finale3d.ts`, Swift twin `Finale3D.swift`).
- **🏠 One sign for the main menu:** every button that leads back to the Hub is a bright white pill with a house on it (stage HUD, pause card, 2-Min Brush bar). On phones the stage's house pauses first, so a stray thumb never ends a dive.

---

## 🗂️ Repository Map

```text
MouthLife/
├── AGENTS.md                             # AI coding-agent orientation & architectural invariants
├── LICENSE                               # MIT License (source code only)
├── THIRD_PARTY_NOTICES.md                # Third-party package notices (web & Android; none on Apple)
├── native-apple/                         # 🍎 100% Native Swift + Metal 120Hz ProMotion App (iOS/iPadOS/macOS/watchOS)
│   ├── MouthLife.xcodeproj/              # Xcode project + schemes (bundle ID: org.mouthlife.plaque)
│   ├── Package.swift                     # Pure SwiftPM package (MouthLifeCore, MouthLifeWatchUI, MouthLifeWidgetUI)
│   ├── Sources/MouthLifeCore/            # Deterministic Swift biophysics, 3-stage coach, GyroSloshSim & ML2: saves
│   ├── Tests/MouthLifeCoreTests/         # XCTest suites (biophysics, subrect RGBA, 3-stage coach, gyro slosh)
│   ├── MouthLifeWatch/                   # Standalone watchOS brushing timer with Always On & wrist haptics
│   ├── MouthLifeWidgets/                 # iOS/iPadOS/macOS Home Screen & Lock Screen WidgetKit extension
│   └── MouthLifeApp/                     # AppCoordinator, Metal shaders, SceneKit 120Hz loop, Audio/Gyro & SwiftUI
│       ├── Audio/                        # NativeSoundEngine (AAC deck + 48-voice DSP + TTS), Haptics, MotionTiltMonitor
│       ├── Music/                        # 16 mastered hardware-AAC (.m4a) tracks (10 stations + 6 finales)
│       ├── Render/                       # EnamelShaders.swift, ProceduralMeshBuilder, MouthLifeSceneController
│       └── UI/                           # Liquid-Glass SwiftUI views (Hub, BrushAlong + Gyro Bar, Arcade, 6 Sheets)
├── android/                              # 🤖 Capacitor Android project (API 24–36, offline WebView + on-device TTS)
├── docs/
│   ├── GDD_AND_ARCHITECTURE.md           # Biophysical & engine design specification
│   └── MAC_AND_IOS_PORTING_SPEC.md       # Native Swift + Capacitor porting blueprint
├── public/                               # Web PWA manifest, icons, privacy.html & offline sw.js
├── src/                                  # 🌐 TypeScript + Three.js Web/PWA edition
└── tests/                                # Vitest suites (deterministic web tests)
```

---

## 💛 Enjoyed MouthLife? Support Real-World Smiles — [SmileOnU.org](https://smileonu.org/)

If you enjoyed playing **MouthLife**, please consider supporting [**SmileOnU**](https://smileonu.org/) — a U.S. **501(c)(3) public charity** founded in 2012 by BB Maboby that provides free, life-changing dental care, pain relief, oral health education, and reconstructive dental services to underserved children, adults, and communities across the United States and around the world.

- **Donate Directly:** [https://smileonu.org/donate/](https://smileonu.org/donate/)
- **Official Website:** [https://smileonu.org/](https://smileonu.org/)
- **Core Humanitarian Programs:**
  - **New Smile Program** *(U.S. hardship restorative care)* — [https://smileonu.org/new-smile-program/](https://smileonu.org/new-smile-program/)
  - **Mobile Dental Outreach** *(Southern California volunteer clinics & oral health education)* — [https://smileonu.org/mobile-dental-outreach/](https://smileonu.org/mobile-dental-outreach/)
  - **International Dental Clinics** *(Global relief & Baja, Mexico orphanage dental camps)* — [https://smileonu.org/international-dental-clinics/](https://smileonu.org/international-dental-clinics/)
- **Get Involved & Learn More:**
  - **Volunteer (Doctors, Hygienists, Assistants & Community Volunteers):** [https://smileonu.org/volunteer-application/](https://smileonu.org/volunteer-application/)
  - **Become a SmileOnU Partner Dentist:** [https://smileonu.org/become-a-smileonu-dentist/](https://smileonu.org/become-a-smileonu-dentist/)
  - **Message from the Founder:** [https://smileonu.org/message-from-the-founder/](https://smileonu.org/message-from-the-founder/)
  - **Board of Directors:** [https://smileonu.org/board-of-directors/](https://smileonu.org/board-of-directors/)
  - **Upcoming Clinics & CEUs for Charity:** [https://smileonu.org/upcoming-events/](https://smileonu.org/upcoming-events/)

### More free dental care charities

**MouthLife is an independent app. It is not affiliated with, sponsored by or endorsed by SmileOnU, Remote Area Medical, America's Dentists Care Foundation or any other charity it lists.** The charity sheet shows this notice in both editions.

The charity sheet in both editions also lists further charities under SmileOnU. Each opens the charity's own website; MouthLife takes no fee and never handles donations.

- **Remote Area Medical (RAM)** — U.S. 501(c)(3) nonprofit running free pop-up dental, vision and medical clinics since 1985. Donate: [https://www.ramusa.org/donate/](https://www.ramusa.org/donate/) • Clinic schedule: [https://www.ramusa.org/schedule/](https://www.ramusa.org/schedule/) • Volunteer: [https://www.ramusa.org/volunteer/](https://www.ramusa.org/volunteer/)
- **Mission of Mercy Dental Clinics (America's Dentists Care Foundation)** — U.S. 501(c)(3) nonprofit that has supplied equipment for free two-day Mission of Mercy dental clinics since 2008. Donate: [https://adcf.net/donate/](https://adcf.net/donate/) • Clinic schedule (patients and volunteers): [https://adcf.net/clinic-schedule/](https://adcf.net/clinic-schedule/). Use `adcf.net` only: the foundation's former domain `adcfmom.org` no longer belongs to it.

**Changing the How to Play guide:** the cards and button labels live in `src/config/tutorial.ts`, with a word-for-word twin in `native-apple/Sources/MouthLifeCore/Config/TutorialGuide.swift`. Change both, then run `npm run i18n:extract`, `node scripts/i18n-translate.mjs <lang>` for each language, and `node scripts/i18n-native.mjs`. `tests/tutorial.test.ts` fails if the two editions' words drift apart. The guide's pictures are real frames of the game in `src/assets/guide/` (the native app bundles the same folder); retake them with `scripts/guide-shots/` when the game's look changes.

**Adding another charity:** verify every fact and link on the charity's own website, add one entry to `MORE_DENTAL_CHARITIES` in `src/config/charityInfo.ts` and the matching entry to `CharityInfo.moreCharities` in `native-apple/Sources/MouthLifeCore/Config/CharityInfo.swift`, then run `npm run i18n:extract`, add the new strings to `src/i18n/locales/*.json`, and run `node scripts/i18n-native.mjs`.

*(MouthLife is a free, independent dental arcade & brushing companion encouraging players who enjoy the game to support charitable dental relief directly at SmileOnU.org.)*

---

## License

The source code in this repository is licensed under the MIT License (see [LICENSE](LICENSE)). The MouthLife name, app icon, artwork, music and audio in the music folders, store graphics, and screenshots are not covered by the MIT License and remain all rights reserved. The native Apple app uses no third-party packages; third-party packages shipped in the web build and Android app are listed with their licenses in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
