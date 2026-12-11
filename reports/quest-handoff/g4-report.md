# MouthLife Quest — Sprint G4 Report ("Feel and guidance")

- **Branch / Worktree:** `quest` (`/private/tmp/mouthlife-quest`)
- **Commit range:** `ea5fbb0..42e8e19` (`10` commits from Q3c head `ea5fbb0`: `c5268b6` G4.0 audio/recording strip, `fa1111f` webParity index base, `bf7518b` G4.1 cab voice & germ pan, `4d7717b` G4.2 scrub feel & synergy lamps, `daab7f1` G4.3 colony rings/columns/needle & 68 px goal text, `927f283` G4.4 smoke/hooks/budget row, `59f2a66` G4.5a SoundEngine web-default hidden guard, `bb83de3` G4.5b independent review fixes, `cde1531` G4.5c scrub-fleck burst isolation + 4 self-culled batches, `42e8e19` G4.5d `--disable-audio-output` headless Chromium flag in `scripts/quest/smoke.mjs`).
- **Independent Reviews:**
  - **Code Review Part 1 (`claude-sonnet-5-5-medium`):** Initial `REQUEST CHANGES` → resolved in `59f2a66` & `bb83de3` → Re-review **APPROVE** (`0` blockers).
  - **Code Review Part 2 (`gemini-4-hydrogen-high`):** Initial `REQUEST CHANGES` → resolved in `bb83de3` → Re-review **APPROVE** (`0` blockers).
  - **Visual Audit (`gemini-4-hydrogen-high`):** **APPROVE** across all 9 before/after screenshot pairs in [g4/](g4/) vs. [g4/before/](g4/before/) (including refreshed needle & em-dash wrap captures).
- **Pre-approved Next Sprint:** [vr-r3/seat-polish-brief.md](vr-r3/seat-polish-brief.md) drafted and pre-code **APPROVED** by Hydrogen ([vr-r3/seat-polish-prereview-hydrogen-r2.md](vr-r3/seat-polish-prereview-hydrogen-r2.md)), ready to start on next resume.

---

## 1. Shared-File Diff Summary (Flagged for Owner)

Per Astra's pre-code review (`g4-brief.md` binding override #1), exactly **two** shared files were narrowly edited outside `src/quest/`, `scripts/quest/`, and `tests/quest*.test.ts`:

1. **`vite.config.ts` (`±8` lines, Quest modes only):**
   - In `quest` and `quest-test` modes (`mode === 'quest' || mode === 'quest-test'`), the bundled music plugin returns `[]` and skips serving or emitting recorded audio tracks.
   - **Web impact:** `0` changes to web `dist/` (verified by `webParity.mjs` ×3 and `tests/questIsolation.test.ts` web-mode music emission test).
2. **`src/engine/audio/SoundEngine.ts` (`+65 / -20` lines, behavior-preserving options):**
   - Adds optional `SoundEngineOptions` (`storage`, `disableRecordings`, `ignoreDocumentHidden`, `masterGain`) all defaulting to pre-G4 web behavior (`localStorage`, recordings enabled, `ignoreDocumentHidden = false`, `masterGain = 1`).
   - All existing audio setters persist through the injected storage handle (defaulting to `localStorage` unchanged, while Quest passes its `mouthlife_quest_` prefixed storage).
   - `ignoreDocumentHidden` gates Quest's XR-session hidden-document bypass (`gatedHidden = ignoreDocumentHidden && hidden`) so default web `SoundEngine` hidden/visibility behavior is 100% preserved (`59f2a66`).
   - Adds small additive `playGermApproach(pan)` on the existing `sfxOut` bus using a `StereoPannerNode` (pan-at-trigger).
   - **Web verification:** `tests/questSoundEngineDefaults.test.ts` proves default web behavior is unchanged; `webParity.mjs` ×3 passed `9/9` (`63/63` files, `62/62` non-index files byte-identical to `d9c7b17`, `index-*.js` byte-identical to `59f2a66`, **`0` pixels differ**).

---

## 2. Shipping Bundle Size & Recording Strip Proof

