# MouthLife Quest — Sprint Q3c Report ("Session life, speeds, tight spaces & per-city playability")

- **Branch / Worktree:** `quest` (`/private/tmp/mouthlife-quest`)
- **Commit range:** `852933c..ea5fbb0` (base `852933c` = accepted G3 head; `e8ed1f2..9ac9d81` = Q3c.1–Q3c.5 implementation; `2d0c248` & `e77f765` = Astra review fix rounds 1–2; `ea5fbb0` = SwiftShader frame-wait race hardening in `q3cRound`)
- **Independent Review:** **APPROVE** by Codex (`gpt-6.2-astra`) across `852933c..e77f765` (with `ea5fbb0` touching only the two `q3cRound` frame-wait polls in `scripts/quest/smoke.mjs`). Shared web code unchanged (`webParity` 7/7 ×3).

---

## 1. Commits (`852933c..ea5fbb0`)

- `e8ed1f2` — `Quest Q3c.1: session-exit pause state, absent-controller neutral gate, blurred dash pause, and reference-space recenter`
- `1529cd0` — `Quest Q3c.2: acid-clearing lateral floor >= 1.1x sweep threshold across all tiers, scales, and directions`
- `aad984e` — `Quest Q3c.3: tight-space geometry detector, separate fixed-step cap easing, and amber dash pip`
- `397dbc4` — `Quest Q3c.4: per-city timed mechanics, acid/wall sweeps, and Gentle completion check`
- `9ac9d81` — `Quest Q3c.5: browser smoke suite for session life, speeds, tight-space ease, and 7-halo lean trim`
- `2d0c248` — `Quest Q3c fix round 1: address all 7 Must-Fix, 3 Should-Fix, and Nit from Astra review`
- `e77f765` — `Quest Q3c fix round 2: defer input during pending reset calibration, frame-by-frame floor checks, and surviving diagnostic literal scan`
- `ea5fbb0` — `Quest Q3c QA: wait for >=6 rendered frames after blur and preview-exit timeouts in q3cRound`

---

## 2. Exit Gate Results (`ea5fbb0`)

| Gate | Command / Suite | Result |
| --- | --- | --- |
| TypeScript check | `npx tsc --noEmit` | **0 errors** |
| Unit & parity test suite | `npx vitest run` | **160 / 160 files passed** (`4,755` passed, `1` skipped, `0` failed) |
| Web build baseline | `npm run build` vs `vr-r3/web-dist-baseline.txt` | **63 / 63 files match** in name (apart from git-SHA-stamped `index-*.js`) |
| Shipping Quest build | `npm run build:quest` | **0 warnings**, `44M`, **0 / 130** literal `TEST_ONLY_NAMES` leaked in `dist-quest/` |
| Test Quest build | `npm run build:quest:test` | **0 warnings** |
| Browser smoke (`--dist-test`) × 3 | `node scripts/quest/smoke.mjs --dist-test` | **3 / 3 consecutive passes** — `400/400` (`2037 s`), `400/400` (`2038 s`), `400/400` (`2055 s`) |
| Browser smoke (dev) × 3 | `node scripts/quest/smoke.mjs` | **3 / 3 consecutive passes** — `393/393` (`2035 s`), `393/393` (`2039 s`), `393/393` (`2009 s`) |
| Browser smoke (`--dist`) × 3 | `node scripts/quest/smoke.mjs --dist` | **3 / 3 consecutive passes** — `40/40` (`43 s`), `40/40` (`44 s`), `40/40` (`43 s`) |
| Web parity × 3 | `node scripts/quest/webParity.mjs` | **3 / 3 consecutive passes** — `7/7` (`185 s`), `7/7` (`183 s`), `7/7` (`183 s`) |

---

## 3. Stereo Draw & Triangle Budget (G3 `852933c` → Q3c `ea5fbb0`)

Hard ceiling: **≤ 120 stereo calls** and **≤ 250,000 stereo triangles** in every row; **0** extra stereo calls from the tight-space amber dash pip (`jewel-cap` lives inside `CabLamps` merged emissive + halo instancing).

