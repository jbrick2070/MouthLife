# MouthLife Quest — Sprint G3 Report ("Things in the street")

- **Branch / Worktree:** `quest` (`/private/tmp/mouthlife-quest`)
- **Commit range:** `6319cff..852933c` (base `6319cff` = accepted G2 head; `b1a8585` = G2 carry-over; `a96dc43..852933c` = G3 implementation, 5 Codex review fix rounds, and 2 far-field QA gate refinements)
- **Independent Review:** **APPROVE** by Codex (`gpt-6.2-astra`) across the complete diff `6319cff..852933c` — see [vr-r3/g3-review8-astra.md](vr-r3/g3-review8-astra.md) (superseding reviews 2–7 in the same folder). All 40 changed paths remain strictly inside the G3 allowlist (`src/quest/`, `scripts/quest/`, `tests/quest*.test.ts`).

---

## 1. Exit Gate Results (`852933c`)

| Gate | Command / Suite | Result |
| --- | --- | --- |
| TypeScript check | `npx tsc --noEmit` | **0 errors** |
| Unit & parity test suite | `npx vitest run` | **157 / 157 files passed** (`4,729` passed, `1` skipped, `0` failed) |
| Web build baseline | `npm run build` vs `vr-r3/web-dist-baseline.txt` | **63 / 63 files match** in name & bytes (apart from git-SHA-stamped `index-*.js`; confirmed byte-identical under matching SHA) |
| Shipping Quest build | `npm run build:quest` | **0 warnings**, `38` shipping files, **0 / 120** literal test-only names leaked in `dist-quest/` (`44M` total incl. shared music) |
| Test Quest build | `npm run build:quest:test` | **0 warnings**, all 120 test-only names & `future_city` present in `dist-quest-test/` |
| Browser smoke (`--dist-test`) × 3 | `node scripts/quest/smoke.mjs --dist-test` | **3 / 3 consecutive passes** — `378/378` (1926 s), `378/378` (1909 s), `378/378` (1858 s) |
| Browser smoke (dev) × 3 | `node scripts/quest/smoke.mjs` | **3 / 3 consecutive passes** — `372/372` (1842 s), `372/372` (1854 s), `372/372` (1823 s) |
| Browser smoke (`--dist`) × 3 | `node scripts/quest/smoke.mjs --dist` | **3 / 3 consecutive passes** — `39/39` (43 s), `39/39` (43 s), `39/39` (43 s) |
| Web parity × 3 | `node scripts/quest/webParity.mjs` | **3 / 3 consecutive passes** — `7/7` (185 s), `7/7` (185 s), `7/7` (183 s) |

---

## 2. Stereo Draw & Triangle Budget (G2 `6319cff` → G3 `852933c`)

Hard ceiling: **≤ 120 stereo calls** and **≤ 250,000 stereo triangles** in every row; **0** post-prewarm shader links or texture uploads.

| Budget Row | G2 Calls | G3 Calls | Δ Calls | G2 Tris | G3 Tris | Δ Tris | Mounds | Status |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `parked at spawn` | 88 | **100** | +12 | 139,842 | **169,866** | +30,024 | 256 | PASS (≤120 / ≤250k) |
| `driving at Full` | 90 | **102** | +12 | 139,846 | **170,502** | +30,656 | 256 | PASS (≤120 / ≤250k) |
| `a disclose with foam` | 96 | **108** | +12 | 147,282 | **177,938** | +30,656 | 256 | PASS (≤120 / ≤250k) |
| `facing the skyline` | 102 | **114** | +12 | 147,522 | **172,890** | +25,368 | 256 | PASS (≤120 / ≤250k) |
| `closest to the haze` | 94 | **102** | +8 | 141,186 | **163,554** | +22,368 | 205 | PASS (≤120 / ≤250k) |
| `dense route + seal` *(new)* | — | **108** | — | — | **177,506** | — | 256 | PASS (≤120 / ≤250k) |