| Build | Before G4 (`ea5fbb0`) | After G4 (`cde1531` / `42e8e19`) | Bundled Recordings | Leaked `TEST_ONLY_NAMES` |
| --- | ---: | ---: | --- | --- |
| `dist-quest/` (`build:quest`) | `44 MB` | **`2.7 MB`** (`−93.9%`) | **`0` files, `0` bytes** | **`0 / 147`** |
| `dist-quest-test/` (`build:quest:test`) | `44 MB` | **`2.7 MB`** (`−93.9%`) | **`0` files, `0` bytes** | `147 / 147` present (expected) |
| Dev server (`smoke.mjs`) | — | — | **`0` music requests (`musicReqs=0`)** | — |

---

## 3. Exit Gate Results

*(Note: `42e8e19` changed only 1 flag in `scripts/quest/smoke.mjs` — `--disable-audio-output` for locked-screen headless macOS reliability — leaving `src/`, `vite.config.ts`, `tests/`, and all built bundles 100% byte-identical to `cde1531`.)*

| Gate | Command / Suite | Result |
| --- | --- | --- |
| TypeScript check | `npx tsc --noEmit` | **0 errors** (`cde1531`) |
| Unit & parity suite | `npx vitest run` | **165 / 165 files passed** (`4,784` passed, `1` skipped, `0` failed) |
| Web build | `npm run build` | **0 warnings** (`46 MB dist`) |
| Shipping Quest build | `npm run build:quest` | **0 warnings**, **`2.7 MB`**, `0` recordings, `0/147` test names |
| Test Quest build | `npm run build:quest:test` | **0 warnings**, **`2.7 MB`**, `0` recordings, `147/147` test names |
| Web parity × 3 | `node scripts/quest/webParity.mjs` | **3 / 3 consecutive passes** — `9/9`, `9/9`, `9/9` (`0` pixels differ) |
| Browser smoke (`--dist`) × 3 | `node scripts/quest/smoke.mjs --dist` | **3 / 3 consecutive passes** (`42e8e19`) — `41/41`, `41/41`, `41/41` |
| Browser smoke (`--dist-test`) × 3 | `node scripts/quest/smoke.mjs --dist-test` | **3 / 3 consecutive passes** (`cde1531`) — `427/427` (35m26s), `427/427` (37m15s), `427/427` (36m36s) |
| Browser smoke (dev) × 3 | `node scripts/quest/smoke.mjs` | **3 / 3 consecutive passes** (`42e8e19`) — `419/419`, `419/419`, `419/419` (1h53m combined with `--dist` ×3) |

---

## 4. Stereo Draw & Triangle Budget (All 7 Pinned Rows)

Hard ceiling: **≤ 120 stereo calls** and **≤ 250,000 stereo triangles** in every row; **0** post-prewarm shader links, first texture uploads, or new programs. Identical across all 6 full `--dist-test` and `dev` runs:

| Budget Row | Stereo Calls (≤ 120) | Stereo Tris (≤ 250k) | Per-Eye Calls | Per-Eye Tris | Mounds | Notes |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| `parked at spawn` | **102** | **170,746** | 51 | 85,373 | 256 | PASS |
| `driving at Full` | **104** | **171,382** | 52 | 85,691 | 256 | PASS |
| `a disclose with foam` | **110** | **178,818** | 55 | 89,409 | 256 | PASS |
| `facing the skyline` | **116** | **173,770** | 58 | 86,885 | 256 | PASS (`4` calls headroom) |
| `closest to the haze` | **104** | **164,434** | 52 | 82,217 | 205 | PASS |
| `dense route + seal` | **108** | **178,374** | 54 | 89,187 | 256 | `3×36` seal bursts, `6` glints, `4` gate stars, `9` bulbs, `15` crumbs, `6` kerb halos, `129` sparks, stars `+2` calls |
| `all columns visible` *(new)* | **98** | **163,702** | 49 | 81,851 | 221 | `4` District 2 cols, all seen both eyes, max `0.99°` (`≤ 1.0°`), eye cover `L 0.57% (1653 px) / R 0.57% (1653 px)`, cols `+2` calls |

- **Prewarm:** `48` programs after session prewarm → **`48`** after full tour; **`0/0/0`** links / first uploads / new programs across every tour step including G4 needle, columns, ring sectors, scrub flecks, and loaded tufts.