| Budget Row | G3 Calls | Q3c Calls | Δ Calls | G3 Tris | Q3c Tris | Δ Tris | Mounds | Status |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `parked at spawn` | 100 | **100** | 0 | 169,866 | **170,070** | +204 | 256 | PASS (≤120 / ≤250k) |
| `driving at Full` | 102 | **102** | 0 | 170,502 | **170,706** | +204 | 256 | PASS (≤120 / ≤250k) |
| `a disclose with foam` | 108 | **108** | 0 | 177,938 | **178,142** | +204 | 256 | PASS (≤120 / ≤250k) |
| `facing the skyline` | 114 | **114** | 0 | 172,890 | **173,094** | +204 | 256 | PASS (≤120 / ≤250k) |
| `closest to the haze` | 102 | **102** | 0 | 163,554 | **163,758** | +204 | 205 | PASS (≤120 / ≤250k) |
| `dense route + seal` | 108 | **108** | 0 | 177,506 | **177,710** | +204 | 256 | PASS (≤120 / ≤250k) |

---

## 4. Feature Verification Summary

- **Session life & pause gating (`sessionLife.ts`, `main.ts`):**
  - `visible-blurred` freezes simulation (`0` steps), displays `"Paused"` on dash, and eases stick/lever back to rest (`stickDeg=0.00`, `lever=0.000`).
  - `hidden` keeps `lifePaused=true, simPaused=true` (`0` steps).
  - Return to `visible` takes `0` steps on the first frame, holds `["move","snap","scrub","full"]` behind the neutral gate (`moved=0.000`), and restores full control cleanly after release (`moved=6.51`, `tier=full`, `dHead=0.52`).
  - Session exit parks a live mid-zip run while preview keeps rendering (`frames 23→29`, `simSec 1.083→1.083`); refused `requestSession` preserves the parked run; blurred re-entry defers calibration until visible (`minClearM=0.902 >= 0.80 m`), lands the zip at `(33.80, 10.50)` with `1` arrival; cycle-2 exit + re-entry finishes `mission:complete` once with identical reloaded Quest `localStorage` save delta (`ions=14, stamps=1, clears=1, w1Done=true, w2Open=true`).
  - Cab and table reference-space `reset` close `recenterFade` to `1` across a `260 ms` tracking gap without leaking stale pose input (`gapLatched=null`, `minClearM=1.000 >= 0.80 m`).
- **Speed tiers & tight-space cap (`speedTiers.ts`, `tightSpace.ts`, `cabLamps.ts`):**
  - Real-input drive speeds match Gentle (`3.50 u/s`), Cruise (`4.50 u/s`), and Full (`9.20 u/s`), with lateral acid-clearing sweep floor `>= 1.1×` across all tiers, scales, and directions.
  - Toronto north alley and Tokyo west crossing gap engage tight-space easing on approach, zip cleanly, and release past the `2 u` exit margin; walkable corridor fixture eases `9.20 → 4.50 → 9.20 u/s` (`1` enter / `1` exit transition).
  - Amber cap pip (`jewel-cap`) lights on screen (`diffMax=351`, `amberDelta=10`) with **0** extra stereo draw calls (`66 → 66`).

---

## 5. Deviations & QA Notes

- **QA smoke race fix (`ea5fbb0`):** On the first `dev-3` run under SwiftShader, `q3cRound` timed out after 500 ms with 5 rendered frames instead of 6 (`22→27` vs `> +5`) during blur and preview-exit checks; updated both waits to await `>= 6` rendered frames with a 3 s ceiling after the real-time dwell, yielding `3/3` clean passes across both `dev` and `dist-test`.
- No deviations from `vr-r3/q3c-brief.md` or Astra's review.

---

## 6. Headset-Day Items Added (Q4)

Appended to [vr-r3/headset-day-list.md](vr-r3/headset-day-list.md):
- Verify real Meta Quest system-button (`visible-blurred`), headset-off (`hidden`), and universal-menu recenter (`reset`) feel smooth and pause/resume cleanly at 72 Hz.
- Confirm Gentle (`3.5`), Cruise (`4.5`), Full (`9.2`), and tight-space Full→Cruise easing + amber hood pip readability feel comfortable in stereo.
