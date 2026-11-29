# agy's review of 29 November 2026, checked against the code

`agy-review-2026-11-29.md` (Antigravity, read-only) lists 22 bugs and 10 optimizations, each marked
"high confidence". Four reviewers then checked every claim against the code, one area each (Apple
render and audio, the Apple app and watch, web and Android, shared saves and game logic).

**Result:** of 73 separate bug claims, 23 are real as written, 26 are real but overstated, 18 are
not bugs, 5 were already known (parked in `docs/unfinished-fixes/`), and 1 is a design question.
None of the four "crash or data loss" crash claims (BUG-01 to BUG-04) holds up: no value or thread
path in the code can reach the crash it describes.

## Fix first

| # | What happens | Who notices | Where | Size |
|---|---|---|---|---|
| 1 | **On the Mac, clicks land upside down:** a click above HYDRA-1 steers it down, and right-click floss and tooth taps are mirrored top to bottom (BUG-07). SceneKit on macOS counts from the bottom-left, and the view flips the point before `hitTest`/`unprojectPoint`. A SceneKit script on this Mac confirmed it. | Every Mac player, every click. Mac build 6 has it. | `MouthLife3DViewport.swift` (mouse handlers) → `MouthLifeSceneController.swift` hitTest/unproject | S |
| 2 | **Idle ions lost:** a brush or a city clear in an app that was resumed, not restarted, sets the companion's clock to now without counting the time since the last check, dropping up to 72 earned ions (BUG-14a; worse than the review said). | Anyone who brushes twice a day without closing the app | `CompanionArchSim.ts`/`.swift` `restoreFullSmoothBask`, `applyMiniPolish`; pass the time at `AppCoordinator.swift:868` | S–M, both twins |
| 3 | **The ~150 ms pause at the start of every finale** (already noted in the sprint plan): the show's clock starts before the 3D view exists, and `SCNView.prepare` is given only the stardust, not the scene (BUG-19). | Every finale | `CityFinaleView.swift` (start the clock on the first rendered frame, with a timeout); `CityFinaleScene.swift` (prepare the whole scene; build all five reliefs up front, off the main thread) | M |
| 4 | **Finale clock runs while the app is hidden:** on web/Android an app switch or call mid-finale ends the show at once or puts the ending song out of step; on iPhone, coming back doesn't re-sync the song; a hidden Mac app keeps playing music (BUG-10). | Anyone who switches away during a finale | `CityFinaleOverlay.ts` (pause its clock while hidden); `NativeSoundEngine` resync on foreground; macOS `.background` | S |
| 5 | **Translations:** the tooth chart shows "3 Wurzels", "3本の根s", "3 raízs" and so on in 6 languages; choosing String Floss still shows Floss Pick instructions in all 7 non-English languages; tooth names stay English in the chart and its VoiceOver label (BUG-17). | Everyone not playing in English | `DentalChartSheet.swift:205` + catalogs; `BrushCoachSystem.swift` and `brushCoach.ts`; `DentalChart.swift` names | S / M / M |
| 6 | **Apple Health:** watch brushes are saved at the time the whole ritual ended, 2 to 12 minutes after the brushing actually happened (BUG-03b). | Anyone reading Health times | `WatchRitual` records when brushing ended; `WatchBrushRecord` carries it (optional key) | M |
| 7 | **Web and Android, already-parked fixes still open:** Erase Save needs the grown-up question and must clear the old save copies and settings (BUG-05); after an update, an installed web copy can open blank offline (BUG-06); city names and joined-up text stay English (BUG-17 web). | Web and Android players | the three patches in `docs/unfinished-fixes/` | M each |
| 8 | **Web and Android smart-aim floss ignores biofilm bridges**, which the Apple app aims at (BUG-13). | Touch players near a bridge | `WorldSession.ts` `findSmartFlossDirection`, copy the Swift loop + a twin test | S |

## Small fixes (each S unless marked)