---

## 5. Feature Measurements vs. Thresholds

### G4.1 The Cab Has a Voice (`cabAudio.ts`, `aim.ts`, `SoundEngine.ts`)
- **Pre-entry & gesture unlock:** AudioContext `uninitialized` pre-entry (`tracks=0`, `musicReqs=0`, defaults `music=0.35`, `sfx=0.64`, `master=0.6`, unmuted); Enter VR synchronously unlocks to `running` and opens the live-run gate.
- **Hidden-document XR resilience & live-run gate:** Visible XR session stays `live=true, engineHidden=false, ctx=running` when `document.visibilityState === 'hidden'`. Blur closes the live-run gate (`live=false`, stops scrub immediately); returning resumes `live=true` with `0` queued cue replays (`dirty=0, clean=0`).
- **Scrub distinction & seal 1:1 cue:** Clean enamel pass triggers `clean=84–85, dirty=0`; dirty biofilm pass triggers `clean=72, dirty=14` (`newlyCleaned > 0` chime only). Real district seal fires `events=1` matched 1:1 by `audio.districtSealed=1` (`siteRestored=3`).
- **Head-relative germ approach pan:** Reads real `StereoPannerNode` signed value with cab fixed: head `yaw = 0` → **`+1.000`**; head rotated `180°` (`yaw = π`) → **`−1.000`** (retreat, stun, competing germs, global cooldown, and re-arm covered in `tests/questCabAudio.test.ts`).
- **Settings & VR mute:** Right-thumbstick click (and preview `N`) toggles mute (`false → true → false`) with 1.5 s dash confirmation (`"Sound muted"` / `"Sound on"`). Mute and slider levels (`22%` / `51%`) persist across reload under `mouthlife_quest_` while web `mouthlife.audioPrefs` stays intact.

### G4.2 The Brush Answers (`scrubFeel.ts`, `closeUp.ts`, `cabControls.ts`, `cabLamps.ts`)
- **3-group tuft plaque load & pinned roots:** Frozen-pose dirty-half swap confirms `root=0.000 px` shift in both eyes while loaded tips flex smoothly and swap cleanly (`sideA` loads `1.00, 0.33, 0.00`, tip shifts `L [58.5, 17.3, 0.0] px`, `R [59.1, 17.0, 0.0] px`; `sideB` loads `0.00, 0.67, 1.00`, `L [0.0, 36.0, 56.0] px`, `R [0.0, 35.5, 53.6] px`). Clean enamel (`load === 0`) produces exact `0.000 px` tip flex.
- **Scrub flecks & lever rattle:** Flecks stay `0` on clean enamel (and during clean release tail) and emit `10` over `2.23–2.27 s` (`4.41–4.48 / s`, strictly `≤ 6 / s`) directly into `EntityBatchRenderer`'s existing particle ring buffer (isolated from G3's `spawnBurst` mound/crumb counts).
- **5 synergy hood lights:** Read `session.scoring.getSynergyMultiplier()` directly inside `cab-lamp-lenses` / `cab-halos` (`0` extra draws, `HALO_DEG.syn = 0.30°` keeping all 12 cab halos `0.990% < 1.0%` at closest lean): `mount=0`, `brushOnly=0`, alternation reaches `5 (3.00×)` with `158 px` rendered change, decays cleanly to `0`.
- **Reduce Motion:** Tufts stay tint-only (`maxTipDisp = 0.000000`, tinted `#a6b590` vs `#f0fdfa`), lever stays motionless (`22.0000° → 22.0000°`), synergy count stays live (`5`).