- **Programs:** `42` (G2) → **`47`** (G3), with **0** new program links or texture uploads after prewarm across the full VR tour (including sealing, crumb/mound pops, motes, and bubbles).
- **`dense route + seal` verified activity:** `3×36` real seal bursts, `6` glints, `4` gate stars, `9` lit bulbs, `15` crumbs, `6` kerb halos, `126` live sparks, shared five-point stars submitted in **2 stereo calls** (1 per eye).

---

## 3. Compact Asset Ledger (`src/quest/assets/props/*.mlp`)

All 10 compact `.mlp` meshes (`728,378 B` total, provenance documented in `src/quest/assets/props/LICENSES.md`) stay ≤ 5,000 triangles each on a single material and share the toy-ceramic matcap shader:

| Asset | Bytes | Vertices | Triangles | Role |
| --- | ---: | ---: | ---: | --- |
| `accra_canoe.mlp` | 72,648 | 3,550 | 5,000 | Accra (`world_4`) landmark, 27.9° to route |
| `aurora_satellite.mlp` | 111,540 | 6,792 | 4,998 | Station Aurora (`world_5`) hovering landmark |
| `district_gate.mlp` | 39,542 | 2,353 | 1,484 | District crossing gates (1.6× scale, 1.248 m clearance) |
| `kerb_lamp.mlp` | 9,456 | 626 | 316 | Static kerb lamp bodies (24 m range-filtered) |
| `kerb_lamp_bulb.mlp` | 1,464 | 79 | 78 | Instanced lamp bulbs (dim → warm gold on district seal) |
| `neworleans_riverboat.mlp` | 176,172 | 12,187 | 4,980 | New Orleans (`world_2`) landmark |
| `sugar_cubes.mlp` | 11,592 | 814 | 296 | Dirty-cell sugar cube crumbs |
| `tokyo_vending.mlp` | 183,492 | 12,795 | 4,984 | Tokyo (`world_3`) landmark |
| `toronto_watertower.mlp` | 116,952 | 7,246 | 4,992 | Toronto (`world_1`) landmark |
| `wrapped_sweet.mlp` | 5,520 | 308 | 296 | Dirty-cell wrapped sweet crumbs |
| **Total (10 files)** | **728,378** | **46,750** | **27,424** | — |

---

## 4. Feature Verification Summary (Measurements vs. Thresholds)

### G3.1 Street Light Pool & Quieter Dense Plaque (`streetShader.ts`, `mounds.ts`)
- **Twin-lobe headlamp pool (C vs B, wiped):** lobe at 4.5 m lifts **`1.093×`** (gate `≥ 1.08×`); off-axis sides at 2.6 m stay **`1.000× / 1.000×`** (gate `≤ 1.03×`).
- **Cooler off-pool ambient & old boom suppression (B vs A):** side ratio **`0.951`** (`0.84–0.96`), boom footprint `0.915`, blue/red ratio `1.191 → 1.287`, `104,169 px` shifted below horizon.
- **90° snap follow (fixed boom):** cab-heading lobe lifts **`1.106×`** (`≥ 1.08×`), old boom heading stays **`1.000×`**.
- **No 12 m dark-moat rebound:** lateral −2.2 m ratios at 4 / 13 / 20 m — wiped `0.928 / 0.935 / 0.943`, dirty `0.895 / 0.900 / 0.895` (rise `≤ 0.015`, gate `≤ 0.02`).
- **Quieter dense plaque (3 / 4.5 / 8 / 11.5 m):** Toronto `13.3% / 13.5% / 7.0% / 0.0%`, Aurora `12.8% / 7.6% / 6.1% / 0.0%`; wiped enamel control diff **`0`**.
- **Colony rim contrast lift:** Toronto ring `52.9 → 54.1` (`80 px`); Aurora ring `111.3 → 113.6` (`114 px`).
- **Far-mound height sink (removing screen-door `discard`):** ordinary edge `12.0 m` (`253/256` mounds) checker energy `57.3 → 4.5` (**92% off**); cap-limited edge `9.9 m` (`256/256` mounds) `94.6 → 14.3` (**85% off**; gate `> 80%`).
- **Far-field street preservation (`14 m+`):** exact `1×1` centre diff **`0`** over all `22` far spots; full `5×5` box diff **`0`** over all `21` crest-clear far spots (`>= 0.45°` above `< 12.5 m` foreground hills); `64/64` near spots (`2–5 m`) changed.
- **Detail-off & table controls:** max channel-sum diff **`0`** (`motes shown false; props shown false`).

