# MouthLife VR — Quest 3S Headset Test Kit

> Written for the owner's physical Quest 3S check (see `docs/vr-sprint-plan.md` §14 & J4).
> Do not treat any `[H]` item as signed off until it is checked off on real hardware.

Write down the headset software version before starting:

- **Headset / OS version:** `____________________`
- **Browser version:** `____________________`
- **Tester(s):** `____________________`

---

## 1. Build, Serve, and Open by Cable

**Once, before the first test:** turn on developer mode for the headset (Meta Horizon phone app, the headset's settings), plug it into the Mac mini with a data cable, put it on, and on the "Allow USB debugging" prompt tick "Always allow from this computer" and press Allow.

Then run on the Mac mini:

```bash
node scripts/quest/headset.mjs start
```

It builds the test version, opens it in the headset's browser and prints a line of frame times every 2 seconds until Ctrl+C. Press Enter VR in the headset. In a second Terminal window:

```bash
node scripts/quest/headset.mjs tune list scale          # settings and their values
node scripts/quest/headset.mjs tune strokeCm 6          # change one while the headset is worn
node scripts/quest/headset.mjs note "judder in turns"   # keep a remark with the reading
node scripts/quest/headset.mjs summary                  # a table per place
```

p95 and p99 cover up to the last minute spent in that place, so after a `tune` wait a minute before judging them, or go by fps and share on time. Changed settings last until the page reloads. The logs stay on this Mac, in `reports/vr-headset/`.

### By hand

```bash
npm run build:quest:test
npx vite preview --mode quest-test --host 127.0.0.1 --port 4173
~/Library/Android/sdk/platform-tools/adb devices
~/Library/Android/sdk/platform-tools/adb -s <headset serial> reverse tcp:4173 tcp:4173
```

Then on the Quest 3S browser, open:

```text
http://localhost:4173/?timer=1
```

(`localhost` is accepted as a secure context by WebXR; `?timer=1` turns on the on-screen frame timer without saving anything. `?tune=name:value` overrides work only in `quest-test` builds.)

---

## First Look (20 minutes, do this first)

Nothing here has been seen in a headset before. Play in this order, sitting down, and stop at once if you feel unwell. For anything odd, say it aloud or run `headset.mjs note "..."` at the time.

1. **Link:** the frame-time lines keep coming on the Mac while you wear the headset, also after you take it off for a minute and put it back on.
2. **Prologue, in the headset:** it starts dark for a second or so, and buttons do nothing yet. Then the star lights up and its light runs out over the sky: say whether the dark start feels too long. Painted clouds and stars all round, also below you. A cluster of blue crystals grows in front of you, with atoms on their paths round it. Grab it, turn your wrist, and pass it to the other hand: it turns with your hand and never jumps.
3. **Prologue samples:** the gold, iron, quartz, enamel and diamond pieces look like real ones. The card's words are easy to read without leaning in.
4. **Home:** the Earth looks sharp and real, at a comfortable distance. `‹` and `›` and the stick turn it to each city smoothly; the pin you point at is the one that is picked. The pins, the small space station above and the tooth in its life ring on the right look solid, and the glow shows clearly which one is chosen.
5. **Home, look round and down:** the painted Earth below you and the clouds behind you look right from every side. The bench, lamp and plant are not in the way of the globe or its card, and you see the Travel button at first glance.
6. **Toronto, in the cab:** both gloves have their thumbs on the inside and close round the stick and the lever. The see-through teaching glove looks like a hand and shows the move clearly. The goal card stands upright in front of you with the gauges beside it: read both without leaning, and say whether they hide the street.
7. **Toronto, 5 minutes of play:** `>= 72` fps with no hitch when a germ, a card or a new effect first appears. Fire a Surge: its wave runs out and leaves gold stars behind. Say whether that is easy on the eyes.
8. **One flight:** comfortable, and the edge of the view closes in smoothly. Since 2026-12-25 it closes only in the fastest part of the flight; before, it closed for most of it. If that feels too open, choose `Strong` under Settings, Comfort edge. The titles on the mountain ("Toronto Shines!" and the two after it) stand at the big tooth's top edge: say whether you can read them, and whether they should be larger or higher.
9. **Bare hands (5 minutes):** put both controllers down and wait until your hands appear.
   - On Home, open Settings: the line at the bottom reads "Point and pinch, or touch a button". Do both.
   - Choose Replay intro. Take the crystal with a pinch at the fingertips, then with a closed fist; pass it from hand to hand. It never jumps, and holding it never presses Next or Skip.
   - In Toronto, close a fist round the stick and drive, then let go. The gloves sit on your own hands.
10. **Sound:** with the volume up, listen for clicks or pops when many germs burst at once and when a flight starts.

If your eyes work hard to focus on the city pins, try `tune homeGlobeDistM 0.8` (0.65 now). For the crystal, `tune prologueCrystalDistM` (0.55 now). If frames drop, try `tune standardScale`. If a fist does not take hold, try `tune grabCloseCm 7` (6 now); if it takes hold too easily, `tune grabCloseCm 5`.

---

## 2. Comfort and Frame Rate (20 minutes)

- [ ] **Frame rate (Toronto, 5 min):** Play Toronto in the cab and check the `?timer=1` strip. **Pass:** `>= 72` fps in 99% of frames. Adjust `TUNING.standardScale`, `TUNING.highScale`, or `TUNING.targetFrameRateHz` if needed.
- [ ] **Flight comfort (twice):** Complete or trigger Toronto's flight twice. **Pass:** comfort edge closes cleanly during flights, discomfort stays `<= 2 / 10`. (Note: flight ring radius has no `TUNING` name; it is `RING_FLIGHT.radius` in `src/quest/finale/ridePath.ts`.)
- [ ] **Still views (once):** Run one flight with Still views / Reduce Motion enabled. **Pass:** no camera drift or vignette flicker.
- [ ] **Worst-budget view (2 min):** Hold at the worst spot printed by `citybudget`. **Pass:** frame rate holds `>= 72` fps without hitching. Adjust `TUNING.standardScale` / `TUNING.highScale` if slow.
- [ ] **Card readability & reach:** Read the pause, settings, and victory cards without leaning forward; toggle `Normal` vs `Near` reach. Adjust `TUNING.cardReachM`, `TUNING.reachNearM`, `TUNING.captionTextPx`, or `TUNING.captionBelowDeg` if uncomfortable.
- [ ] **System menu isolation:** Open the Quest system menu while a score card is up and press controller buttons. **Pass:** game stays paused and nothing fires underneath.
- [ ] **Seat height & horizon:** Cycle seat height and confirm horizon stays level (never tilts in turns). Adjust `TUNING.seatHeightStepM`.
- [ ] **Zip / knock blink:** Trigger consecutive Floss Zips and confirm blinks stay comfortable (`0.34 s`, `< 3 Hz`).
- [ ] **Cab relief & materials:** Inspect cab paint relief (`cab_relief` v4 kept; `enamel_relief` and `gum_relief` omitted per G2 audit). Adjust `TUNING.cabReliefGloss`, `TUNING.cabReliefSatin`, `TUNING.cabReliefRubber`, or `TUNING.cabReliefTileM`.
- [ ] **Audio balance & captions:** Verify spatial audio direction, caption strip readability, and music ducking under cues. Adjust `TUNING.pannerRefDistance`, `TUNING.pannerMaxDistance`, `TUNING.pannerRolloff`, `TUNING.captionDuckSec`, `TUNING.cockpitHumBaseHz`, `TUNING.cockpitHumSpanHz`, `TUNING.cockpitHumMinGain`, `TUNING.cockpitHumMaxGain`, `TUNING.cockpitTickHz`, `TUNING.cockpitTickMs`, or `TUNING.cockpitTickGain`.

---

## 3. Hands and Controls (40 minutes)

Test **Toronto** and **New Orleans** with: controllers, bare hands, left-handed mode, and one-handed mode.

- [ ] **Brushing by hand vs button:** Scrub plaque using hand strokes and compare with trigger brushing. Does hand brushing feel better? Did the arm tire? Adjust `TUNING.strokeCm`, `TUNING.strokeReverseDot`, `TUNING.circleStrokeCm`, `TUNING.circleTurnDeg`, `TUNING.circleWindowSec`, `TUNING.fullBrushStrokesPerSec`, `TUNING.fullBrushSpeed`, `TUNING.brushStillSpeedMps`, `TUNING.brushStillStopSec`, `TUNING.brushEaseOutSec`, `TUNING.boomSwayGain`, `TUNING.boomSwayMaxM`, or `TUNING.brushBiteDepth`.
- [ ] **Pinch & grab thresholds:** Verify pinches, grabs, and tracking loss release cleanly without stuck tools. Adjust `TUNING.pinchCloseCm`, `TUNING.pinchOpenCm`, `TUNING.grabCloseCm`, `TUNING.grabOpenCm`, `TUNING.handLostLetGoSec`, `TUNING.oneEuroMinCutoffHz`, or `TUNING.oneEuroBeta`.
- [ ] **Virtual stick & lever grab:** Grab and tilt the stick; twist the stick to turn; check haptic notches. Adjust `TUNING.stickGrabCm`, `TUNING.stickDeadZoneCm`, `TUNING.stickFullTiltCm`, `TUNING.stickFullTiltRearm`, `TUNING.stickTwistDeg`, `TUNING.gripNotchStrength`, `TUNING.gripNotchMs`, or `TUNING.gloveSnapLiftM`.
- [ ] **Physical dash buttons & card poke:** Poke dash buttons and reachable cards by fingertip and controller tip. Adjust `TUNING.pokeNearM`, `TUNING.pokeReleaseM`, `TUNING.pokeRearmM`, `TUNING.pokeControllerTipM`, `TUNING.cardReachLeaveSec`, `TUNING.dashButtonY`, `TUNING.dashButtonZ`, `TUNING.dashButtonRadiusM`, `TUNING.dashButtonOuterX`, or `TUNING.dashButtonInnerX`.
- [ ] **Wrist panel & palm-up system gesture:** Look at inner wrist to open the wrist panel; verify palm-up Quest system gesture leaves the game alone. Adjust `TUNING.wristShowSec`, `TUNING.wristOffDeg`, `TUNING.wristPanelLiftM`, or `TUNING.palmToHeadDeg`.
- [ ] **Floss pull & quick pinch:** Trigger floss via quick pinch and pull gestures (two-handed and one-handed). Adjust `TUNING.quickPinchSec`, `TUNING.flossHandsStartCm`, `TUNING.flossPullApartCm`, `TUNING.flossPullMaxSec`, `TUNING.flossOneHandPullCm`, `TUNING.flossOneHandPushCancelCm`, `TUNING.flossDirLockCm`, or `TUNING.flossCrossCheckCm`.
- [ ] **Surge pour gesture:** Pour with two hands to fire Surge; verify re-arming when levelled. Adjust `TUNING.pourHandsMaxCm`, `TUNING.pourTiltDeg`, `TUNING.pourHoldSec`, or `TUNING.pourLevelRearmDeg`.
- [ ] **Pointer rays & hover ticks:** Check lead/secondary rays on Home and cards and subtle hover ticks. Adjust `TUNING.leadRayOpacity`, `TUNING.secondaryRayOpacity`, `TUNING.leadRayWidthM`, `TUNING.secondaryRayWidthM`, `TUNING.defaultRayLengthM`, `TUNING.hoverTickStrength`, or `TUNING.hoverTickDurationMs`.
- [ ] **Look-and-pinch (Vision Pro only, if available):** Not tested on hardware. If borrowing a Vision Pro, check `TUNING.pinchTapMaxSec` and `TUNING.pinchMoveCm`.
- [ ] **Record preferred `?tune` overrides:** `________________________________`

---

## 4. First Time Player Test (60 minutes)

Watch someone who has never seen the game — do **not** explain controls:

- [ ] **Prologue:** Enamel crystal opens on first Enter VR; grab/pass/Skip work naturally. Adjust `TUNING.prologueCrystalDistM`, `TUNING.prologueCrystalRadiusM`, `TUNING.prologueGrabRadiusM`, `TUNING.prologueSampleSpanM`, or `TUNING.shelfGrabCm`.
- [ ] **Home in orbit:** Select a city pin cleanly (`>= 7 cm` spacing); inspect Starlight Sparkle finishes, Acid Rush toggle, Settings, and Replay intro. Adjust `TUNING.homeGlobeRadiusM`, `TUNING.homeGlobeDistM`, or `TUNING.homePinHitRadiusM`.
- [ ] **First zone seal (< 4 min):** Measure time from Enter VR to first zone sealed. **Pass:** under 4 minutes, and they ask to try another city.
- [ ] **Flow, Acid Rush & last-bit glints:** Observe clarity of `lastBitGlintSec`, Flow warmth, and Acid Rush pacing. Adjust `TUNING.lastBitFraction`, `TUNING.lastBitGlintSec`, `TUNING.foamStrokeMaxPerSec`, `TUNING.flowStepSec`, `TUNING.flowGapSec`, `TUNING.flowWarmFullSteps`, `TUNING.flowWarmEaseSec`, `TUNING.acidRushSipSec`, `TUNING.acidRushTokyoSipSec`, `TUNING.acidRushExtraSugars`, `TUNING.acidRushParScale`, `TUNING.vrParTimeScale`, or `TUNING.rescueDurationSec`.

---

## 5. Offline Check in Real Safari (`public/sw.js`)

Before shipping any update to `public/sw.js`:

- [ ] Open the published web page once in Safari (and from an iPhone Home Screen icon) while online so the worker installs and caches all scripts/styles.
- [ ] Turn on Airplane Mode (offline), close the tab/app completely, and reopen it. **Pass:** the page loads cleanly (never a blank screen).
- [ ] Reconnect online and confirm updates load without getting stuck on a stale bundle.

---

## 6. Decisions Recorded After Headset Testing

- Final `TUNING` values: `________`
- Target refresh rate (`72` vs `90` Hz): `________`
- Final triangle limit: `________`
- Standard quality framebuffer scale: `________`
- Wider flight rings (`RING_FLIGHT.radius` in `src/quest/finale/ridePath.ts`): `yes / no`

---

## 7. Automated Long-Run & Open Items (Updated After Step 10)

- **J3 1-hour soak (`gate.sh long` on `b1b3d8d8`, `reports/vr-gate/1220-0920-long-b1b3d8d8/long.log`):** **`GATE PASS: long b1b3d8d8, 62 min`** (`6/6 checks passed`). Completed 25 full laps in **3,719 s (62.0 min)**, `0` console/page errors, `0` off-device requests. `geometries = 58`, `textures = 47`, and `programs = 54` (`<= 56`) across all 25 laps (`namesStable = true`, `anyMonotonic = false`). (Supersedes the earlier Step 8 soak on `470106b4`, where `prog` was `65 -> 66` and `audioLive` was `83 -> 89`.)
- **Audio-node check in headless Chrome:** Confirmed `AudioContext` ran actively during the 1-hour soak (`209,576` audio nodes started across 25 laps); `audioLive` stayed strictly bounded in `[69, 86]` (cold `83`, warm `82`, last `86`, `audioCeiling: 107`, `anyMonotonic: false`).
- **2D web true-up browser animation-frame intervals (`scripts/web-models/trueupShots.mjs --time-gpu` on `8c1382d7`):** Phone (`390×844`) `16.67 ms`, desktop (`1280×800`) `16.66 ms` (locked 60 Hz trimmed animation-frame interval; not a direct GPU-time delta; `0` console/page errors; Meshy `toothbrush` 4,500 tris + `floss_pick` 4,200 tris, `594.4 KB <= 1.5 MB`).
- **Relief-tile audit:** `cab_relief` v4 kept (36,950 B, sha256 `a66455718b1454b69cec1291e2efd13b5434a064a94689d08c04cfbbcf340b8e`, seamless 3×3, seams `1.02/1.01/1.09`, half-shifts all `< 0.3`, Mikkelsen `qR.b` raised bumps verified). `enamel_relief` and `gum_relief` omitted after 2 retries per owner rule #4 (today's look kept in VR and 2D web).
- **Not proven / open / deferred:**
  - All `[H]` items are built and unit/headless tested, **not proven on a headset**.
  - Voice control and VR screen readers are **not met** (`WebXR` lacks both).
  - **Vision Pro** has never been tried on hardware.
  - All 9 VR translation packs (`src/quest/i18n/locales/vr-*.json`) have **not been read by a native speaker**.
  - Apple native app (`native-apple/`) was not touched and does not include the Step 8 2D web Brush-Along model true-up.
  - Closed paths deferred honestly: `src/engine/render/EntityBatchRenderer.ts` (`agy #16`/`#32` flat wake-ring flash) and `src/i18n/strings.en.json` + `src/i18n/locales/*.json` (`agy #49`/`#51`, requires regenerating closed `L10nCatalogs.swift`).
  - `#30` 2D true-up visual before/after, lower-arch/theme coverage, and direct incremental GPU delta remain open / not-proven (only trimmed 60 Hz animation-frame interval was recorded); `webParity.mjs` pixel scope checks Toronto's gameplay frame only.