### G4.3 A Goal You Can See + G2 Larger Goal Text (`colonySectors.ts`, `guide.ts`, `closeUp.ts`, `cabLamps.ts`, `panelModel.ts`, `DashPanel.ts`)
- **4-sector world-locked colony rings:** 4 Hz mount-cached sampler (`maxCells/tick = 2,080` worst city), solid on dirty quadrants vs. 16 crisp dashes on clean quadrants (`r0 = 0.97, 0.22, 0.00, 0.22`; `eastSum = 111,422` vs `westSum = 9,044`), survives instance compaction between ticks (`site_d0_2: 0.00, 0.22, 0.97, 0.22`).
- **Light columns:** Thin soft shafts (`≤ 0.99°`, `L/R 0.57%` eye cover, 1 instanced draw) over open colonies in the current district; restoring a colony removes its column immediately (`4 → 3`).
- **Binnacle goal needle:** Embedded in `cab-lamp-lenses` (`0` extra draws, lifted mint-white `#a7f3d0` at `liftY = 0.027`), tracks cab snap turns (`−90°`, `snapDelta = −1.57 rad`), ignores head yaw (`yawDelta = 0.0000`), falls back to cached dirty patches (`dirtKind = dirt`), and aims cleanly in `future_city` (`fcErr = 0.0°`).
- **Larger 68 px 2-line balanced goal text (Astra #2):** Toronto English goal grows from `16.5 mm` pinned baseline to **`23.4 mm` (`+42%`, gate `≥ +25%`)** at `68 px` (2 balanced lines with em-dash wrap preference); Toronto and Station Aurora `de` (`23.4 mm ≥ 14 mm`) and `ja` (`30.9 mm ≥ 18 mm`) fit unclipped at `68 px`.

---

## 6. Before/After Screenshots (`reports/quest-handoff/g4/` vs. `g4/before/`)

All 9 pairs captured on identical pinned poses (`ea5fbb0` vs. approved G4 head) and visually approved by Hydrogen:
- [g4-brush-left-dirty.png](g4/g4-brush-left-dirty.png) / [g4-brush-right-dirty.png](g4/g4-brush-right-dirty.png) (left vs. right tuft load flex & tint)
- [g4-synergy-empty.png](g4/g4-synergy-empty.png) / [g4-synergy-full.png](g4/g4-synergy-full.png) (5 hood synergy lights off vs. full gold)
- [g4-ring-one-dirty-side.png](g4/g4-ring-one-dirty-side.png) (solid dirty east sector vs. dashed clean west sector)
- [g4-columns-district.png](g4/g4-columns-district.png) (all 4 District 2 light columns in view)
- [g4-needle-before-snap.png](g4/g4-needle-before-snap.png) / [g4-needle-after-snap.png](g4/g4-needle-after-snap.png) (binnacle needle before & after 90° snap turn)
- [g4-no-art-city.png](g4/g4-no-art-city.png) (`future_city` needle, column, and 2-line 68 px goal text)

---

## 7. Deviations & Environment Notes

- **No functional deviations.** Two tiny non-blocking review observations were resolved or noted; the only post-review commit (`42e8e19`) adds `--disable-audio-output` to `scripts/quest/smoke.mjs` so headless Chromium WebAudio runs reliably when macOS CoreAudio sleeps/locks overnight.
- **Host macOS note for owner:** Homebrew updated `/opt/homebrew/opt/llhttp` from `9.4.4` to `9.5.0` while `/opt/homebrew/bin/node` still links `libllhttp.9.4.dylib`. QA ran cleanly without modifying host Homebrew via a scratch `node` wrapper setting `DYLD_FALLBACK_LIBRARY_PATH=/opt/homebrew/Cellar/llhttp/9.4.4/lib`; running `brew upgrade node` will relink Homebrew's `node` permanently.

---

## 8. Headset-Day Items Added (Q4)

Appended to [vr-r3/headset-day-list.md](vr-r3/headset-day-list.md):
- Confirm audio audibility, mix comfort (`master 0.6`, `music 0.35`, `sfx 0.64`), and clean resume after Quest system menu / headset-off without requiring a fresh user gesture.
- Confirm scrub swish vs. newly-cleaned plaque chime distinction feels natural on real play passes.
- Confirm head-relative germ approach stereo pan reverses cleanly when turning your head while the cab stays still.
- Confirm right-thumbstick click mute ergonomics and 1.5 s `"Sound muted"` / `"Sound on"` dash confirmation legibility.
- Confirm tuft flex/splay tint, scrub flecks, lever rattle, and 5 hood synergy lights read cleanly without visual clutter at 72 Hz.
- Confirm 4-sector solid/dashed colony rings over bright white enamel, thin district light columns, lifted mint-white binnacle goal needle, and 68 px 2-line goal text read effortlessly from the Quest 3/3S seat.