### G3.2 Street Props, Gates, Landmarks & Crumbs (`propPlacement.ts`, `propRoutes.ts`, `streetProps.ts`)
- **Toronto kit & 24 m range filter:** `15` static objects (`12` lamps, `2` gates, `toronto_watertower` = `7,740` batch tris), `16` crumbs of `22`, `33` contact shadows; omitting `lamp-7` drops batch by exactly its `316` tris (`7,740 → 7,424 → 7,740`); far lamps `> 24 m` excluded; `20,162 px` changed on parked Toronto with **`0 px`** in the bristles box.
- **District gate placement across all cities:** exact `0.00 m` on driven borders (`world_1`, `world_3`, `world_4`, `world_5`, `future_city`); walled Floss-zip crossings (`world_2`) placed strictly inside the entered district just past the alley exit (`3.904 m` and `4.580 m`, `<= 5.0 m`).
- **Landmarks in both eyes (≥ 800 px gate):**
  - `world_1` (`toronto_watertower`): L `14,316 px`, R `14,325 px`
  - `world_2` (`neworleans_riverboat`): L `7,038 px`, R `7,066 px`
  - `world_3` (`tokyo_vending`): L `12,270 px`, R `12,241 px`
  - `world_4` (`accra_canoe`, angled `27.9°` to route): L `16,145 px`, R `14,774 px`
  - `world_5` (`aurora_satellite`, hovering): L `7,076 px`, R `7,049 px`
- **No-art city (`future_city`):** `16` pylons (gold `1,444 px`, finial star `77 px`, upper band `2,595 px`), no landmark.
- **Contact shadows:** darken `100%` of ring pixels at seat height (`14/14`) and `91%` raised (`21/23`, gate `≥ 80%`).
- **Crumb size & scrubbing:** crumbs at 6 m stand `34 px` tall (`≥ 14 px`); scrubbing `crumb-6` emits 1 sugar-gold burst (`0xffeb38`, 7 sparks), 4 camera-facing five-point star glints (`5 tips`, aspect `1.06`, `431 px` at `+0.1 s`, gone at `+0.6 s`), and removes the crumb; overlapping crumb+mound cell (Tokyo `8658`) emits **1** burst, **4** crumb glints, **0** duplicate mound glints, and **4** bubbles; leaving range or changing cities pops nothing (`25 → 25`).

### G3.3 Ambient Motes & Bubbles (`ambientMotes.ts`)
- **Stereo ambient motes:** `188 / 220` live; L `46/51 px` (`97 px` moving, widest `4 px`), R `44/51 px` (`95 px` moving, widest `4 px`; gate `40–600 px`, `≥ 30` moving, `≤ 7 px`).
- **Fresh-clean bubbles:** `4` bubbles visible at `+0.35 s` (`16` unique px with bubble-only toggle while `188` ambient motes remain visible), `192 / 220` combined points.

### G3.4 Seal Payoffs & Reduce Motion (`streetProps.ts`, `QuestStage.ts`)
- **Lamp bulbs & kerb halos:** sealing district 2 lights all 3 visible district-2 bulbs (`Δ397` each) while district-1 bulb stays unchanged (`Δ0`); `6` kerb halos live in the existing cab halo batch (`0` extra draws; `lamp-1` `78 px`, `lamp-2` `26 px`).
- **Gate five-point keystone star:** appears only on sealed gate from both sides (`rear: 5 tips, aspect 1.24, 245 px`; `front: 5 tips, aspect 1.13, 269 px`).
- **Lamp-to-lamp glints:** distinct visible glints travel `lamp-1 (30 px) → lamp-2 (44 px) → lamp-3 (116 px)` at `0.1 / 0.25 / 0.4 s`.
- **Non-crumb mound pop:** 1 burst + `3/4` distinct visible mint five-point glints (`Δ576 / Δ605 / Δ512`, `rgb(209,255,254)`), gone at `+0.6 s`.
- **Reduce Motion (on entry & toggled mid-seal):**
  - Entered under RM: bulbs lit immediately, gate star shown (`262 px`), `0` glints, `0` motes, `102` calls, `0 px` diff between `0.1 s` and `0.8 s`.
  - Enabled live mid-seal: before toggle `2` glints & `39` sparks travelling `1.535 m`; across live `frameDt > 0` RM toggle (`fired=true`, `3` live XR frames), all `39` matched sparks travel **`0.0000 m`** (`30,239` rendered spark px), `0` glints, `0` motes, `0 px` diff from `0.40 s` to `0.90 s`.