- The score screen's Home button uses the glass pill instead of `MLHomeButtonStyle` (AGENTS.md rule 6) (BUG-22).
- Reduce Motion: the Apple app still plays the 1.3 s district-seal sweep (pass age 99, as the web does); web bursts and shatter shards ignore it; the 2D finale fallback's meteors ignore it (BUG-18).
- Erase Save leaves the TestFlight diary behind after a move to the App Store build (BUG-21); the web's in-app privacy notice says "in Settings" where it should say Sync.
- Watch: the phone's voice-coach switch isn't sent to the watch; resuming a Start card that expired while open drops the phone's reward message; "Done" can be cut off on slow Bluetooth (BUG-17e, 16b, 16c).
- The Today widget shows a past "next" time when the morning reminder is set before 5:00 (BUG-22).
- Web/Android finale: call `forceContextLoss()` before `dispose()`; the reload button lacks `.btn`; the finale ignores the quality tier and draws up to about 4.9× the pixels on low-tier devices (BUG-08, OPT-08).
- Per-frame waste: the Apple render thread builds a new seal-age array and NSValue every frame once a zone is sealed (clamp at 2.0, use SIMD4); Android sends the native Back setting about 10 times a second with no memo; the hidden pause summary is rewritten 10 times a second (BUG-20).
- Saves: treat timestamps from a clock that was set ahead keep blocking the treat bonus until the clock passes them (both twins); the TS save counters aren't capped at 1,000,000,000 like Swift's; TS `migrateSave` lacks the upgrade slot check (BUG-14c, 15a, 15b).
- Android: the backup file picker can grey out `.mouthlife.json` (drop or widen `accept`), and the text there offers a download Android hides; no audio focus (M); a one-line pause on `onPause` (BUG-11, 12).
- Smaller hardening: the sound engine's theme and chord copies under a lock and its config-change handler on the main thread (at worst one off-key note today); a "snap camera" flag instead of `setMode` touching the camera from the main thread (at worst a one-frame glide); the parent gate at the largest text sizes (scroll view); the overview panel on iPad and Duo during a Start card; gate `window.__MOUTHLIFE_DEBUG__` on test builds (BUG-01, 02, 18c, 22, 21).

## Not bugs (no action)

BUG-01's crash (every array is also held by a static), BUG-02's crash, BUG-03's Health crash
(`brushedSec` is always finite and at most 120 s), all of BUG-04 (the simulation always steps a fixed
1/60 s), BUG-09 (wrist down is `.inactive`, not `.background`, as the watch log shows), the finale
player and interruptions (BUG-10b), Android's TTS race (BUG-11b), Back while zoomed or on Start cards
(BUG-12c/d, deliberate), Swift `reconcileExternalStorageEvent` (never runs), the Skip-mid-floss date
and `brushAfterHealthAnswer` (BUG-16), the motion sensor while paused (BUG-20c), the Pulp Rescue
double save (BUG-14d).

## Optimizations

- **Worth doing:** re-encode the 16 songs (79.45 MB, background loops at 248–291 kbps) at 128 kbps:
  about 40 MB smaller on Android (48% of the bundle) and on iPhone. Needs the owner's listening check
  and a check of loop seams and finale cue sync. Also: the finale's quality tier on web (above); R8
  shrinking on Android (about 1.5–2 MB, low risk; switch to `proguard-android-optimize.txt` with it);
  `hasActiveDeviation` in the TS chemistry twin.
- **Skip or later:** pre-baked song envelopes (clashes with "the Music folder holds only audio"; a
  cache in Caches would do), pre-warming the finale at 92% (the useful half is fix 3), the small
  per-step allocations, merging skyline draws (about 30 draws a frame, unmeasured), freeing buffers
  during a finale.

## Questions for the owner

1. The 600-ion bicarb upgrade only moves the rinse's pH target from 7.05 to 7.2, which players can't
   feel; on Apple devices it changes nothing visible at all. Should it buy something noticeable?
2. Re-encode the songs at 128 kbps to save about 40 MB?
3. Finale on return from the background: pause the show (it resumes where it was) or re-sync the
   song to the clock (the show skips ahead)?

## Housekeeping

`docs/unfinished-fixes/native-stage-lock-play-again.patch` is already in `master` (commit ff5c540
holds `stageLock` for the whole of `mountStage`); the patch file can be deleted.