---

## 5. Accepted Art Decisions & Deviations

Approved by Astra during G3 review:
1. **Lens-to-pool cone quads cut:** twin headlight illumination lives cleanly in the street shader (`uCabRight` / `uCabForward` twin lobes) without floating translucent cone geometry in front of the glass.
2. **Shared five-point star blending:** unified star batch uses `NormalBlending` + vertex `vAlpha` fade (clean silhouette contrast over both bright yellow plaque and dark sky; 2 stereo calls total for gate stars, finial star, and glints).
3. **Gate scale & depth cue:** `PROP_SCALE.gate = 1.6` (giving `1.248 m` pillar clearance so gates frame the street without clipping HYDRA-1) and `COCKPIT_DEPTH_CUE_START_M = 25 m` (keeping mid-field props and landmarks crisp).
4. **Table-after-Y capture delta:** `g3/g3-table-after-y.png` vs `g3/before/g3-table-after-y.png` differs by **`3 of 576,000 pixels` (max channel delta `8`)** on HYDRA-1's spinning ring rather than `0 px`; all G3 street props, motes, light pool, and quieter plaque remain 100% off at the table (`max change 0` in the table-control smoke gate).

---

## 6. Seat Capture Review (`reports/quest-handoff/g3/` vs `g3/before/`)

All 14 before/after pairs were recaptured on the approved head (including Accra's updated `27.9°` canoe pose) and visually inspected:
- `g3-headlamp-pool.png`: twin warm pool pools clearly ahead of the nose on cooler ambient street without hiding the bristles or reticle halo.
- `g3-kerb-lamps-unsealed.png` / `g3-kerb-lamps-sealing.png` / `g3-gate-sealed.png`: kerb lamps ground cleanly on contact shadows, bulbs warm to gold with subtle halos on seal, and the double-sided five-point star sits clearly in the gate keystone.
- `g3-crumbs.png` / `g3-crumb-pop.png`: sugar cubes and wrapped sweets read cleanly on dirty enamel and pop into crisp five-point stars on scrub.
- `g3-landmark-world_1.png` .. `g3-landmark-world_5.png`: all five city landmarks (`toronto_watertower`, `neworleans_riverboat`, `tokyo_vending`, `accra_canoe` at 27.9°, hovering `aurora_satellite`) frame cleanly from their driving routes with zero route collision.
- `g3-motes.png`: soft sunlit specks float clear of the bristles without visual clutter.
- `g3-no-art-ring.png`: 16 pylons and the north gold finial star give clear directional orientation in `future_city`.
- `g3-table-after-y.png`: clean table parity (props, motes, and cab street lighting fully absent).

---

## 7. Headset-Day Items Added (Q4)

Appended to [vr-r3/headset-day-list.md](vr-r3/headset-day-list.md):
- Verify twin-lobe headlamp pool brightness and cooler off-pool contrast on the Quest 3S LCD/lenses across dark (Tokyo/Aurora) and bright (Toronto/Accra) palettes.
- Confirm `1.6×` district gate archway clearance and perceived street-level scale when driving through at Cruise and Full.
- Confirm crumb/mound star glint brightness, rising bubble legibility, and ambient mote comfort in stereo at 72 Hz.
- Check perceived scale and placement of all five hero landmarks from the driving seat (especially Accra's `27.9°` canoe and Aurora's hovering satellite).
