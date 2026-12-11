# MouthLife on Wear OS: coding plan (2026-12-04)

Scope for a Wear OS (Android watch) companion to the Android phone app, per the owner's order of
4 December: after the controls release, before Windows. No product code exists yet; this is the
plan to be reviewed before any is written. Read `AGENTS.md` (invariants 1, 4 and 8),
`docs/android-plan.md` and `docs/watch-face-plan.md` first. This plan replaces
`docs/android-plan.md` §5 item 3 ("Wear OS: not planned").

The audience is everyone who brushes: all ages. Nothing here is worded or designed for one age group.

## 1. Goals and non-goals

**Goals: the Apple Watch brush-along, on Wear OS.**

- The same ritual as `WatchRitual`: brush 2:00 in four quarters (three surfaces each), floss 0:45,
  rinse (when the phone has it on) for the phone's rinse length. Floss and rinse each wait on a
  Start card (Start / Skip); a card left up 10 minutes finishes the brush with what was done,
  dated when the last stage ended.
- The same controls, as `WatchController` and `WatchControlsFace` have them: Start; Pause/Resume;
  "⋯" with Floss while brushing, Done ("Next") and Skip in floss and rinse, and End, each needing a
  second tap; a confirmed End before 20 s of brushing drops the brush; a confirmed early Floss
  starts floss at once at any time; Done earns the stage's bonus and Skip does not. Resume from a
  checkpoint within 30 minutes of an interruption.
- The mouth is drawn as in a mirror (AGENTS invariant 2: screen-left is the wearer's left).
- Done screen with the reward the phone paid (`+N F⁻`, star for a stamp, check when nothing more
  could be earned), or a status line until the phone answers.
- Wrist taps for every cue, the one-word voice ("Brush", "Two"–"Four", "Floss", "Rinse", "Done";
  honours the phone's voice-coach switch), and the three stage songs.
- The coach's ten languages (`CoachLanguage`: en, es, fr, ja, zh, zh-Hant, zh-HK, ko, pt, de; the
  owner's "7 locales" were the seven translations beside English before Traditional Chinese came
  in two kinds: zh-Hant as written in Taiwan, and zh-HK, written Traditional on screen with
  spoken-Cantonese wording for voice cues, which reads zh-Hant's word wherever it has none of its
  own). The language is the one chosen on the phone, which may differ from the watch's own locale.
- Rewards paid once on the phone, by session id, with the Apple side's semantics (§3.4).
- Owner feedback from the Apple Watch test on 4 December, applied to **both** watches (§2).

**Non-goals for the first release.**

- No game, Home, widgets or reminders on the watch. A "Brush" Tile and a complication that open Ready are in scope (owner, 2026-12-04; slice W4b).
- No Health Connect write (Q3): Health Connect has no toothbrushing record type to twin
  HealthKit's, and the Android phone app writes none today.
- No reward arithmetic on the watch, and no Kotlin port of the save: the phone's TypeScript stays
  the only place a brush is paid.
- No iPhone pairing, no cross-platform watch (an Apple Watch never talks to an Android phone).
- No change to `ML2:` Sync Codes or to the Apple Watch wire format.

## 2. Owner feedback for both watches

Found on the wrist on 4 December; fixed on the Apple Watch first (slice A0), and built that way
from the start on Wear OS.

1. **A stage title must not look like a button.** `StageCard` (`WatchFaces.swift`) draws the stage
   picture and word inside a filled, outlined rounded rectangle, the same shape as a button, and the
   floss one was taken for one. A title becomes the picture and the word alone: no fill, no outline.
   Only things that can be tapped (`BigButton`: Start, Skip, OK) keep a pill.
2. **The Done screen wastes its space** (`WatchDoneFace`): the smile is `w * 0.5` wide, the status
   line ("Sending to iPhone") is `w * 0.07` and hard to read, the reward is `w * 0.09`. Redesign to
   fill the display, top to bottom:
   - the smile, about 70% of the width (at least 1.4× today's);
   - "Done!" / "Good try!";
   - the reward as the largest text after the smile: `+N F⁻` at about `w * 0.18`, the star beside it;
   - one status line at `w * 0.10` or more, with room for two lines: "Sending to iPhone" → "Sent"
     (new word, ten languages) once the answer is in; "Saved on watch" while the phone cannot be
     reached or its app is not known to be there. On Wear OS: "Sending to phone" / "Sent".
   - "Spit out" stays after a rinse; OK stays a full-width button at the bottom.
   - If the pieces do not fit the smallest screen at the largest text size, the face scrolls with
     OK last, rather than shrinking the status line again.
   Acceptance: the existing render harness (`MouthLifeWatchUITests/WatchFaceRenderTests.swift`,
   40, 41 and 49 mm) gains the Done states (reward, star, check, each status line) at the largest
   text size in English and German; the captures are looked at, because the harness's width
   assertion cannot see clipped text; then the owner's wrist. Same layout rules in Compose.
   On a round Wear OS screen (W3c) the first, unscrolled screen shows whole pieces only, each
   inside the glass where it sits: the smile may shrink to 50% of the width to keep the title and
   the reward clear of the curve or to make room for a status line (then the reward's number
   shrinks to its 0.8 floor, and below it, never under §7's 0.6, only where it would otherwise
   lose its "F⁻"), and a status line or OK that would be cut starts below the first screen
   instead (the controls likewise). Ready's install line stays clear of Start on every screen:
   the smile, then the icons, step aside for it. `FaceSafeAreaTest` checks every line's ink, and
   that no text loses words. Sizes given in dp are drawn at exactly that size at every font scale
   (W3d: through the density's non-linear font scaling), and in zh, zh-Hant and zh-HK a line
   breaks between words, never inside one.

## 3. Architecture

### 3.1 Companion, not standalone

The watch runs the whole ritual with the phone out of reach and keeps finished brushes until they
are delivered, exactly as the Apple Watch does. A reward needs the phone, so the app declares
`com.google.android.wearable.standalone = false`. That flag states the dependency; it does not
stop someone installing the watch app first. So the watch tells three cases apart: a reachable
phone node advertising the `mouthlife_phone` capability (normal); a reachable phone without it
(Ready shows "Install MouthLife on your phone", or an older phone build); and no reachable phone
or cause unknown ("Saved on watch", nothing else).

### 3.2 The watch app

- **Kotlin + Jetpack Compose for Wear OS** (Material 3 for Wear), one activity, no WebView, no
  network. New Gradle module `android/wear`.
- **Three layers, mirroring the Swift split:**
  - `ritual/`: pure Kotlin, no Android imports: `WatchRitual`, `WatchCue`, `WatchBrushRecord`,
    `WatchBrushAck`, `WatchPhoneSettings`, the brush phase (quadrant, surface, countdown) and the
    copy. A line-for-line twin of `WatchRitual.swift` / `BrushPhaseState`.
  - `session/`: pure Kotlin too: the part of `WatchController.swift` that decides things, as a
    reducer over (state, event, clock): second-tap arming and its timeout, End-drops-under-20 s,
    early Floss, checkpoint and the 30-minute resume window (resumed paused, at the time it was
    saved), a stale Start card finishing on load, the outbox (newest 50, at most 30 days old, no
    duplicates by session id). Being pure, it replays the same fixtures as the ritual (§3.5).
  - `runtime/` and `ui/`: Android only: the clock, files, haptics, voice, music, Data Layer, and the
    Compose faces (Ready, Active, Start card, Controls, Done), each a function of
    `(session state, frame time)` like `WatchFaceState`, so they render in tests without a device.
- **Clock:** `SystemClock.elapsedRealtime()` (monotonic, counts sleep) feeds `advance(by:)`; the
  wall clock is used only where Swift uses `Date` (Start-card expiry, `completedAt`). A late tick
  plays at most one cue, the newest, and never replays missed ones.
- **Wrist-down running is decided in W0, against stated criteria** (it is the main unknown).
  - An **Ongoing Activity** is posted for the length of the ritual in either design: Wear OS
    quality guideline WO-V4 asks for one for a long-running user operation, and it is the way
    back to the face.
  - `FLAG_KEEP_SCREEN_ON` is a window flag: it keeps the face interactive while the activity is in
    front, and guarantees nothing once the system leaves the activity. Ambient callbacks come
    about once a minute. So W0 measures two candidates on the chosen target SDK, on the oldest
    supported Wear generation image and a current one: (a) activity in front with the flag;
    (b) a foreground service holding the clock, haptics and audio, with the activity as its view.
    (b) needs a foreground-service type and its Play declaration; W0 names the type and checks it
    is one this app may truthfully declare before the design is accepted.
  - **Acceptance for the chosen design**, with sound off and the wrist down, through a palm-cover,
    a notification and a return to the face: every quadrant, stage-end and Start-card cue felt
    within one second of its time; the stage-end time recorded is the true one; floss and rinse
    never start by themselves; no burst of missed cues on return; a ritual the system killed comes
    back as Resume. Emulator results are provisional; the physical wrist check (W7) stays open
    until measured.
  - **Decided in W0b (2026-12-05, emulators, §16): design (b)**, as a short foreground service
    (`foregroundServiceType="shortService"`, `BrushRunService`): no type permission and no Play
    foreground-service declaration; about 3 minutes allowed on Android 14 and later, and the runtime
    holds it for one running stage at a time (2:00 at most), with its own 170 s guard on every
    version. A partial wake lock is held with it. (a) was rejected: on Wear OS 3 a palm-cover stops
    the activity and pauses the brush, and on every version leaving the app pauses it. The service's
    notification is the Ongoing Activity's; on Wear OS 4 and later it shows only with
    `POST_NOTIFICATIONS`, and without it the system sends the brushing face to the back after a
    minute dimmed, so the app asks for it once, at the first Start (the brush starts either way).
    The taps are media vibrations (`VibrationAttributes.USAGE_MEDIA`), not unmarked ones the system
    files as touch feedback. Permissions added: `FOREGROUND_SERVICE`, `WAKE_LOCK` (normal) and
    `POST_NOTIFICATIONS` (the only runtime one).
  - Apple's dimmed face steps once a second (AGENTS invariant 8). If Wear OS can only show a still
    picture of the current stage in ambient, with the haptics carrying the timing, that is a
    product difference the owner accepts or not before W3 (Q8); each drawn frame still shows its
    own moment, computed from the frame's time, never from stale state.
- **Haptics:** `Vibrator` / `VibrationEffect` with a fixed table from `WatchCue` (twin of
  `WatchController.play`): distinct patterns for stage start, await-start, surface/countdown click,
  quadrant, floss halfway, done, pause. `VIBRATE` permission only.
- **Voice:** Android `TextToSpeech` on the watch, using only an installed, offline voice for the
  phone's coach language (the phone plugin's rule, `MouthLifePlugin` local-voice filter); with
  none, silence, never a download and never an error. **Music:** the three watch cuts
  (`native-apple/MouthLifeWatch/Music/watch_*.m4a`, 2.8 MB, mono, cut per stage), ducked under
  the voice, following the ritual clock; copied into the module by a script with a checksum test.
  `docs/music/README.md` ("Bundled Audio Rights") records them as the owner's own, all rights
  reserved, under a commercial-use plan, the watch cuts included.
- **Storage on the watch:** one small file each for the checkpoint, the outbox and the last result
  shown (JSON, written to a temporary file, synced, then renamed; one writer thread).
  `allowBackup="false"` and the phone's cloud-backup and device-transfer exclusions
  (`data_extraction_rules.xml`) are carried over.
- **Versions:** `minSdk 30` (Wear OS 3: Pixel Watch 1 and Galaxy Watch4 onward), `compileSdk 36`.
  `targetSdk` is chosen in W0, before the wrist-down measurement because it changes ambient and
  foreground-service behaviour: Play's published minimum for a new Wear OS submission was API 35
  at this plan's date (reviewer's reading; re-check on the day, as `docs/android-plan.md` §2 says
  of its own rules).

### 3.3 Transport: the Wearable Data Layer

Both apps must have the **same applicationId and the same signing certificate**, or Play services
will not route between them (this drives §4 and §5).

| Need | Apple today | Wear OS | Why |
| --- | --- | --- | --- |
| Finished brush, watch → phone | `transferUserInfo` (queued) | `DataClient` item `/mouthlife/brush/<sessionId>`, urgent | Kept and synchronised across disconnects and restarts; `MessageClient` is dropped when the peer is unreachable. |
| Answer, phone → watch | `transferUserInfo` | `DataClient` item `/mouthlife/ack/<sessionId>` | Same. |
| Settings, phone → watch | `updateApplicationContext` (latest wins) | `DataClient` item `/mouthlife/settings` with `rev` | One item, latest wins; `WatchPhoneSettings.nextRevision` rule unchanged. |
| "Is the phone app there?" | `isCompanionAppInstalled` | `CapabilityClient` (`mouthlife_phone`) | §3.1. |

`MessageClient` is used for nothing that must arrive. `ChannelClient` is not used (no streams or
files).

**Wire contract** (the Swift dictionaries, unchanged): `kind`, `v`, `id`, `brushed`, `floss`,
`rinse`, `rinseOffered`, `at`, `brushAt`; `ions`, `stamp`, `full`; `rinse`, `rinseSec`, `rev`,
`lang`, `voice`. Times are **epoch seconds as doubles** on the wire; TypeScript converts to
milliseconds at the edge and nowhere else. Decoding follows `WatchBrushRecord.init?(dictionary:)`
exactly: `v >= 1` is accepted (a newer watch's optional keys are ignored, as Apple does), `id` is
1–64 characters, `brushed` must be finite and is clamped to 0…120, an invalid or later-than-`at`
`brushAt` is dropped while the record is still accepted, unknown outcome words reject the record.

**A Data Item is state, not an event, so both sides reconcile.** A change callback can be missed
(process death between delivery and the file write), and re-putting an unchanged item notifies
nobody. Therefore:

- Each side registers its listener **and** enumerates existing items (`getDataItems`) on start,
  on reconnect and on capability change: the phone reads every `/mouthlife/brush/*`, the watch
  every `/mouthlife/ack/*` and `/mouthlife/settings`.
- Only items whose path matches and whose URI host is another node are accepted: brush items
  from a watch node on the phone; ack and settings items from the phone node on the watch.
- The watch's outbox file is the source of truth on the watch: it puts an item for every outbox
  record that has none, and retries failed puts and deletes on the next reconcile.
- **Paying and delivering are separate.** Whenever enumeration shows a brush item whose id
  already has an answer in the journal, the phone puts the ack again (with its `seq` raised, so
  the item changes and the watch is told; at most one raise per id per reconcile pass). The phone
  also reconciles **its own ack items against the journal, in both directions**, at every start
  and reconnect: for each entry with an answer, `/ack/<id>` must exist with that answer's `seq`;
  a missing or older one is put again, whether or not the brush item still exists; an ack with no
  journal entry (retired, the phone died before the delete) is deleted. The watch does the same
  for its `/brush/*` items against its outbox (a brush item with no outbox record is deleted). So
  a failed first put, and a correction whose put was lost after the watch had already deleted its
  brush item, are both mended by the next reconcile.
- **Only the journal allocates a `seq`,** from one journal-wide counter, in a synced write,
  before any put: a first answer, a correction, a re-delivery. An id appended again after
  retirement therefore always gets a higher `seq` than any ack the watch has seen. All Data Layer
  puts and deletes on the phone run on **one serial queue**, and a put carries no captured values:
  when it runs it reads the journal's current answer and `seq`, so a late put cannot replace a
  newer answer.
- An ack carries `seq` (only ever higher for a corrected answer, §3.4). The watch applies answers
  **by session id**: an ack retires the outbox record with that id, and replaces the saved "last
  result" only if it is for the same id with a higher `seq`, or for a brush newer than the one
  shown. Replaying an old ack during enumeration changes nothing.
- Clean-up: each side deletes only its own items. The watch saves the answer as its last result,
  then removes the outbox record, then deletes `/brush/<id>`. The phone keeps `/ack/<id>` for as
  long as the journal keeps the entry (below), so a corrected answer waits for a watch that is
  off, and deletes it when the entry is retired. At most 200 small items exist.

### 3.4 The phone side: a native journal feeding the TypeScript game

The Android phone app is a Capacitor WebView; the save lives in the WebView's `localStorage` and
only TypeScript can pay. Data Layer events arrive in a service whether or not the WebView is
alive, and a WebView write is not on disk when `setItem` returns. So the phone side has a native,
durable **journal**, and TypeScript settles against it.

**Parts.**

1. **`WatchJournal`** (Java, app storage, one process-wide instance; every append, answer and
   erase goes through its single lock; each change is written to a temporary file, the file synced,
   renamed, and the directory synced). Its header holds the current erase id (`eraseId`), the
   erase ids it has seen (`seenEraseIds`, newest 64, root always), the erase cutoff (`cutoffMs`),
   an append counter, a journal-wide `seq` counter, and the capture-token bindings of the kept
   copies (state table §3.4). Entries are `{id, n, receivedAtSec, record, answer?, seq}`:
   `received` until an answer is recorded, `answered` after; terminal and unresolved entries carry
   no record. **An entry keeps its whole record for 30 days from `receivedAtSec`** (the phone's
   clock at append; a time in the future is not retired by age) or until it is the oldest of more
   than 200, and only then is retired, with its ack item. Nothing is
   retired because a payment was "seen". An unreadable journal file stops all settling and
   answering until it reads; it is never treated as empty.
2. **`WatchListenerService`** (Java, a `WearableListenerService` for `/mouthlife/brush/`):
   validates an item and appends it as `received` if the id is new. It pays nothing. It and the
   plugin both run the enumeration of §3.3.
3. **`MouthLifePlugin`** (`@CapacitorPlugin(name = "MouthLifeAndroid")`, the existing bridge)
   gains `watchJournal()` (a snapshot: header and entries), `watchAnswered({id, answer,
   eraseId})` (journal first, `seq` allocated and synced; then the ack item is put),
   `watchErased({id, superseded, cutoffMs, upToN?, answers})`, a kept-copy token bind,
   `watchPushSettings({...})`, and a `watchRecords` event. The journal refuses a `watchAnswered`
   whose `eraseId` is not its current one. Their TypeScript face
   goes in `src/engine/nativePlatform.ts` beside the other bridge calls; the page registers the
   listener **before** asking for the first snapshot, and overlapping drains are folded into one.
4. **`src/engine/persistence/watchImport.ts`**, the twin of `AppCoordinator.importWatchBrush` +
   `WatchImportLedger`, run from `src/main.ts` beside `recoverPendingBrush`, on each
   `watchRecords` event and on each `appLifecycle` return.

**Settling one record: one serialized path, one save write.** A new `SaveSystem.settleWatchBrush`
built on `commitBrushReward`'s body (absorb the stored save, refuse on a changed generation or
suspended persistence), so the answer is computed from the save actually being committed. It is
synchronous and shares `settleBrush`'s one `settling` flag; no `await` runs under it, nobody
waits, and a refused record is drained again. Each drain takes answered-but-lost entries first,
then received ones, each in append order:

1. Refuse, and leave everything as it is, when persistence is suspended, the generation changed,
   the refreshed save's erase id differs from the drain's snapshot (or from the journal's), the
   save has not yet adopted the journal's erase state, an erase is in progress in this page, or
   storage is the in-memory fallback (`getStorage` falls back to a `Map` that "succeeds";
   settlement requires real `localStorage`: `SaveSystem` not on the fallback, and a direct
   write-and-read-back probe).
2. On the refreshed candidate save, in this order (Apple's order in `importWatchBrush`):
   a stored answer for this id → return it, write nothing; else the erase cutoff (the later of
   the journal's and the save's): a record whose `brushAt ?? at` is at or before it → a zero
   answer, stored, nothing paid; else pay with
   `HabitBank.completeBrushAlong` on the **candidate** (never on the live save: it mutates slots,
   balance, companion, beacons and overdrive), with `WatchBrushRecord.rewardInputs` and `apply`'s
   rules: full brush from `brushedSec` and the 2 s grace; rinse only if offered and still on here;
   credited to the day brushed unless that is in the future or more than two days old
   (`backdateLimit`). The answer's `full` is `slotType === 'full'`.
3. The answer `{id, ions, stamp, full, fullBrushAtMs?}` is appended to a local save field,
   `localWatchAnswers`, **in the same `writeSave` as the reward**. Marker, reward and the actual
   answer land or fail together. `fullBrushAtMs` is recomputed at each payment from that
   payment's reward day, and is present iff `rewardInputs.fullBrush` (not the answer's `full`).
4. After the write: `watchAnswered` is called, and `pacer:complete` is emitted only when a brush
   was actually paid now (not for a stored answer, a zero from the cutoff, or a terminal entry;
   recovery at start is quiet). **Watch brushes are never written to `FULL_BRUSH_TIMES_KEY`.**
   The reminder reader unites `readFullBrushTimes()` (phone brushes) with the `fullBrushAtMs` of
   the save's `localWatchAnswers`, so a watch brush's reminder time lives and dies with its answer
   in the one save write, and a re-pay replaces it.
5. **Trimming needs the journal.** `localWatchAnswers` is trimmed only here, with the journal
   snapshot in hand: every id the journal still holds is kept, plus the newest 200 others (as
   `WatchImportLedger.keep`). `migrateSave` and the merges validate the field's shape and never
   shorten it below a hard bound of 1,000 entries, which the journal's 200 cannot approach.

**Why this differs in mechanism from Swift, and not in meaning.** Swift keeps the answers in a
ledger beside the save, so it stores a precomputed *pending* answer first and proves "landed"
from `localPaidWatchSessions` (`exact: true`, commit `eea5de5`). Here the answer itself lives in
the save's own write, so there is no pending answer to go stale when another brush is absorbed
first, and the H03 interleavings reduce to "is the id in the committed save?". The meaning is
Apple's: one payment per session id, a resend gets the stored answer, an unlanded payment is
paid at current slots and settings. The existing `mouthlife.pacer.paidBrushSessions` list (a
second write after the save) is not used for watch sessions.

**Durability across the WebView: the journal outlives any rollback.** A WebView write is not on
disk when `setItem` returns, a restarted process can read bytes that are only in the OS cache,
and a power loss can then undo them. No moment proves the save durable, so none is relied on:

- `watchAnswered` records the answer and **keeps the whole record** for the retention period.
- At every start, and before anything new settles, each `answered` entry in the journal is
  checked against the save: answer present and equal → nothing to do (and the ack is re-put if
  the brush item is still there, §3.3); present but different → **the save's stored answer is the
  truth** and the journal's a delivery record: the save's answer is recorded under a new `seq` and
  delivered, nothing paid; answer absent → the save lost that write, whenever and however, and the
  record is settled again as if new (subject to the erase cutoff). The new answer is recorded with
  a higher `seq` and delivered as a correction. The page never overwrites a stored answer with a
  zero.
- A `received` entry whose id already has a stored answer (the app died between the save write
  and `watchAnswered`) is answered from the store, not paid again.
- Because the reward and its answer are one write, the save can never hold one without the
  other; a rollback removes both and the journal restores both, at most once per rollback.
- What is not covered: a save rolled back more than 30 days, or 200 watch brushes, after the
  payment. That is accepted and stated in §8.

**Erase Save keeps Apple's contract** (`AppCoordinator.eraseSave`, `watchEraseCutoffDefaultsKey`),
**and a clock-free erase identity decides recovery across the two stores.** The full rules and
every crash point are in `docs/wearos-settlement-state-table.md` §3 and §7; in short:

- **Identity.** The save holds, in its own key, `localEraseId` (absent = root),
  `localEraseSuperseded` (the ids its lineage replaced, newest 16), `localWatchEraseCutoffMs` and
  `localWatchEraseUpToN` (the journal's append bound at the erase, absent when the journal could
  not be read). The journal holds the current id and the ids it has seen. There is no pending
  flag and no journal generation: "pending" means the journal does not hold the save's id. The
  cutoff is used only for the brush-date test and never moves back along a lineage:
  `cutoffMs = max(now, the erased save's cutoff, the journal's when known)`.
- **Order.** The page enters "erase in progress" (no settling until the fresh save is written),
  reads the journal snapshot, then calls `watchErased({id, superseded, cutoffMs, upToN, answers})`,
  where `answers` are the save's stored answers for the journal's ids; it is awaited and its result
  checked. Then the **whole** `eraseBackToFirstLaunch` runs, ending with the fresh save carrying
  over `localWatchAnswers` (without their `fullBrushAtMs`) and the new id, list, cutoff and bound.
  `resetToFreshSave` reports whether its write landed.
- **Every entry the journal holds when it takes an erase becomes terminal, whatever its date**
  (on a late retry: `n <= upToN`, or dated at or before the cutoff). A terminal entry is reduced
  to `{id, n, receivedAtSec, answer, seq, terminal}` (the original receive time kept, so retention
  still runs from it): the save's answer wins, else the journal's; an entry with
  neither is left unresolved and answered at the next drain. The brush's details are gone, as the
  privacy notice promises. A terminal entry is only ever delivered: never paid, never re-paid
  after a rollback, no reminder time, no `pacer:complete`.
- **Reconciliation, at every start and before every drain, by id only:** a default save from
  `load` outcome `new` or `unreadable` (marked in its first write) adopts the journal's id and
  cutoff and erases nothing; ids equal → settle; the save's id seen by the journal but not current
  → the whole erase runs again before Home shows; the save's id unseen → `watchErased` is retried
  at every start and return, and nothing settles meanwhile. If both the journal write and the
  fresh save write fail, the heap holds the fresh save, every later save write tries to store it,
  and Settings does not report the watch part complete; a power loss that also undoes it brings
  the old save back, and both stores agree.
- **Native never originates an answer.** An old brush that first arrives after the erase is
  appended as `{id, n, receivedAtSec, terminal, unresolved}` with no details and no ack; the next drain answers
  it with the save's stored answer, else zero. Unresolved entries are not retired by age until
  they are answered. The
  page stores nothing new for it and emits nothing.
- **The phone's own erase is hardened on every platform:** the unfinished-brush note stores the
  save's erase id and is paid only into a save with the same id; a kept copy of an old or
  unreadable save carries its lineage, or a capture token that the journal binds to its current
  erase id, and any other copy is removed at start (state table §3.3, §3.4).
- Results: an already-paid resend gets its stored answer; a brush from before the erase that the
  phone never saw gets a zero answer and nothing is paid, logged or shown; a drain in flight is
  refused by the erase-id check (in `settleWatchBrush` and in the journal) and re-read; the first
  brush after the erase pays normally. The settings revision counter is kept, so the watch
  accepts the reset settings.

**The local fields stay local.** `localWatchAnswers`, `localEraseId`, `localEraseSuperseded`,
`localWatchEraseCutoffMs`, `localWatchEraseUpToN`, `localWatchCutoffUnknown` and
`localKeptCopyCapture` are stripped
by `encodeSaveToSyncCode` and the backup download (a test decodes a code and finds none of the keys;
Sync Code bytes are unchanged); `migrateSave` validates them (trimming as in step 5); `mergeSaves`,
`mergeConcurrentSaves` (which rebuilds the save field by field) and import always keep this
device's values, joined by id when two tabs differ.

**A difference from Apple to accept or change (Q4):** iOS wakes the iPhone app in the background,
so the reward usually reaches the Apple Watch's Done screen in seconds. On Android the brush is
*received* at once, but *paid* only the next time the phone app is opened. The Done screen says
"Sending to phone"; the reward appears there, or on Ready as "Last brush: +N F⁻" (from the
watch's saved last result, so it survives a restart), once the phone app has been opened.

### 3.5 What is shared and how it stays twinned

- **Fixture vectors, generated from Swift, checked in, read by all three sides.** An explicit
  generator (run on purpose, like `scripts/cartridge-native.ts --write`) writes
  `tests/fixtures/watchRitual.json`; ordinary test runs only read it, and a Swift test fails when
  the file differs from what the generator would write. It holds:
  - *ritual* scripts (ticks, lumpy ticks, pause, Start-card expiry and its dating, rinse off)
    with the expected stage, elapsed time, cue and record after each step;
  - *controller* scripts, for which a small pure Swift reducer is first drawn out of
    `WatchController` without changing behaviour: one tap versus two, the arming timeout, End
    under 20 s dropping the brush, early Floss under 20 s starting floss, Done versus Skip, the
    30-minute resume window, a stale Start card on load, outbox 50 / 30 days / no duplicates;
  - *codec* cases, valid and invalid, for record, ack and settings, including `v` above 1, a
    clamped `brushed`, a bad `brushAt`, and seconds-to-milliseconds conversion;
  - *settlement* scenarios with expected answers and save effects: the H03 interleavings with one
    full slot left, a capped zero answer, rinse turned off meanwhile, backdating, a concurrent
    merge, the erase cases of §3.4, and a lost WebView write re-paid from the journal.
  Kotlin replays ritual, controller and codec; Vitest replays codec and settlement; Swift replays
  all that apply to it.
- **Copy:** Swift stays the source. The generator emits `WatchCopy`'s table, the quadrant labels
  (`BrushCoachCopy.quadrantLabel`) and the spoken words; a script writes the Kotlin table (keyed
  by coach language, not Android resource locale, since the phone's language wins) and a test
  fails when stale. New words ("Sent", "Sending to phone", "Install MouthLife on your phone",
  "Last brush") are added in ten languages and reviewed like the other locale work.
- **Timings:** the Kotlin constants (120 / 45 / 60 s, 2 s grace, 600 s wait, 20 s minimum, 30 min
  resume) are asserted against values in the fixture file, which Swift writes from `GameConfig`.

## 4. Packaging

- **Module:** `android/wear`, added with `include ':wear'` in `android/settings.gradle` (Capacitor
  regenerates `capacitor.settings.gradle`, not this file). Kotlin and Compose compiler plugins are
  applied to `:wear` only; `:app` stays Java.
- **Toolchain stays as it is:** AGP 8.13.0 and Gradle 8.14.3 with JDK 21. **Do not accept Android
  Studio's AGP 9 upgrade**; restore the committed Gradle files if it edits them. Kotlin, Compose
  and Wear library versions are pinned in W0 to the newest stable set that builds on AGP 8.13 with
  `compileSdk 36`, and recorded here.
- **applicationId:** `org.mouthlife.plaque`, the phone's, as the Data Layer requires; namespace
  `org.mouthlife.plaque.wear`. Manifest: `<uses-feature android:name="android.hardware.type.watch">`,
  the standalone flag (§3.1), `VIBRATE`, and no `INTERNET` (`tools:node="remove"`, as on the
  phone).
- **Signing:** the same upload key as the phone bundle, signed by the owner as today (the owner
  types the password; the key and its path are never read by tools or written to the repo). Play
  App Signing then gives both artifacts the same app certificate.
- **Checks, each able to show what it claims.**
  - The phone bundle keeps `npm run android:check-bundle` (web assets against `dist/`, markers,
    provenance, package, version), run from a clean candidate commit as the Gradle guard requires.
  - "Adding `:wear` did not change the phone app" is shown by a two-artifact comparison: the phone
    bundle built from the same commit's web assets before and after the module is added, compared
    entry by entry (signatures aside). `check-bundle` cannot show this and is not used for it.
  - A new `android:check-wear-bundle` for the watch bundle (which has no `base/assets/public`):
    package `org.mouthlife.plaque`, the watch feature, the standalone meta-data, merged
    permissions exactly `VIBRATE` plus what W0 finds the chosen runtime needs, no `INTERNET`, the
    backup rules, versionCode in the watch band and above the last watch code.
  - For the QA pair: `apksigner` shows both installed packages carry the same certificate and id.
- **versionCode:** unique across both artifacts of the app, advancing per form factor. The phone
  keeps its sequence (`android/app/build.gradle` says 5; the sprint log records 6 as pending
  signing, so W8 starts by reading what Play actually holds). The watch uses its own band,
  `1000000 + n`. Today's rule and runbook (`docs/android-plan.md` §3: N is "the highest versionCode
  Play has already seen") would refuse phone code 7 once a watch code exists, so the validator and
  the runbook are changed together: `--min-version-code` means the highest **phone** code, the
  phone check also refuses any code in the watch band, and the watch check has its own floor.
  `versionName` matches the phone release it shipped with.
- **Play Console:** the same app, Wear OS added under form factors, with its own track, Wear
  screenshots and the Wear OS quality review. The owner does the forms.
- **Privacy and Data safety, not pre-decided here.** Removing `INTERNET` does not stop Google Play
  services relaying Data Items between the two devices through Google's servers, end-to-end
  encrypted, when they are not in Bluetooth range. `public/privacy.html` says of the Apple Watch
  that brushes go "through Apple's own watch connection; MouthLife sends them nowhere else"; the
  Wear OS sentence must say what is true of Google's connection in the same plain way, and the
  page's wider on-device statements are re-read against it. Before W8 the owner and the plan
  record which Play Data safety definition applies (the published definitions treat end-to-end
  encrypted transfer that the developer and intermediaries cannot read differently from
  collection; confirm on the day) and the answer given (Q5).
- **Release order:** internal testing may pair an internal phone build with an internal watch
  build. **Public** Wear OS availability waits until a phone build with the receiver is in
  production; a watch whose phone app is older keeps saying "Saved on watch" and loses nothing.

## 5. Isolated QA identity

Production `org.mouthlife.plaque` is never installed, replaced or launched by this work on any
device, phone or watch. All emulator and device QA uses debug builds of **both** modules with
`applicationId org.mouthlife.plaque.wearqa` (a Gradle property read by both, refused by release
builds), debug-signed with one debug keystore so the pair can talk. It is separate from the
installed `org.mouthlife.plaque.controlsqa` phone app, whose save is left alone.

Until the owner's current iPhone and Apple Watch test is finished, nothing is installed or
launched on any physical device or running emulator. Slices are marked in §10 as **desk** (Gradle,
JVM, Vitest, Swift and render tests only) or **emulator** / **device**.

## 6. Test plan

1. **Unit, desk.** Kotlin: ritual, controller and codec fixtures; haptic table; checkpoint, outbox
   and last-result files (corrupt, truncated, duplicate, two writers). Vitest: settlement
   fixtures; Sync Code bytes unchanged; migrate / merge / concurrent-merge / import of the local
   fields; in-memory storage refused; unreadable journal defers. Swift: generator currency, the
   drawn-out reducer against the existing 24 `WatchRitualTests` and the controller scripts.
2. **Fault injection at every boundary of §3.4, desk.** The fakes model three layers separately:
   the journal file, WebView storage as the process sees it, and WebView storage as it is on
   disk; a process restart does **not** flush, and a power loss drops what is not on disk. Cases:
   death before the journal append; after append, before settle; after the save write, before
   `watchAnswered`; after `watchAnswered`, before the ack is
   put, then a restart (the ack is re-put from enumeration); ack received by the watch → phone
   restarts and sees the payment → power loss rolls the save back (re-paid once, correction
   delivered, also to a watch that was off and had already deleted its brush item); 201
   settlements without a restart, then a reload through the real `migrateSave` (no answer the
   journal needs is lost, nothing paid twice); an old ack replayed after a newer brush (last
   result unchanged); a correction recorded in the journal with its put lost and the brush item
   already gone (re-put from the phone's own reconcile); a crash on either side of a successful
   `watchErased`; a **failed** `watchErased` followed by a surviving fresh save (settlement held,
   retried, then released; the save not erased twice) and, separately, by a rolled-back one; a
   pre-erase full brush whose answer is carried over (reminder times stay empty); a pre-erase
   `received` entry with and without a landed payment (stored answer, or zero); a crash after a
   successful retry (ids agree: completed, not erased again); an old brush first arriving after
   the erase (unresolved terminal entry, no ack until the next drain answers it with the save's
   stored answer or zero; that answer survives restart and resend, no details kept, no event, no
   reminder time). Each erase case is followed by a restart, a resend
   of an old id, a new brush (paid), and an unseen brush dated between the previous cutoff and
   the attempted one: zero wherever either store kept the new cutoff, and ordinary settlement
   against the restored save in the both-lost case. A stale `watchAnswered` after an erase is
   refused. The complete list, with the erase-identity, phone-note, kept-copy, serial-queue and
   reminder-reader cases, is the row list of `docs/wearos-settlement-state-table.md`.
   Each ends with exactly one payment or a zero answer, and a delivered answer that matches what
   the save holds.
3. **Compose UI tests, desk** (screenshot tests on the JVM): every face at small round (192 dp),
   large round (227 dp) and square, at font scale 1.0 and the largest, in English, German and
   Japanese, and with the phone's language different from the watch locale; Done in all its
   states; no stage title has a button's shape or semantics; the mouth is not mirrored wrongly.
4. **Phone native, desk then emulator:** journal unit tests incl. concurrent append and answer
   from the service and the plugin; then an instrumented test that a record delivered with the
   activity dead is in the journal on next launch.
5. **Paired emulators** (Wear OS emulator + a Google Play phone image, paired in Device Manager,
   both on `wearqa`): full ritual → reward on Done; phone app closed → "Sending to phone" → open
   phone → paid once, answer arrives; phone killed before the journal write (item still there,
   found by enumeration); a missed ack callback found by the watch's enumeration; cold restart of
   the watch after Done still shows the last result; settings from the phone reach the watch
   (rinse off, language, voice off); the erase cases.
6. **True disconnect, two different tests.** (a) Pairing kept, every path cut: the watch in
   airplane mode with Bluetooth, Wi-Fi and mobile data all off (Bluetooth off alone can leave a
   relay through Google) for the whole ritual and an hour after, the watch restarted, then
   reconnected: one payment, right day. The reverse too: the answer produced while the watch is
   off. (b) Unpair and re-pair, a different lifecycle: nothing is paid twice, and what the watch
   still holds is delivered or kept.
7. **Physical watch acceptance** (owner, once the Apple test is done and a watch is in hand): the
   wrist-down criteria of §3.2 through all three stages, haptics felt while brushing, voice and
   music on the watch speaker, wet-finger taps, a real walk-away disconnect, battery over one
   ritual, TalkBack, largest text.
8. **Gates.** Before any commit that touches shared code: `npx tsc --noEmit`, `npx vitest run`,
   `swift test`, the iOS and macOS Release builds, and `./gradlew testDebugUnitTest` with JDK 21.
   The bundle checks of §4 are a different gate: they run on a clean, committed candidate, once
   their validators exist (W8), before that candidate is accepted or released, never as a
   condition for making a commit.

## 7. Accessibility

- **TalkBack on Wear:** every control has a role and a name; the brushing face reads like
  `WatchCopy.brushingAccessibility` ("Top right, outside. 1 / 4"); stage titles are headings, not
  buttons; cue changes are polite live regions, never focus moves; the countdown is not read digit
  by digit over the voice coach.
- **Large text:** layouts are sized from the screen width as on Apple, tested at the largest
  system font scale; text shrinks no further than 0.6 and then wraps or scrolls.
- **Haptics carry the ritual** with sound off and eyes away; patterns differ by length and count,
  not strength alone. The system's "remove animations" stills the glides and pops.
- **Touch targets** at least 48 dp; the second-tap confirmations stay.
- Colour is never the only signal: floss, rinse and brush each have their picture and word.

## 8. Risks

- **Wrist-down runtime** (§3.2): decided in W0b on emulators against the criteria (design (b), a
  short foreground service, §16), confirmed in W7 on a wrist. The `shortService` type needs no Play
  foreground-service declaration; a ritual that outlives its 3 minutes is paused, never lost.
- **Reward shown late** (Q4) and **a stiller dimmed face** (Q8): real differences from Apple that
  the owner should see before code.
- **Settlement durability** (§3.4): the journal (file and directory synced) is the only store
  assumed durable; the fault-injection tests are the guard. A payment lost with a WebView write
  is re-paid, once per loss, possibly with a different answer; a save rolled back more than 30
  days or 200 watch brushes later is not recovered. **Double-pay horizon (Owner decision 2026-12-04: accepted, same horizon as Apple's 200-id ledger):** once a watch brush's id has left both the journal (30 days
  or 200 entries) and the save's newest 200 other answers, a resend is paid again into a save that
  still has the first payment; Apple's 200-id ledger has the same horizon. The phone's side keys
  (reminder times, paid list) are assumed to commit in order; every watch invariant holds when
  each `localStorage` key rolls back on its own. W0a confirms on the build that the journal's
  sync calls do what is assumed on app-private storage before W1 freezes the fixtures.
- **Data Layer pairing rules:** same id and certificate; a debug/release mix silently delivers
  nothing. §5 and the certificate check guard it.
- **Privacy wording and the Data safety form** (§4): the relay through Google must be described
  truthfully before the watch app is public.
- **Toolchain drift:** Kotlin/Compose versions against AGP 8.13; Android Studio pushing AGP 9 or
  JDK 25 (both already known to break this build).
- **TTS voices on watches** vary by maker and language; silence is the designed fallback.
- **Play review** for a new form factor, and the Families policy applying to the watch app too
  (no ads, no tracking, no network use of its own: nothing conflicts).
- **Three twins to keep in step** (Swift, Kotlin, TypeScript): the fixture file is the guard.
  Drawing a pure reducer out of `WatchController` touches shipping Apple Watch code; it rides A0's
  review and wrist check.
- **No physical watch yet** (Q1): emulator results cannot sign off haptics, speaker or wrist-down.
- **Estimates are provisional** until W0 settles the runtime and the settlement fault tests pass.

## 9. Owner decisions (2026-12-04, in chat)

- **Q1. Watch:** the owner has no Wear OS watch. Build and test on the Wear OS emulator paired with a phone emulator. Physical acceptance (W7) stays open until a watch is borrowed or bought; a Pixel Watch 2 or newer remains the recommendation. Publishing does not require a physical watch. The emulator cannot prove haptic feel, wrist-down behaviour, battery or real Bluetooth dropouts; record those as open.
- **Q2. Tile and complication:** in scope now (new slice W4b, about 1 day).
- **Q3. Health Connect:** left out.
- **Q4. Reward timing:** keep it simple. The reward is paid when the phone app is next opened. No notification and no new permission.
- **Q5. Privacy:** be honest. Use "Watch brushes go to your phone through Google's encrypted watch connection; MouthLife keeps no copy anywhere else." Play Data safety answers match.
- **Q6. Companion:** yes, `standalone=false`.
- **Q7. Music:** on the watch speaker by default, as on Apple, using the same low-resolution watch audio; the player can turn it off.
- **Q8. Dimmed face:** keep the screen fully on during running stages; the owner accepts the battery cost. W0b measures it and W4 implements it.
- **Q9. Early start:** yes. The desk slices A0, W0a, W1 and W2a start now, in parallel with the controls work. A0 ships in the current Apple release with the controls change.

## 10. Slices, in order

Estimates are development days for one coder, review and QA beside them, not owner time; they are
provisional (§8). "Entry" is what must be true to start; "Exit" is the acceptance.

| # | Slice | Where | Entry | Exit | Estimate |
| --- | --- | --- | --- | --- | --- |
| A0 | **Apple Watch: Done redesign, stage titles that are not buttons** (§2), new words. | desk, then owner's wrist | Owner's current watch test finished (for the wrist check only). | Render captures at 40 / 41 / 49 mm, en + de, largest text, looked at; `swift test`; watchOS build; owner's wrist. | 1–1.5 |
| W0a | **Toolchain, build only.** Owner answers Q1–Q9. Empty `:wear` builds on AGP 8.13 / JDK 21; versions and `targetSdk` pinned; two-artifact comparison shows the phone bundle unchanged; merged manifests listed; `wearqa` identity; journal file-and-directory sync confirmed (§8). | desk | Q9: start now (owner). | Build log; comparison and manifest output in the run log. | 1 |
| W1 | **Fixtures and the Kotlin core.** Pure Swift reducer drawn out of `WatchController`; generator and currency test; Kotlin `ritual/` and `session/`; copy table. | desk | W0a. | Kotlin replays every ritual, controller and codec vector; `swift test` and Apple builds green; reviewed with A0. | 4 |
| W2a | **Phone settlement in TypeScript** against a fake journal: `settleWatchBrush`, `watchImport.ts`, local fields, erase identity and reconciliation, merge, the reminder reader's union; and two hardening changes to the phone's own Erase Save on every platform (the unfinished-brush note and the kept copies carry the erase identity: `pendingBrush.ts`, `SaveSystem.keepCopy`, `resetToFreshSave`, `load`). It starts by writing §3.4 out as a state table (`docs/wearos-settlement-state-table.md`), reviewed before the settlement fixtures are frozen. | desk | W1's codec fixtures. | Every row of the state table passes as a fixture, with the real save loader and the three-layer fakes (per-key rollback); Sync Code byte test; full web suite and `tsc`. | 4–5 |
| W3 | **Watch faces in Compose** (§2 rules, mirror orientation). | desk | W1; Q8 answered. | Compose screenshot tests over sizes, scales and languages; captures compared with `docs/watch-captures`. | 4–5 |
| W0b | **Paired-emulator spike.** Throwaway Data Layer round trip on `wearqa`; wrist-down candidates (a) and (b) measured against §3.2. **Done 2026-12-05, §16:** the Data Layer round trip is blocked (the phone image has no Wear OS companion app, which only Play can install, and that needs a Google sign-in: not done); wrist-down measured on Wear OS 6 (API 36) and Wear OS 3 (API 30): design (b), `shortService`, wired behind the seam. | emulator | W0a; emulators free (owner's device test over). | Measurements and the chosen design recorded here; foreground-service type named if (b). | 1–1.5 |
| W4 | **Watch runtime:** clock, files, Ongoing Activity, haptics, voice, music, ambient stills, the W0b design. Session ids come from `WatchSessionId.new()`: upper-case UUID strings, as Swift's `UUID().uuidString` writes them, never `java.util.UUID.toString()`'s lower case (the phone keys payments and Data Item paths by the exact string). **Desk half (W4a) done 2026-12-05, §14:** everything but the W0b design, which sits behind the `WristDownKeepAlive` seam with a provisional stand-in; the emulator half waits for W0b. **Emulator half (W4e) done 2026-12-05, §17:** the ritual on Wear OS 6 and Wear OS 3 with one cue per tick and the §3.2 criteria met with the W0b design, a real ambient transition, the voice in the ten languages (only the image's en-US voice is installed; the rest stay silent, as designed), audio focus with another app's music (one defect found and fixed), the Ongoing Activity, the screen kept on only while a stage runs, and Resume after a force-stop. | desk + emulator | W1, W0b (emulator half). | Unit tests (W4a: done); emulator ritual with the diary showing one cue per tick and the §3.2 criteria (provisional). | 3–5 |
| W4b | **Tile and complication.** A "Brush" Tile and a complication that open Ready, localized, with TalkBack labels. **Desk half done 2026-12-05, §15:** the Tile (Material 3 for Wear tiles), the complication (short text, small image, monochrome icon), the ten languages through `wear-copy`, TalkBack names, the launch and its hand-over, refresh when the coach language changes; drawn by the tile renderer on the JVM and looked at. The emulator half waits for emulators. **Emulator half (W4e) done 2026-12-05, §17:** the Tile and complication in the pickers and on the watch face (dimmed too) in all ten locales, a tap opens Ready, the hand-over with the app open, refresh after a coach-language change and a system locale change, the TalkBack names in TalkBack's own node tree, and the edge button's word growing with large text. | desk, emulator | W4 (desk half: W4a). | Unit tests and JVM captures (done); Tile and complication render on the emulator in all locales; tapping opens Ready. | 1 |
| W5 | **Transport and phone native:** watch outbox and two-way reconcile; `WatchJournal` (header: current erase id, seen erase ids, cutoff, append counter, journal-wide `seq` counter, kept-copy token bindings), `WatchListenerService`, the serial put/delete queue, plugin methods, TS wiring to the real journal, settings push. **Desk half (W5a) done 2026-12-05, §18:** all of it, behind small Data Layer interfaces with fakes; the Java journal replays the same 25 journal scripts as the TypeScript reference journal; phone release manifest gains the listener service (and what `play-services-wearable` brings), no permission. The paired-emulator half (§6.4's instrumented test, §6.5) waits for a phone with the Wear OS companion app (§16 item 1). **Paired half (W5b) done 2026-12-05, §19:** on the owner's signed-in phone emulator with the Pixel Watch app, paired with both watch emulators: each side sees the other's capability, a full ritual is paid and answered on Done in under a second, the listener is woken with the phone app dead, §6.4's instrumented test passes (a self-contained case and one on a real watch brush), and §6.5 runs end to end (enumeration on both sides, settings, erase identity, a watch restarted while cut off, kill mid-transfer, a phone with no watch, Wear OS 7). No transport defect found; one instrumented test fixed for the QA id. Left for W6: §6.6 (b) unpair and re-pair and the hour-long cut-off; for W7, a cut-off made with a real watch's radios (on these emulators the radios do not cut the link cleanly, §19). | desk + emulator | W2a, W4; controls release out (rides the next phone build). | Journal tests; §6.4 and §6.5 on paired emulators; phone release guard still passes. | 4–5 |
| W6 | **Emulator QA:** §6.5 and §6.6 in full, TalkBack, large text, ten languages, independent post-code review. **Done 2026-12-05, §20:** §6.5 in full again on the paired emulators (phone app closed, phone killed before the journal write, a missed ack, cold restart, settings, the erase cases); §6.6 (a) with every path cut (the phone forward removed, the watch in airplane mode with Bluetooth off, which also stops the relay through Google) for the ritual and an hour after, the watch restarted, then reconnected: one payment each, on the brush day; the reverse (the answer made while the watch was off); TalkBack (one defect found and fixed: the running clock was re-read every second); the largest text (1.24) on Wear OS 6 and Wear OS 7; the ten languages on the faces, Done, the Tile and the complications (the Cepillar/Escovar cut in the round slots confirmed, copy unchanged); the phone regression with a watch and with none. The independent review's two must-fix items and the two from its confirmation round were fixed test first. Left: §6.6 (b) unpair and re-pair (owner) and the real-watch checks (W7). | emulator | W5. | Run-log entry with evidence per check; no open must-fix. | 2–3 |
| W7 | **Physical watch acceptance** (§6.7) and its fixes. | device | W6; Q1 (a watch in hand). | Owner's wrist; run-log entry. | 1–2 + fixes |
| W8 | **Packaging and Play:** validator and runbook change for version codes; `check-wear-bundle`; signed bundles; both bundle checks from a clean commit; form factor, screenshots, privacy sentence; internal track pair; phone receiver to production; then public Wear OS. **Desk half done 2026-12-05, §21:** the watch band (1000001, 1.1.0), the phone check's floor as the highest phone code, `android:check-wear-bundle` run on a real `:wear:bundleRelease`, the watch's missing launcher icon added, the runbook (`docs/android-plan.md` §3), listing text and closed-testing notes in ten languages, Play screenshots, and the privacy sentence and Data safety options drafted for the owner (Q5). Signing, upload, form factor and opt-in stay with the owner. | desk + owner | W7; Q5 answered. | Checks exit 0; owner uploads; public Wear only after the receiver phone build is in production. | 1.5 + owner forms and Google's review |

Total: about 27–34 development days including A0, before fixes from W7.

## 11. Where it sits in the sprint, and what runs in parallel

Order (`docs/controls-sprint-plan.md`, Active handoff): controls release across Mac, web, iPhone
and iPad → **Wear OS** → Windows on IDREAM. Under that order, only this scoping and its review
run beside the controls work.

- **If the owner says so (Q9), these desk slices can start before the controls release:** A0,
  W0a, W1, W2a. They touch Apple Watch files, new fixture and Kotlin files and TS persistence,
  none of which the controls work edits. W2a's change to the save shape still merges only after
  the controls release is cut.
- **Always after the controls release:** W5 and W8 (they ride the next phone build).
- **Needs emulators free** (after the owner's device test): W0b, W4's emulator half, W5, W6.
- **Needs hardware:** W7, blocked on Q1. Buying or borrowing the watch can happen any time.
- **Two coders:** W1, then watch (W3 → W4) alongside phone (W2a → the journal half of W5),
  meeting at W5's transport. Windows preflight that needs no IDREAM slot can continue underneath.
- **Reviews:** this plan before code (§12); a post-code review per slice as for other surfaces.

## 12. Review record

**Astra: AGREE (2026-12-04).** Independent pre-code review by Codex CLI model `gpt-6.2-astra`,
the owner-approved reviewer model for this plan, run read-only (`codex exec --sandbox read-only`)
against this checkout at `0e1c71e`. (`gpt-6.1-astra` was tried first at the owner's request; the
CLI refused it for this account and no 6.1 Astra id is offered, so the owner confirmed 6.2.)
Plan written by Claude Fable 5.2. No builds or device tests were run by either.

| Pass | Verdict | What it found, and what changed |
| --- | --- | --- |
| Round 1 | MUST-FIX (9) | Erase Save could pay an old brush into a fresh save; the ack could outlive a lost WebView write; a precomputed answer could go stale; Data Items need reconciling on both sides and one journal writer; fixtures missed controller behaviour and wire details; wrist-down running and WO-V4; privacy wording against Google's relay; bundle gates that could not show their claims and the version-code rule; slice dependencies. All accepted: §3.1–§3.5, §4–§6, §10 and §11 rewritten. Also corrected: Wear target API, the standalone flag's meaning, the music rights record, 227 dp. |
| Round 2 | MUST-FIX (5) | Closed parity fixtures, wrist-down and privacy. Remaining: journal retirement was not reboot-safe; erase across the two stores; answer trimming and the reminder time; delivery separate from payment; the commit gate. All accepted: the journal keeps whole records 30 days / 200, acks re-put and sequenced, journal-aware trimming, gates split. |
| Round 3 | MUST-FIX (3) | Closed journal retention and the gates. Remaining: recovery when the journal erase write fails; pre-erase entries terminal; a corrected ack retried after the brush item is gone. All accepted. |
| Confirmation 1 | MUST-FIX (3) | Closed the corrected ack. Remaining, all in the erase rules: equal cutoffs with the pending flag set; an old brush first arriving after the erase; one wrong test expectation. All accepted; W2a now starts with a reviewed state table. |
| Confirmation 2 | **AGREE** | All three resolved. One wording suggestion (W2a's entry column), applied. |

The three rounds asked for ended at MUST-FIX with no disagreement outstanding: every finding was
checked against the repository, accepted and fixed, and two short confirmation passes on the
changed sections followed. No reasoned disagreement is recorded because there was none.
The reviewer chose to keep the one deliberate difference from Swift (§3.4: the answer stored in
the save's own write instead of a separate ledger with a pending answer).

Not reviewed by anyone yet: Play Console facts on the day (target API, form-factor steps, Data
safety definitions), which W0a and W8 re-check, and everything that needs a device.

Raw reviewer output is kept outside the repository on the Mac that ran it
(`/private/tmp/mouthlife-wearos-plan-reviews/`).

## 13. W0a record (2026-12-04, desk only)

Built on this Mac with `JAVA_HOME=/opt/homebrew/opt/openjdk@21` (21.0.13.1), Gradle 8.14.3,
AGP 8.13.0. No emulator or device was started; nothing was installed anywhere.

**Versions pinned** (`android/wear/versions.gradle`; plugins in `android/settings.gradle`). Each
is the newest stable release that builds on AGP 8.13 with `compileSdk 36`: the next releases of
Compose UI (1.12.0 on), Wear Compose (1.7.0 on) and `androidx.core` (1.19.0 on) declare
`minCompileSdk=37` and `minAndroidGradlePluginVersion=9.1.0` in their AAR metadata, so they need
AGP 9, which this project does not take.

| Piece | Version |
| --- | --- |
| Kotlin Android + Compose compiler plugins | 2.5.0 (warns that `kotlin-android` is no longer needed under AGP 9: expected on AGP 8) |
| Compose BOM | 2026.06.01 (UI, foundation, runtime 1.11.4) |
| Wear Compose material3, foundation | 1.6.2 |
| `activity-compose` | 1.12.4 |
| `core-ktx` | 1.18.0 |
| `wear-ongoing` (W4) | 1.1.1 |
| `play-services-wearable` (W5) | 20.0.1 |
| JUnit; `kotlinx-serialization-json` (tests only) | 4.13.2; 1.13.0 |

**SDK levels:** `minSdk 30`, `compileSdk 36`, **`targetSdk 36`**. Play's page, read on
4 December 2026: from 31 August 2026 new apps and updates must target API 36, "except for Wear OS
and Android Automotive OS apps, which must target Android 15 (API level 35) or higher". 36 is
above that floor, equals the phone's and `compileSdk`, and is the level W0b measures wrist-down
behaviour on (with the oldest supported image, API 30).

**Phone bundle unchanged.** `:app:bundleRelease` from the same synced release web build
(`npm run build && npm run android:sync` at `ec23851`; the release guard ran both times and
passed, the second time as "web sources unchanged up to HEAD") before the module (`ec23851`) and
after (`08c387f`), then `node scripts/android-compare-bundles.mjs before.aab after.aab`:
"identical: 511 entries compared (signature files aside)". The two unsigned bundles are in fact
byte for byte the same (SHA-256 `c213942c…8534dfb`), and the phone's merged release manifest is
unchanged. As a control, the same script lists 631 differences between the phone and watch
bundles. `npm run android:check-bundle -- after.aab --min-version-code 4` prints OK; with 5 it
refuses versionCode 5, as it should until the next phone code.

**Merged manifests** (`:wear` release; `aapt2 dump badging` on the release APK):

- package `org.mouthlife.plaque`, versionCode 1000001, versionName 1.0.2, min 30, target 36;
- features: `android.hardware.type.watch` (declared), `android.hardware.faketouch` (implied by
  aapt; every touchscreen watch has it);
- permissions: `VIBRATE`, and `org.mouthlife.plaque.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION`
  (signature level, added by `androidx.core`; the phone's merged manifest carries the same one).
  No `INTERNET`: no dependency asks for it (the build warns that the `tools:node="remove"` guard
  has nothing to remove; it stays as a guard, as on the phone);
- meta-data: `com.google.android.wearable.standalone=false`, `com.google.android.gms.version`;
- components merged in by libraries: Play services' `GoogleApiActivity` (not exported),
  `androidx.startup.InitializationProvider` (emoji2, lifecycle, profile installer; not
  exported), `ProfileInstallReceiver` (exported, guarded by `android.permission.DUMP`);
  optional `uses-library` entries `wear-sdk`, `androidx.window.extensions`,
  `androidx.window.sidecar`;
- `allowBackup=false`, the same `data_extraction_rules.xml` as the phone, and `backup_rules.xml`
  for API 30.
  `android:check-wear-bundle` (W8) should accept exactly these permissions plus whatever the W0b
  runtime design adds (a foreground-service type, if chosen). **W0b added** `FOREGROUND_SERVICE`,
  `WAKE_LOCK` and `POST_NOTIFICATIONS`, and the private `BrushRunService` (`shortService`) (§16).

**`wearqa` identity.** `-PmouthlifeQaId=wearqa` (`android/qa-identity.gradle`, applied by both
modules) gives the debug builds `org.mouthlife.plaque.wearqa`; checked with `aapt2`: phone
debug `org.mouthlife.plaque.wearqa` versionCode 5, watch debug `org.mouthlife.plaque.wearqa`
versionCode 1000001, both signed by the same debug certificate (SHA-256 `7a16abdd…4ef1e242`).
With the property set, `:wear:bundleRelease` and `:app:assembleRelease` fail before building
anything, and a name that is not lower-case ending in `qa` is refused. Without it, every build
is as before. Use: `./gradlew :app:assembleDebug :wear:assembleDebug -PmouthlifeQaId=wearqa`.

**Journal file and directory sync (§8).** `WatchJournal` lives in `:app`, whose `minSdk` is 24,
so `java.nio.file` and `FileChannel.open(Path)` (API 26) are not available to it. The durable
replace uses: write `journal.json.tmp`, `FileOutputStream.getFD().sync()` (fsync, API 1),
`android.system.Os.rename` (rename(2), atomic within one directory, API 21), then
`Os.open(dir, OsConstants.O_RDONLY, 0)` + `Os.fsync` + `Os.close` on the app-private directory
(API 21; Linux allows fsync on a directory opened read-only). `androidx.core.util.AtomicFile`
syncs the file but not the directory, so it is not enough on its own. Confirmed on the desk:
API levels read from the SDK's `api-versions.xml`, and a probe using exactly these calls compiles
against `android-36`. Not confirmed: the behaviour on a running device (whether the rename
survives a power cut), which no desk test can show; W5's instrumented journal test runs the
calls on the emulator, and the power-loss case stays an assumption, as §8 says.

## 14. W4a record (2026-12-05, desk only)

The desk half of W4 (watch runtime), on the Wear line `658b87b`. JVM and Robolectric tests only:
no emulator or device was started, nothing was installed, no MouthLife app was launched. No
dependency was added or moved; AGP stays 8.13.0.

**What is built** (`android/wear/src/main/java/org/mouthlife/plaque/wear/runtime/`):

- `WatchRuntime`, the twin of `WatchController.swift`: carries out every `WatchSessionEffect` in
  order. The clock ticks every 0.1 s on `SystemClock.elapsedRealtime()` (monotonic); each tick
  hands the session the gap, capped at 2.5 s (`WatchSession.tickStep`), so a late tick plays at
  most one cue, the newest, and never replays missed ones. The faces are told once a second and at
  every cue. Pause stops the clock and lets the keep-alive go; Resume carries on from where it
  stopped. The checkpoint is written at most every 5 s and at every change; the arming timer,
  "End" under 20 s, early Floss, the 10-minute Start-card expiry and the 30-minute resume window
  are the W1 session's own. Floss and rinse start only on a tap on their Start card: nothing in
  the runtime starts a stage, and the clock stops while a card waits.
- **Session files** (`FileSessionStore`): `checkpoint.json` (the ritual and its `savedAt`
  together), `outbox.json`, `settings.json`, `last-result.json` in `noBackupFilesDir/watch-session`.
  Each write: temporary file, `FileDescriptor.sync`, `Os.rename`, then `Os.open` + `Os.fsync` on the
  directory (the W0a journal's calls), on one writer thread in call order. An unreadable file reads
  as missing and is set aside as `<name>.unreadable`; a leftover `.tmp` is ignored; a brush listed
  twice is kept once. The checkpoint uses the keys of Swift's `WatchRitual` Codable form; every
  ritual state in the controller fixtures survives the file.
- **Last result** (`LastResult.apply`): saved before the outbox lets the brush go (state table
  steps 7 and 8); applied by session id, so an older brush's answer replayed later leaves it alone
  (row W1) and a corrected answer (higher `seq`) for the brush shown replaces it (N11, N13). Ready
  reads it. Row N17 needs the Data Layer and stays with W5.
- **Ongoing Activity** (`wear-ongoing` 1.1.1, pinned in W0a): posted while a ritual is under way
  (running, paused or on a Start card), with the stage word in the coach language, and taken down
  at Done, End, back to Ready, and at launch (a killed process can leave one behind).
- **Haptics** (`HapticPatterns`): one fixed waveform per WatchKit tap the Apple Watch plays; no
  two share both pulse count and length (§7).
- **Voice** (`WatchVoice`): TextToSpeech, installed offline voices only, network synthesis refused;
  the voice chosen as Swift's `CoachVoiceMatch` / the phone's `VoiceMatch.java` choose (exact
  region, then Mandarin or Cantonese, then quality); silence when there is none. A full ritual in
  each of the ten languages speaks the fixture's words in order (Brush, Two, Three, Four, Floss,
  Rinse, Done). The manifest gains a `<queries>` entry for `TTS_SERVICE` (package visibility, as on
  the phone; not a permission).
- **Music** (`WatchMusic`, the twin of `WatchMusic.swift`): the three watch cuts, copied byte for
  byte into `res/raw` by `node scripts/wear-music.mjs --write` (`--check` and `MusicAssetsTest`
  compare SHA-256 sums); the song follows the ritual clock, fades in when joined mid-way, is quiet
  while paused or on a Start card, dips under each word, loops only for the rinse, and stays quiet
  while a call or an alarm holds the audio focus.
- **Screen and ambient (Q8):** `FLAG_KEEP_SCREEN_ON` exactly while a stage runs (not paused, not on
  a Start card, not on Ready or Done). If the system shows the dimmed screen anyway, the face is a
  still of the current moment (`dimmed`), drawn again at each ambient tick from that tick's own
  time, through Wear Compose foundation 1.6.2's `AmbientModeManager` (already a dependency).
- `WatchSessionId.new()` writes `UUID.toString().uppercase(Locale.ROOT)`; tested against a known
  UUID's Swift spelling, 500 ids, and under a Turkish default locale. Start uses it.
- A debug-only diary (`files/watch-log.txt`, as the Apple Watch's `WatchLog`) with one line per cue
  naming the tick's single cue, and a line for each tick gap over 1 s: what the emulator half reads.

**The W0b seam.** `WristDownKeepAlive` (`begin(onEnded)`, `end()`, `running`, `design`) is asked for
when a stage starts running and let go at a pause, a Start card and 2.5 s after Done (a new brush
in between keeps it), as the Apple Watch's extended runtime session. Until W0b measures (a) and (b)
and records the choice here, the app runs `ProvisionalKeepAlive`, which keeps nothing alive and
never claims to: leaving the app pauses the brush and checkpoints it (Resume, within 30 minutes).
W0b replaces it in `WatchRuntimeHost` with the measured design; the runtime does not change.

**Waits for W0b and the emulator half** (W0b, §16, settled the first three):

- the wrist-down design, its permissions and, if (b), the foreground-service type;
- `POST_NOTIFICATIONS`: needed on Wear OS 4 and later to post the Ongoing Activity's
  notification. It is not declared; until W0b decides it with the design (a foreground service's
  notification is the other route), the Ongoing Activity shows only where notifications are already
  allowed. The merged permissions are unchanged (`VIBRATE` and `androidx.core`'s signature
  permission);
- whether background vibration needs `VibrationAttributes` with the chosen design;
- the emulator ritual: the diary showing one cue per tick, the §3.2 criteria (provisional), the
  ambient still on a real ambient transition, voices and audio focus on a Wear image.

**Open for the owner (not blocking):** Q7 says the player can turn the music off. The watch's own
media volume silences it today; a separate music switch would need a place (a phone setting sent in
`WatchPhoneSettings` is a wire change) and is not built.

**Waits for W5:** the Data Layer behind `PhoneLinkPort` (the outbox stays on the watch; Done says
"Saved on watch" until a phone app is known), acks and settings from the phone.

Checks on the final commit: `:wear:testDebugUnitTest` (JDK 21, screenshot verify mode, goldens
unchanged), `:wear:assembleDebug :wear:bundleRelease` (lint-vital passes), `npm test`,
`npx tsc --noEmit`, `node scripts/wear-copy.mjs --check`, `node scripts/wear-music.mjs --check`, and
the i18n `--check` scripts. No Swift changed, so `swift test` and the Apple builds were not rerun.

## 15. W4b record (2026-12-05, desk only)

The desk half of W4b on the Wear line `f49352f` (W4a). JVM and Robolectric tests only: no emulator
or device was started, nothing was installed, no MouthLife app was launched. AGP stays 8.13.0;
`compileSdk` and `targetSdk` stay 36.

**Versions pinned** (`android/wear/versions.gradle`). The newest stable release of each, read on
Google's Maven and the AndroidX release pages on 5 December 2026. Their AAR metadata asks for
`compileSdk` 35 / 34 and AGP 8.6.0 / 8.1.1 at most, so they build here on AGP 8.13 without AGP 9.

| Piece | Version |
| --- | --- |
| `androidx.wear.tiles:tiles` (`tiles-testing`: tests only; `tiles-renderer`: debug builds only, for the JVM captures) | 1.6.2 |
| `androidx.wear.protolayout:protolayout`, `protolayout-material3` (`protolayout-testing`: tests only) | 1.4.2 |
| `androidx.wear.watchface:watchface-complications-data-source` | 1.3.0 |

What they bring into the release runtime classpath besides themselves: the protolayout and tiles
proto, expression and material-core pieces, `watchface-complications` and
`watchface-complications-data`, and, through the complication library, `androidx.preference`
1.1.0 with `appcompat` 1.1.0, `recyclerview` 1.0.0 and the old `legacy-support-core-ui` set.
`concurrent-futures` moves from 1.1.0 to 1.3.0. No other version already in the build moved.
`tiles-renderer` is not in release (it is a debug dependency because its resources must be in the
app the JVM tests load). Nothing else in the Gradle files changed.

**What is built** (`android/wear/src/main/java/org/mouthlife/plaque/wear/shortcut/`):

- **The Tile** (`BrushTile`, `BrushTileService`): Material 3 for Wear tiles with the system's
  dynamic colours off, in the Ready face's colours: "MouthLife" as the title, the brush mark on its
  round panel (a picture, not a button), and one gold edge button with the word "Brush" in purple.
  Only the button can be tapped (§2); its TalkBack name is "Brush, MouthLife" in the coach
  language. Nothing on it changes with time, so it has no refresh timer (freshness 0).
- **The complication** (`BrushComplication`, `BrushComplicationService`): `SHORT_TEXT` (the word
  with the white mark), `SMALL_IMAGE` (the mark in colour, as an icon, with the white mark when
  dimmed) and `MONOCHROMATIC_IMAGE` (the white mark), each with the TalkBack name. Any other type
  gets no data. `UPDATE_PERIOD_SECONDS` is 0: it is asked again only when the language changes.
- **Language:** the coach language the phone chose (read-only from `settings.json`; an unreadable
  file is left alone), else the watch's own language as the coach picks it. The tile and
  complication pickers' names and previews use the watch's own language: `wear-copy` now also
  writes `res/values*/wear_copy.xml` (`shortcut_brush`, from the copy fixture's `watchWords`; no
  hand-written strings), and `--check` covers those files. `app_name` is marked not translatable.
  When the coach language changes, the app asks the system for a new Tile and new complication
  data (`ShortcutRefresh`).
- **The tap** opens `MainActivity` in the running package (a `wearqa` build opens itself), which
  shows Ready or the brush already under way. A tap never starts, ends or drops a brush; floss and
  rinse still start only on the wearer's tap on their Start card. The complication's tap is a
  "single top" intent, like the Ongoing Activity's. A Tile's launch cannot ask for that, so a second
  copy opened on top of a running app by the Tile (or then by the launcher) finishes at once and
  the copy below comes back (`ShortcutLaunch.handsOver`). A restored activity, or the only one in
  its task, never hands over. The debug diary notes "opened from the tile / complication".
- **Pictures:** `brush_mark` (the twin of the app's toothbrush icon: gold handle, white head),
  `brush_mark_mono` (white), `brush_mark_panel` (the mark on a dark round panel, drawn inside the
  picture so every renderer shows the same circle) and `tile_preview` for the tile picker. No star.

**Merged release manifest** (`processReleaseManifest`, checked against W0a's list in §13). Added:

- the two services, both exported and guarded by the system's binding permissions:
  `BrushTileService` (`com.google.android.wearable.permission.BIND_TILE_PROVIDER`, action
  `androidx.wear.tiles.action.BIND_TILE_PROVIDER`, `androidx.wear.tiles.PREVIEW`) and
  `BrushComplicationService` (`com.google.android.wearable.permission.BIND_COMPLICATION_PROVIDER`,
  action `ACTION_COMPLICATION_UPDATE_REQUEST`, `SUPPORTED_TYPES` = `SHORT_TEXT,SMALL_IMAGE,ICON`,
  `UPDATE_PERIOD_SECONDS` = 0); `ICON` is the manifest's name for `MONOCHROMATIC_IMAGE`;
- a `<queries>` intent for `androidx.wear.tiles.action.BIND_UPDATE_REQUESTER` (from `tiles`;
  package visibility, not a permission);
- an optional `uses-library` `com.google.android.wearable` (`required="false"`, from
  `watchface-complications-data`).

Permissions are unchanged: `VIBRATE` and `androidx.core`'s signature permission, in the release
and the debug manifests (`aapt2 dump badging` on the debug APK shows the same two). No new
dangerous permission.

**Tests** (`src/test/.../shortcut/`, 48 new; 215 in `:wear` with W4a's 167): copy against the
fixture and the picker's resource in each locale (`zh-rTW` reads Traditional, `zh-rMO` reads Hong
Kong); the Tile through `tiles-testing`'s client in every language, three screens and renderer
schemas 1.200 and 1.500 (one tappable element, its launch, its TalkBack name, the resource); every
complication type in every language; previews; the launch and the hand-over rule; the language
watcher; the manifest; and 23 captures in `src/test/screenshots` (`tile-*.png`, 22: English on
every screen, both font scales and both renderer schemas; each other language at the largest text
on the small round watch; Spanish on the old renderer; and `brush-marks.png`), all looked at.

**Notes from the desk:**

- "Cepillar" (Spanish, 8 characters) is the longest word; it fits the edge button at the largest
  text on the 192 dp watch on both renderer schemas.
- On the JVM, the renderer for the older schema draws the edge button with cut corners, not round
  ones; boxes' rounded corners are not drawn either (hence the panel inside the picture). This is
  how Robolectric draws, not the watch; the emulator half checks the real shape.
- The edge button's word does not grow with the font scale in the captures (the title does); the
  emulator half checks this against the system's own large-text setting.

**Waits for the emulator half:**

- the Tile and the complication on a Wear image in all ten locales, in the tile and complication
  pickers, and on a watch face's short-text, small-image and icon slots, dimmed too;
- a tap opening Ready (and the brush under way), and the hand-over with the app already open;
- the refresh after a coach-language change from the phone, and after a system locale change
  while no coach language has been sent;
- TalkBack reading "Brush, MouthLife" on the button and on each complication;
- the services are not `directBootAware`: before the first unlock after a restart the system may
  show nothing for them, which is expected.

## 16. W0b record (2026-12-05, emulators)

On the Wear line `7b84395` (W4b). Emulators only, headless and muted (`-no-window -no-audio
-no-boot-anim -no-snapshot`), on this Mac's SDK (emulator 37.3.10): `mouthlife-wear36-round`
(`system-images;android-36;android-wear-signed`, Wear OS 6, 454 px large round),
`mouthlife-wear30-round` (`android-30;android-wear`, Wear OS 3, 384 px small round) and the phone AVD
`Medium_Phone_API_37.0` (read-only). One watch and the phone at a time; all stopped at the end, no
snapshots kept. Only the `org.mouthlife.plaque.wearqa` debug build was installed (and uninstalled
after); no account was signed in, no terms accepted, nothing installed on a device. Battery set to
"unplugged" and a 15 s screen timeout, as on a watch. Evidence (screenshots, diaries, `dumpsys`,
logcat) is under `logs/w0b-measure/` in the lane's worktree on this Mac (not committed).

**1. Data Layer round trip: blocked, not done.** The phone image (Android 17, Google Play) has no
Wear OS companion app (`com.google.android.wearable.app` and `com.google.android.apps.wear.companion`
are absent, no account on the phone); the watch's Wearable service shows "0 connected out of 1",
no peer. The companion can only come from the Play Store, which needs a Google sign-in: not done,
as the rules say. So no pairing (`adb forward tcp:5601`), no spike code, and
`play-services-wearable` stays as pinned in W0a. W5 needs a phone with the companion app (a
signed-in emulator the owner sets up, or a real phone) for its round trip.

**2. Wrist-down, measured.** Each run: Start, 12 s in front, the sleep key (palm-cover) for 25 s,
wake, Home (the watch face) for 20 s with a notification posted, back through the launcher; plus a
60 s palm-cover, a whole brushing stage with 60 s of it palm-covered, the floss Start card left up,
the process killed mid-stage, and the touch-vibration setting off. (a) is the W4a build (activity in
front with `FLAG_KEEP_SCREEN_ON`, nothing else; on Wear OS 3, where the W4a build stops at launch
(below), this slice's build with the keep-alive swapped back to the provisional one, built only for
the measurement); (b) is the build in this slice.

| Criterion | (a) Wear OS 6 | (a) Wear OS 3 | (b) Wear OS 6 | (b) Wear OS 3 |
| --- | --- | --- | --- | --- |
| One cue per tick, palm-covered | yes (activity stays resumed in ambient; every tick gap 0.1 s) | **no: the activity stops, the brush pauses at once** | yes, gap 0.1 s throughout | yes, gap 0.1 s throughout (activity stopped, service holds it) |
| Leaving for the watch face / a notification | **pauses** (Resume) | **pauses** | keeps running: cues at their times, taps played (process state 4, foreground service) | keeps running, taps played |
| Taps with the app out of front | n/a (paused) | n/a | played, `usage: MEDIA` | played (filed as touch by Android 11, below) |
| Taps with "touch vibration" off | **dropped**: `ignored_for_settings`, `usage: TOUCH` | played (Android 11 does not gate them) | played, `usage: MEDIA` | played |
| Voice / music | music while in front (`AudioMix` wake lock) | until the pause | words spoken at 0:00, 0:30 (palm-covered) and 1:00 (at the watch face) by the installed offline voice (`GoogleTTSServiceImpl ... en-us-x-tpf-local`); music on (`AudioMix` held for the app throughout) | music on; no offline voice on this image, so silence, as designed |
| Palm-covered 60 s, then woken | n/a | n/a | with `POST_NOTIFICATIONS`: back in the brushing face; **without it: the system moved the brushing task to the back after 60 s** (`AmbientTaskStackManager: ... no-ongoing ... timeout ... Moving task to the back`), woke on the watch face | back in the brushing face (notifications allowed on Wear OS 3) |
| Ongoing Activity shown | needs `POST_NOTIFICATIONS` on Wear OS 4+ | yes | with `POST_NOTIFICATIONS`: the tooth on the watch face; without: the service's notice is blocked (`numBlocked=1`), system sees `no-ongoing` | yes |
| Floss Start card | waits | waits | waited 1:50 untouched; started only on its tap | waited 33 s; started only on its tap |
| Stage-end time | true | — | brushing ended at 120.0 s on the clock (diary) | same |
| Killed mid-stage | Resume | Resume | Resume; service not restarted (not sticky), no notice left | Resume (`am crash`); no service, no notice left |
| System timeout | — | — | `shortService` timeout (shortened to 20 s through `device_config`): "foreground service ended (timeout)", brush paused and kept | no system timeout before Android 14; the app's own 170 s guard applies |
| Wake locks | `SCREEN_BRIGHT` (the window flag) only | — | `MouthLife:brush` (partial) from Start to 2.5 s after the stage ends; released on the Start card and at Done (`dumpsys power` history) | same |
| Notification required | — | — | the foreground service's (the Ongoing Activity's own), channel `brushing`, low importance, silent | same |

Not shown by an emulator: the CPU never really sleeps there (other wake locks are always held), so
"(a) stalls in ambient on a real watch" is the platform's documented behaviour, not a measurement;
the wake lock in (b) is what keeps the ticks going on hardware. W7 checks it on a wrist.

**3. Chosen design: (b), a short foreground service** (`BrushRunService`,
`foregroundServiceType="shortService"`, not exported, not sticky), held through the existing
`WristDownKeepAlive` seam by `ForegroundServiceKeepAlive`. Why `shortService`: it needs no type
permission and no Play foreground-service declaration, and a brushing stage (2:00 at most, plus
"Done" fading for 2.5 s) fits its ~3 minutes; the other types do not fit truthfully (`health` is for
fitness and needs a sensor permission; `mediaPlayback` is untrue with the music off; `specialUse`
needs a Play declaration and review). What the system can do, and what the app does:

- each running stage gets its own hold: the runtime renews it when a stage starts while the last
  hold is fading (a Start card tapped at once, a new brush from Done) or is reached early (Floss
  from the brushing), so no hold carries from one stage into the next;
- the system's timeout (Android 14+), the service ending unasked, and the app's own 170 s guard
  (every version) each pause the brush once and checkpoint it (Resume); a refused start never
  claims to run, so leaving the app then pauses, as before;
- a partial wake lock (`MouthLife:brush`, its own 180 s limit) with the service; released at every
  pause, Start card and Done;
- the service's notification is the Ongoing Activity's (one notice, id 1); after the service goes it
  is posted again for a ritual still under way, or taken down;
- each start carries the hold's number, so the old service ending just after a renewal (seen on the
  Wear OS 6 emulator: an early Floss stops one service and starts the next in the same moment) never
  pauses the new hold; checked there, the floss ran on at the watch face.

**4. `POST_NOTIFICATIONS` vs the service's notification: both.** The service runs without the
permission (its notice is then hidden), so the brush, the taps and the voice never depend on it.
But on Wear OS 4 and later the Ongoing Activity is only shown with it, and without it the system
sends the brushing face to the back after a minute dimmed (measured above), which breaks the Q8
"screen on while running" intent for any palm-cover or wrist-down past a minute. So it is declared
and asked once, in context, at the first Start (or Resume) on Android 13+, by the system's own
dialog ("Allow MouthLife to send you notifications?", screenshot in the evidence); the brush begins
when it is answered, either way; never on a Start card, never asked again. **Owner check:** this is
the one runtime prompt the watch app shows; the alternative is no prompt and the face falling back
to the watch face after a minute dimmed.

**5. Taps: `VibrationAttributes.USAGE_MEDIA`.** Unmarked, the short taps were filed as touch
feedback (`usage: TOUCH`), which the Wear OS 6 "touch vibration" setting drops
(`ignored_for_settings`). Media vibrations play with it off and from the foreground service. On
Android 11 and 12 (`vibrate(effect, AudioAttributes)`, the only form) the system still files them as
touch, but there touch vibrations are not gated by that setting and played (measured on Wear OS 3).

**Permissions now** (merged debug and release manifests): `VIBRATE`, `FOREGROUND_SERVICE`,
`WAKE_LOCK` (normal), `POST_NOTIFICATIONS` (runtime, the only one) and `androidx.core`'s signature
permission. `android:check-wear-bundle` (W8) should accept exactly these and the one
`shortService` service.

**Found and fixed on the Wear OS 3 emulator (from W4a):** the app stopped at launch on Wear OS 3
(`NoClassDefFoundError: com.google.wear.services.ambient.AmbientComponentState`): Wear Compose
foundation 1.6.2's `rememberAmbientModeManager` needs the watch's `wear-sdk` library, which Wear OS 3
lacks. The faces now use it only where that class is there (`AmbientSupport`); elsewhere the system
draws its own dimmed screen and the brush runs on through the service. Wear OS 4 and 5 were not
measured (no images here); the same check covers them.

**Emulator setup notes:** the Wear OS 3 image's setup wizard stayed on its "status" spinner for over
3 minutes; the scratch AVD was marked set up (`user_setup_complete`, `device_provisioned`, the
wizard disabled): no account, no terms. The AVDs are left in place, small and reusable.

**Tests** (`:wear`, desk): `ForegroundKeepAliveTest` (8), `WristDownAndroidTest` (10: the service
in the foreground with the Ongoing notice and the wake lock, its timeout, a stale start, the
notice without permission, media taps on API 36 and 30, the permission list, the host's design),
`NoticePermissionTest` (4), `AmbientSupportTest` (3), and four new runtime tests for the per-stage
hold (one W4a test renamed: a new brush from Done is now held anew, without a gap, instead of
carrying the old hold). Red runs logged before the code (`logs/w0b-red-run*.log`).
`tests/wearModule.test.ts` pins the manifest's permission list and the one `shortService` service.
Release lint asks for `androidx.fragment` 1.3.0+ before the ActivityResult API (the complication
library brings 1.1.0); `MainActivity` is a `ComponentActivity` with no fragment, so that one check
is suppressed on the one property rather than moving a dependency.

**Still open:** the Data Layer round trip (W5, needs the companion app); the physical wrist (W7),
including the CPU sleeping in ambient, real haptics and the speaker; Q7's music switch.

## 17. W4e record (2026-12-05, emulators)

The emulator halves of W4 and W4b, on the Wear line `c5ac24d` (W0b). Emulators only, headless and
muted (`-no-window -no-audio -no-boot-anim`), one at a time: `mouthlife-wear36-round` (Wear OS 6,
454 px) for everything, then `mouthlife-wear30-round` (Wear OS 3, 384 px) for one ritual. Only the
`org.mouthlife.plaque.wearqa` debug build was installed, plus a scratch "music app" (a tone player
that asks for the audio focus as a music player does, built from the SDK, uninstalled after). No
account, no terms, nothing on a device. Both stopped at the end, no snapshots, emulator settings put
back (language, text size, TalkBack, battery, screen timeout). Evidence (screenshots, diaries,
`dumpsys`, logcat, timelines) is under `logs/w4e/` in the lane's worktree on this Mac (not committed).

**Debug-only aids added for this (no release change):** the diary now names each spoken word and its
voice, or why the watch stayed silent, with the offline voices it has
(`voice ja: silent, no installed voice (offline: en-US)`); each audio-focus change
(`audio focus taken for a while` / `taken for good` / `given back`); and each ambient switch
(`ambient: dimmed` / `interactive`). A debug-only receiver (`src/debug`, exported but guarded by
`android.permission.DUMP`, so only `adb shell` can send it) stands in for the phone's settings until
W5: `am broadcast -a org.mouthlife.plaque.wear.qa.PHONE_SETTINGS --es lang ja` (and `rinse`,
`rinseSec`, `voice`) goes through `WatchRuntime.received` with the next revision, as a Data Layer
message would. The release manifest and its permission list are unchanged.

### W4: the ritual (Wear OS 6)

| Check | Result |
| --- | --- |
| One cue per tick | Every cue in the diary at its time, gap 0.1 s throughout: brushing (surface at 10/20 s, countdown 3-2-1, quadrant at 30/60/90 s), floss, rinse; brushing ended at 120.09 s on the clock. Through a palm-cover (sleep key), the watch face for 20 s with a notification posted, and back through the launcher. |
| §3.2 criteria with the W0b design | Met: the foreground service held each running stage (`keep-alive begin (FOREGROUND_SERVICE)` per stage); the brush ran on at the watch face and palm-covered; the floss card waited 1:26 untouched and the rinse card 31 s, each starting only on its tap (the owner's rule); Done said "Saved on watch". `POST_NOTIFICATIONS` asked once at the first Start, allowed. |
| Ambient | A real transition: palm-covered, the system went to `Dozing` and logged the ambient task, the diary says `ambient: dimmed`, and the face turned to the outlined still drawing, redrawn each second (screenshots); woken, `ambient: interactive` and the full face. |
| Voice, ten languages | The image has one offline voice, `en-us-x-tpf-local` (en-US). English: each word spoken with it (`voice en: "Brush" with en-us-x-tpf-local (en-US)`). es, fr, ja, zh-Hans, zh-Hant, zh-HK, ko, pt, de: silent, `no installed voice (offline: en-US)`; no download, no error, no English stand-in, and the faces show the words in their language (ja 外側). As designed: the watch speaks only with an installed voice of the coach's language. |
| Audio focus with music | The scratch music app playing: Start takes the focus (`GAIN_TRANSIENT`) and the music app pauses (`LOSS_TRANSIENT`). The music app asking for the focus again mid-brush takes it from the songs for good (`AUDIOFOCUS_LOSS`, `audio focus taken for good`): the song pauses and that stage stays quiet after the music app stops. The floss Start plays the floss song again (player started, focus held). With `GAIN_TRANSIENT`, the wearer's own music is paused while a stage plays and is given the focus back at each card and at Done (by design; the owner may prefer ducking, see below). |
| Ongoing Activity | While running: the tooth on the watch face and the service's notice in `dumpsys notification`; none at Done. |
| Screen kept on only while running | `FLAG_KEEP_SCREEN_ON` on the window in brushing, palm-covered, floss and rinse; not on Ready, the Start cards, Done or the Resume screen. |
| Checkpoint and Resume after force-stop | `am force-stop` at ~40 s of brushing (checkpoint at 35.7 s): relaunched on Resume, resumed at 35.6 s. At ~15 s of floss: resumed at ~10 s (the last checkpoint). No service and no notice left after the force-stop. The outbox holds the brush (brushed 120, floss timed, upper-case session id). |

**Found and fixed (tests first): another app's music silenced every later stage.** The focus change
`AUDIOFOCUS_LOSS` (another app's music taking the audio for good) was treated like a call: the songs
waited for the audio to be given back, which a permanent loss never does, so no song played again
until the app restarted (the next stages and the next brushes stayed silent). Now a permanent loss
quiets only the stage it came in; the wearer's next step (a Start card, a Resume, a new brush, the next
stage) plays again; a call, the assistant or an alarm still holds every song until it gives the audio
back. Red run before the code (`logs/w4e-red-run-music-focus*.log`: the stage after the loss stayed
silent), then green; checked again on the emulator (above). Tests: `WatchMusicTest` +4
(`anotherAppsMusicKeepsThisStageQuietAndTheNextStagePlaysAgain`, `afterAPermanentLossAResumePlaysAgain`,
`aCallStillHoldsEveryStageQuietUntilItGivesTheAudioBack`,
`theSystemsFocusChangesMapToTheirKindOfInterruption`), `WatchVoiceTest` +1 (the diary line),
`QaPhoneSettingsTest` (3, debug unit tests: the language change keeps the rest and raises the
revision; "none" clears it and an unknown code is refused; the receiver is guarded by `DUMP`).

### W4: one ritual on Wear OS 3

Full ritual, same build: one cue per tick, gap 0.1 s throughout; brushing ended at 120.09 s; the brush
ran on at the watch face (tooth shown) and palm-covered; floss ran on palm-covered and woke back on the
floss face; the floss card waited 0:49 and the rinse card 2:30 untouched (a scripted tap landed on the
system's dimmed screen, which the first tap only wakes), each starting only on its tap; Done said
"Saved on watch"; no service and no notice after Done. No notification prompt (Android 11).
`FLAG_KEEP_SCREEN_ON` only in brushing, floss and rinse. The Wear OS 3 image has no speech engine at
all, so every word is `voice en: silent, engine not ready`: silence, never an error. On Wear OS 3 the
system draws its own dimmed screen (blurred app and clock; the app's ambient face needs the newer
`wear-sdk`, W0b). With the emulator on charge a wake shows the charging clock instead of the app;
unplugged, the app.

### W4b: Tile and complication (Wear OS 6)

| Check | Result |
| --- | --- |
| Pickers, ten locales | Each system language (en-US, es-ES, fr-FR, ja-JP, zh-CN, zh-TW, zh-HK, ko-KR, pt-BR, de-DE): the complication picker lists "‹word›, MouthLife", the Tile picker "‹word›", in that language. |
| Watch face slots, dimmed too | On the face's three round slots and the top slot: short text, small image and monochrome icon, interactive and dimmed, in all ten. In ambient the small image keeps its colours on this face (the face's choice; low-bit ambient is off on the emulator); the icon is tinted by the face. |
| The Tile, ten locales | The Tile shows the word on the edge button with `content-desc` "‹word›, MouthLife", in all ten. |
| A tap opens Ready | Tile button and complication: Ready (`opened from the tile` / `opened from the complication` in the diary). |
| Hand-over with the app open | Tile tap during a brush: the same activity record, one task, the brush runs on. From the launcher over it: the same record. Complication during a brush after the app was closed with Back: a new task showing the brush still running (1:25, 2/4). |
| Refresh after a coach-language change | Coach language ja sent (QA receiver) on a French watch: Tile and complication both switch to ja; with a coach language set, a system language change keeps it; `lang none` falls back to the system language. |
| Refresh after a system locale change | Both follow by themselves (the system asks the Tile and complications again): no receiver needed. |
| TalkBack | TalkBack's own node tree (its diagnosis log) has the Tile's edge button as a focusable `Button` "Brush, MouthLife" and each of the four face slots as a focusable, clickable node "Brush, MouthLife"; arriving on the Tile it announces "Brush" and reads the title "MouthLife". Focus by touch could not be driven: on this image `adb`'s injected touches and swipes bypass TalkBack's touch exploration (a tap activates, a swipe pages), so hearing "Brush, MouthLife, button" from a finger is left to W7. TalkBack's first-run tutorial and its phone-permission prompt were dismissed with Back (never Allow); diagnosis mode was turned off again. |
| Large text | On the real tile renderer at the system's largest text (`font_scale` 1.24): "Brush" on the edge button grows from 101 × 30 px to 116 × 34 px of ink (+13–15 %), the title from 126 to 160 px (+27 %). It grows, so no fix and no golden changed. (JVM captures do not show it: Robolectric's tile renderer ignores the system scale.) |

**Open, for the owner (copy):** in the Numérique face's short-text slot, Spanish "Cepillar" and
Portuguese "Escovar" are cut ("CEPILL…", "ESCOV…"); the other eight fit. A shorter word goes through
the Swift copy source and translation review (`wear-copy`), not changed here.

**Checks on the final commit:** see the lane report: `:wear:testDebugUnitTest` (JDK 21, screenshot
verify mode, goldens unchanged), `:wear:assembleDebug :wear:bundleRelease`, `npm test`,
`npx tsc --noEmit`, `node scripts/wear-copy.mjs --check`, `node scripts/wear-music.mjs --check`, and
the i18n `--check` scripts. No Swift changed, so `swift test` and the Apple builds were not rerun.

**Still open:** the Data Layer round trip (W5); the physical wrist (W7): the CPU sleeping in ambient,
real haptics and speaker, TalkBack by finger, a watch with more offline voices; Q7's music switch;
whether the wearer's own music should be ducked rather than paused during a stage (owner).

## 18. W5a record (2026-12-05, desk only)

The desk half of W5, on the Wear line `32be0b7`. No emulator, no device, no `adb`: JVM unit tests
(JDK 21), Vitest and source checks only. No Swift changed. No version number changed (Apple build
16 and Android `versionCode 6` are in review).

**The phone's native side (`android/app`, package `org.mouthlife.plaque.watch`, Java).**

- `WatchJournal`: the Java twin of the TypeScript reference journal (`FakeJournal`,
  `tests/helpers/watchWorld.ts`). Header: `eraseId`, `seenEraseIds` (newest 64, root first),
  `cutoffMs` (only ever grows), the append counter, the journal-wide `seq` counter, the kept-copy
  token bindings. Entries as §3.4 item 1: received, answered, terminal (`T`) and unresolved
  terminal (`Tu`); retired 30 days after `receivedAtSec` (never one dated in the future, never a
  received or unresolved one) or as the oldest answered entry beyond 200. Every change writes the
  whole file to `journal.json.tmp`, syncs it, renames it over `journal.json` (`Os.rename`) and
  syncs the directory (`Os.open` read-only + `Os.fsync`), W0a's calls for `minSdk 24`; the state in
  memory changes only after the file has. An unreadable or wrong-shaped file stops every call
  (`Unreadable`), appends nothing, retires nothing, deletes no ack, and is never overwritten as
  empty. It lives in the app's no-backup files.
- `WatchSync`: one serial queue for every Data Layer put and delete. A put carries no values: it
  reads the journal's answer and `seq` when it runs (N16). Reconcile = every `/mouthlife/brush/*`
  (appended if new; an answered id's `seq` raised, once per pass), retirement, then this phone's own
  acks both ways (missing or older put again, one with no entry deleted). A failed read changes
  nothing; a failed put is mended by the next reconcile. Settings: one item, latest wins, revision
  `max(last + 1, floor(now))` kept in the app's preferences (never lowered by an erase); a failed put
  goes again at the next reconcile.
- `WatchBridge`: one JSON string each way across Capacitor (`MiniJson`, a strict reader and an exact
  writer, so every conversion runs on the desk without `org.json`); malformed arguments are refused
  before anything changes.
- `MouthLifePlugin`: `watchJournal`, `watchAnswered`, `watchErased`, `watchBindCapture`,
  `watchPushSettings` (each `{json}` → `{json}`), the `watchRecords` event; reconcile at load and
  on each return to the front.
- `WatchListenerService` (`WearableListenerService`): `DATA_CHANGED` for `wear://*/mouthlife/brush/`
  (validated and appended, nothing paid) and `CAPABILITY_CHANGED` for `mouthlife_watch` (the whole
  reconcile). `PlayDataLayer` is the play-services side (blocking `Tasks.await` with a 15 s timeout,
  urgent puts, deletes only of this phone's items by its node id). `play-services-wearable 20.0.1`
  comes into `:app` at `:wear`'s pin (`variables.gradle`; a source check keeps the two equal). The
  phone advertises `mouthlife_phone` (`res/values/wear.xml`).
- **Merged phone release manifest, base `32be0b7` → this slice** (`processReleaseMainManifest`):
  added the `WatchListenerService` with its two intent filters, and, from `play-services-base` and
  `play-services-basement`, `com.google.android.gms.common.api.GoogleApiActivity`
  (`exported="false"`) and the `com.google.android.gms.version` meta-data. No permission added:
  the list is still `VIBRATE` (INTERNET removed) and the platform's own
  `DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION`, as at the base.

**The watch (`android/wear`, package `link`, Kotlin).** `DataLayerPhoneLink` reconciles at the
runtime's start, at every outbox flush (a finished brush, a return to the front, a phone change)
and on each `/mouthlife/` item or phone-capability change while the runtime lives: the phone's
settings by revision (an unchanged revision is not handed on again), its answers by session id and
only under their own path (the last result saved, then the outbox record retired, then the brush
item deleted: the order of state table steps 7 and 8), this watch's brush items with no outbox
record deleted (N17), every record with no item put. Only another node's acks and settings are
read; only this watch's brush items are deleted. A failed read or put is tried again at the next
reconcile; a reconcile asked for while one runs runs once more after it, never in a loop. The
runtime now tells the three phone cases of §3.1 apart (`PhoneReach`: Ready's "install on your
phone" case is reachable), and an answer for a brush it no longer holds touches only the last
result (W1, N11, N13). `PlayWatchDataLayer` is the play-services side; the watch advertises
`mouthlife_watch` (a resource, no manifest change). `NoPhoneLink` is gone. The debug-only shell
receiver (`src/debug`, guarded by `DUMP`) stays for a watch emulator on its own; on a paired run
nothing should be sent from it, since its clock-based revision could make the phone's next push look
older. Floss and rinse still start only on a tap on their Start card.

**The page (TypeScript).** `nativeWatchJournal()` returns a port on the Android app only, and only
when Capacitor's plugin headers list the four journal methods, so the web, iOS and an older Android
shell keep W2a's journal-less path unchanged. Replies are checked; a snapshot of the wrong shape is
a journal that does not read. `startWatchLink` registers the `watchRecords` listener before the
settlement's first snapshot, drains on each event and each return, and with the journal keeps the
watch's settings in step (rinse, its length, coach language, voice): at start, on return, on a
pacer setting or coach-language change and on each screen change, once per change, again after a
failure. With the journal, Erase Save runs through `WatchSettlement.erase` (the journal takes the
boundary, then `eraseBackToFirstLaunch` with its identity), and Home shows the fresh start after it.

**Shared fixtures.** `tests/fixtures/watchJournal.json`: 25 journal scripts (append, answer,
redelivery, journal-wide `seq`, the erase boundary with and without `upToN`, cutoff never back, the
seen list's bound, capture binding, retirement by age and count, N15, N16 a/b, N18, own acks, an
unreadable journal (G3), …), each with its expected header, entries, ack items and counts. Vitest
replays them against `FakeJournal`, JUnit against the real Java journal on a temporary directory and
the fake Data Layer; both check that every journal-spec row of `watchSettlement.json`
(G15, G16, M4, N15, N16, N18) is named by a script. The Java wire code also replays the Swift codec
vectors of `watchRitual.json`; the watch's link test checks the watch-spec rows (N17, W1).

**Tests first.** Red runs before the code: `logs/w5a-red-run-app.log` (`:app` tests did not
compile), `logs/w5a-red-run-wear.log` (`:wear` link test did not compile), `logs/w5a-red-run-ts.log`
(9 failed, 27 passed across the three new TypeScript files). New tests: Vitest
`watchJournal.test.ts` 26, `nativeWatchJournal.test.ts` 9, `watchLink.test.ts` 5, `eraseSave` +1,
`wearModule` +4; JUnit `:app` 28 (`WatchJournalFixtureTest`, `WatchJournalFileTest` with the durable
step order, a failed write, an unreadable file, a leftover temporary file, exact doubles and 60
concurrent appends and answers from a "service" and a "plugin" thread; `WatchSyncTest`,
`WatchBridgeTest`, `WatchWireFixtureTest`, `MiniJsonTest`); Kotlin `PhoneLinkTest` 13.

**Checks on the final commit:** see the lane report: `:wear:testDebugUnitTest :wear:assembleDebug
:wear:bundleRelease :app:testDebugUnitTest :app:assembleDebug` (JDK 21, screenshot verify mode,
`lintVitalRelease`), the phone release guard (`npm run build:test`, `android:sync:test`,
`bundleRelease -PmouthlifeWebBuild=test`, `android:check-bundle --test --min-version-code 5`),
`npm test`, `npx tsc --noEmit`, `npm test --prefix windows`, `wear-copy` and `wear-music --check`,
and the i18n `--check` scripts. No Swift changed, so `swift test` and the Apple builds were not run.

**What waits for the paired run (the companion-app blocker of §16 item 1).** The phone image has no
Wear OS companion app, which only Play can install and which needs a Google sign-in (not done, as
the rules say). Until the owner sets up a signed-in phone emulator or a real phone, these are not
proven: that Play services routes the items between the two `wearqa` builds at all (same
applicationId and signing key), that `WatchListenerService` is woken with the app closed, and that
`mouthlife_phone` / `mouthlife_watch` are seen by the other side; §6.4's instrumented test (a record
delivered with the activity dead is in the journal on the next launch); and all of §6.5: a ritual
paid on Done, "Sending to phone" then paid once when the phone app opens, the phone killed before
the journal write (found by enumeration), a missed ack found by the watch's enumeration, the last
result after a cold watch restart, the phone's settings reaching the watch, and the erase cases end
to end. W6 then runs §6.5 and §6.6 in full.

## 19. W5b record (2026-12-05, paired emulators)

The paired half of W5, on the Wear line `f2266b1` (W5a merged). Emulators only, muted
(`-no-audio`): the owner's signed-in phone emulator `Medium_Phone_API_37.0` (`emulator-5556`,
Android 17, with the Pixel Watch app) paired in Device Manager with `mouthlife-wear36-round`
(`emulator-5554`, Wear OS 6, 454 px) for everything and with `Wear_OS_Small_Round`
(`emulator-5558`, Wear OS 7, 384 px) for one ritual at the end; one watch running per scenario.
Only the `org.mouthlife.plaque.wearqa` debug builds of both modules were installed (same
applicationId, same debug key, so Play services routes between them), and uninstalled at the end.
No account touched, no terms or consent answered, nothing on a physical device, no pairing change,
no wipe. Watch settings changed during the cut-off scenario (airplane mode, Wi-Fi, Bluetooth, auto
Wi-Fi) were put back. Evidence is under `logs/w5b/` in the lane's worktree on this Mac (not
committed); file names are given in brackets.

**Debug-only aids added (no release change):** the watch diary now names what the link read and
wrote (`link: phone app|no_app|unreachable`, `link: settings rev … lang … from the phone`,
`link: answer <id> seq <n> ions <n>`, `link: brush item <id> put|deleted`, `link: items not read`;
`FileDiary` writes nothing in release builds), and the phone, when the app is debuggable, logs the
queue's work under the `MouthLifeWatch` tag (`brush items: N read, M appended (<thread>)`,
`settings put, rev …`, `ack put <id> seq <n> ions <n>`, `ack deleted <id>`). `PhoneLinkTest` +1
(`theDebugDiaryNamesWhatTheLinkReadAndWrote`).

### Transport

| Check | Result |
| --- | --- |
| Capabilities | Phone: `mouthlife_phone` on its own node and `mouthlife_watch` on the Wear OS 6 node; watch: the reverse (`wearable-emulator-555{4,6}-after-install.txt`). The Wear OS 7 node shows `mouthlife_watch` too (`wearable-emulator-5556-wearos7.txt`). |
| Full ritual, phone app open (§6.5 first case) | Brush, floss and rinse, each card started only by its tap. The record was in the journal 0.45 s after the watch's `at`; paid 100 ions with a stamp; the ack came back and Done said "+100 F⁻ ★ All clean!"; the outbox emptied and the brush item was deleted; Ready then shows the last brush (`01`–`09`, `ritual1-*`, `items-after-ritual1.txt`, `phone-save-after-ritual1.json`). |
| Listener woken with the phone app dead | Phone app force-stopped: Play services started the process for the bound `WatchListenerService` and it appended the record 0.3 s after the put; nothing paid without the page; the watch's Done said "Good try! Sending to phone" (`11-…`). The next launch (the §6.4 paired case below) paid it once and the watch applied the answer and deleted the item. |
| Phone without the app | Phone app uninstalled: the watch's diary says `link: phone no_app` and Ready shows the install case (`12-…`). |
| §6.4 instrumented test | `WatchDeliveryInstrumentedTest` (`:app:connectedDebugAndroidTest -PmouthlifeQaId=wearqa`, `ANDROID_SERIAL=emulator-5556`): a record delivered through the listener's own entry with no activity is in the journal file as `received` (record kept, nothing paid), and the next launch's page answers it; a second case takes a brush the paired watch put while the app was stopped (its id as an instrumentation argument) and is skipped without one. Paired run with a real watch brush: 1/1 passed (`instrumented-paired-run1*`). Full run: 3 tests, 0 failures, 1 skipped (the paired case without its argument) (`instrumented-all-run2.*`). |

**Found and fixed (test first): `ExampleInstrumentedTest` failed under any QA id.** It expected the
package to be exactly `org.mouthlife.plaque`; under `wearqa` it is `org.mouthlife.plaque.wearqa`.
Red run `logs/w5b-red-run-instrumented.log` (3 tests, 1 failure, 1 skipped); it now checks the
package against `BuildConfig.APPLICATION_ID` and the QA-id pattern. Test-only; no app code changed.

### §6.5 on the paired emulators

| Case | Result |
| --- | --- |
| F: phone killed before the journal write | A kill loop killed the listener process before it appended; Play services sent no redelivery in 75 s. At the next app launch the queue's enumeration found the item (`1 read, 1 appended (MouthLifeWatchQueue)`), paid 5 once and acked; a late stale event then only raised `seq` (no second payment) (`F-*`, `15-…`). |
| G: missed ack found by the watch | Watch app stopped while the phone paid: at the watch's cold start its enumeration applied the ack, retired the outbox record and deleted the item (`G-watch-items-*`, `21-`, `22-…`). |
| H: last result after a cold restart | Another cold restart: Ready shows the last brush, "前回の歯磨き: +5 フッ素イオン" (`23-…`). Old acks replayed at each start leave the last result alone. |
| C: settings reach the watch | From the phone's own screens: coach language ja, rinse off, voice off all arrived (watch `settings.json`, diary `settings rev … lang ja`); Ready in Japanese without the rinse step; a brush with voice off spoke nothing (`16`–`20-…`). |
| K: watch cut off, then reconnected | A brush finished while the link was down was kept in the outbox; after the watch was restarted and the link came back it was delivered and paid once; the watch's next start retired it (`24-`, `25-`, `K-*`). |
| I: the erase cases | Brush `DE2136FD` finished while the watch was cut off; Erase Save on the phone (the erase confirmation, then the second tap; `27`–`29-…`): new erase id, `cutoffMs` and `upToN` 3; the journal's entries became terminal with their answers carried over. On reconnect the old brush got a zero answer and nothing was paid; the watch shows "前回の歯磨き: 送信しました" (`30-…`). The first brush after the erase paid 5 (`31-…`). The settings revision after the erase is higher and was taken by the watch. (`I-*`) |
| L: resend and duplicate delivery | Two paid ids (one before the erase, one after) put back into the watch's outbox: the watch retired both from the phone's kept acks without a put; nothing paid again (`L-*`). Duplicate deliveries seen in F and K appended nothing and only raised `seq`. |
| M: kill mid-transfer | Watch killed on Done: the outbox survived, nothing was put; the next start put it. Phone killed 0.8, 1.5, 2.2 and 3.0 s into the launch that settles it: no answer at 0.8 and 1.5 s; at 2.2 s the journal answered (`seq` 8) but that launch's page write was lost; at 3.0 s the page settled it again against the save that had no payment and sent the corrected answer (`seq` 9). Final save: paid exactly once; the watch got `seq` 8 then 9; items converged to the acks and one settings item, no brush items (`M-*`, `32-…`). |
| O: phone with no watch | Wear OS 6 watch stopped (the phone's `dumpsys` still lists it as a paired, unconnected node): cold launch 999 ms, two resumes 118 and 175 ms, no ANR, no crash, no skipped frames for the app, reconciles return at once (`O-*`). |
| N: Wear OS 7 | `emulator-5558` (Android 17, 384 px): the build installs and runs; both capabilities seen, "2 connected out of 2". At its first Start the notification prompt appeared (declined; the brush started after it: `notifications not allowed`). A 45 s brush: delivered to the phone 0.16 s after the put, answered and the item deleted 0.37 s after the put; Done "お疲れさま！ 送信しました" (`33`–`35-…`, `N-*`). It was answered with zero, correctly: this emulator's clock ran 85 minutes behind the phone (auto time on, user build, not settable), so the brush was dated before the erase cut-off of case I (`N-wearos7-clock-and-cutoff.txt`). |

**The emulator link and its radios (why "cut off" is approximate here).** The watch emulators reach
the phone over the emulator network (an `adb forward` on the phone emulator to Play services' port),
not Bluetooth. Airplane mode, Wi-Fi off and Bluetooth off on the watch did not report a disconnect;
they took the watch's `eth0` down and left Play services' TCP connection stalled until it timed out
(about 15 minutes), and after a boot Wear's automatic Wi-Fi brings `wlan0` up about 40 s in and takes
`eth0` down, stalling it again until Play services reconnects over `wlan0`. So "cut off" on these
emulators means a stalled or stopped watch, and the hour-long cut-off and a radio-only cut-off are
left for W6 (§6.6 a, as far as emulators allow) and W7 (a real watch). After recovery the link stayed
up for the rest of the run.

**Observations, not defects (for review):**

- The phone puts the settings item on every page start and every screen change that pushes
  settings, even when nothing changed (a higher revision each time); the watch ignores an unchanged
  revision's content but takes the new revision. Harmless, a little Data Layer traffic.
- After a reconnect the same ack was put three times in a row (once per reconcile trigger: the
  capability change, the event and the page's drain); the watch applied it once.
- The brush-date test of the erase compares the watch's clock with the phone's cut-off (§3.4); a
  watch whose clock is far behind gets a zero for a brush made after an erase (case N). Real watches
  take their time from the phone, so this only shows on an emulator with a stale clock.

**Checks on the final commit:** see the lane report: `:wear:testDebugUnitTest :wear:assembleDebug
:wear:bundleRelease :app:testDebugUnitTest :app:assembleDebug` (JDK 21), the phone release guard
(`npm run build:test`, `android:sync:test`, `bundleRelease -PmouthlifeWebBuild=test`,
`android:check-bundle --test --min-version-code 5`), `npm test`, `npx tsc --noEmit`,
`npm test --prefix windows`, `wear-copy` and `wear-music --check`, and the i18n `--check` scripts.
No Swift changed, so `swift test` and the Apple builds were not run.

**Evidence index (`logs/w5b/`):** builds and identity (`build-wearqa-*.log`, `apk-identity.log`,
`web-build-sync.log`); capabilities (`wearable-*.txt`); ritual 1 (`01`–`10-*.png`, `ritual1-*`,
`items-after-ritual1.txt`, `phone-save-after-ritual1.json`); listener and no-app (`11`–`14-*.png`);
§6.4 (`instrumented-*`, `../w5b-red-run-instrumented.*`); F (`F-*`, `15-*.png`); C (`16`–`20-*.png`);
G and H (`G-*`, `21`–`23-*.png`); K (`K-*`, `24`, `25-*.png`); I (`I-*`, `26`–`31-*.png`); L (`L-*`);
M (`M-*`, `32-*.png`); O (`O-*`); N (`N-*`, `33`–`35-*.png`); the Wear OS 6 diary for the whole run
(`watch-diary-wearos6-final.txt`).

**Still open:** §6.6 (b) unpair and re-pair and the hour-long cut-off (W6); a cut-off by a real
watch's radios and the rest of §6.7 (W7).

## 20. W6 record (2026-12-05, paired emulators)

Emulator QA on the Wear line `d5d75c5` (W5b merged). Emulators only, muted (`-no-audio`): the
owner's signed-in phone emulator `Medium_Phone_API_37.0` (`emulator-5556`, Pixel Watch app,
paired) with `mouthlife-wear36-round` (`emulator-5554`, Wear OS 6, 454 px) for everything, and
`Wear_OS_Small_Round` (`emulator-5558`, Wear OS 7, 384 px) for the largest text at the end; one
watch running at a time. Only the `org.mouthlife.plaque.wearqa` debug builds were installed, and
uninstalled at the end. No account touched, no terms or consent answered (the watch's notification
prompt and TalkBack's phone-access prompts were declined, as in W5b), nothing on a physical device,
no pairing change, no wipe. Every setting changed was put back (the run log's cleanup entry).
Evidence is under `logs/w6/` in the lane's worktree on this Mac (not committed); `run-log.md` there
is the full log, file names are given in brackets.

### §6.5 in full

| Case | Result |
| --- | --- |
| Full ritual, phone app open | Brush, floss and rinse, each card started only by its tap; journal append, ack and the watch's Done "+100 F⁻ ★ All clean!" within a second; paid once (`A-*`). |
| Phone app closed → "Sending to phone" → open the phone | The listener appended the record with the page dead; nothing paid until the app opened, then paid 5 once; the watch applied the answer: "Good try! +5 F⁻ Sent" (`B-*`). |
| Phone killed before the journal write | A loop force-stopped the phone package 10,910 times over 80 s around the watch's put; journal unchanged, no redelivery. At the next launch the queue's enumeration found the item and paid it once; a late duplicate only raised `seq` (`C-*`). |
| Missed ack found by enumeration | Watch app stopped right after its put; the phone paid while it was dead; at the watch's cold start its enumeration applied the ack, retired the outbox record and deleted the item; older acks replayed left the last result alone (`D-*`, run log 1d). |
| Cold restart after Done | Ready shows the last brush from `last-result.json` (`D-02`); an emulator reboot after the hour's cut-off too (`H-10`). |
| Settings: rinse off, language, voice off | Each from the phone's own screens reached the watch in under a second (rinse off: Ready without the rinse step; 日本語; voice off: a brush spoke nothing). The voice switch is pushed at the next screen change, as W5a defines (`S-*`). |
| The erase cases | A brush kept on the cut-off watch across an Erase Save got a zero answer on reconnect, nothing paid; the first brush after the erase was paid 5; two paid ids resent (one from before the erase, one after) were retired from the phone's kept acks with no put, nothing paid again (`E-*`). Erase Save with no watch connected (`P1-*`) and with one connected (`P2-*`) both took the new identity. |

### §6.6 (a): every path cut

- **The cut.** Removing the phone's forward (`adb forward --remove tcp:5601`) drops both sides to "0
  connected" within 4 s, but a brush made then still reached the phone in about a second through the
  watch's cloud route (Play services: phone at 2 hops, best route cloud, end-to-end encrypted): the
  plan's "Bluetooth off alone can leave a relay through Google" (`cut1-*`). The real cut is the forward
  removed **plus** the watch in airplane mode with Bluetooth off: no interface up, "Network
  unreachable" (`cut2-radios.txt`).
- **The hour.** Three rituals finished while cut (14:17–14:44), kept in the outbox; the journal
  untouched. At 15:20:30, an hour after the ritual's Done, the watch was rebooted with its radios
  still off: the outbox held all three, no link. Radios back at 15:21:29: the items reached the
  phone within 3 s and were paid once each on **5 December**, the brush day (21A3F7E5 100 ★, 88468B05
  0, 96F5ECC0 0; ions 115 → 215; the day's slots full 2, tips 3); the watch applied all three answers,
  emptied its outbox and deleted the items (`cut2-*`, `H-10`, `link-wait-2.txt`).
- **The reverse.** Phone app stopped, a watch ritual put, the watch shut down, then the phone app
  opened: paid and acked with the watch off; the watch applied the answer after its boot (`R-*`).
- **"0 connected"** for the forward cut on both sides, held a minute (`cut1-proof.txt`); for the
  full cut through the reboot (`cut2-after-reboot.txt`, `E-cut.txt`).

### TalkBack (§7), Wear OS 6

From TalkBack's own diagnosis log, with touches sent through the emulator console (taken as a
finger): Ready, the Floss and Rinse cards (titles as headings, "Start, Floss. Button"), the
controls, Done and the brushing cues ("Top right, outside. 1 / 4" in Japanese, polite announcements,
never focus moves; the 3-2-1 never read) all as §7 asks (`TB-*`, `TB-talkback-log.txt`).

**Found and fixed (test first): TalkBack read the running clock every second.** After the double tap
on Start, TalkBack restored its focus to the clock and re-read each change ("1:43", "1:42", …) over
the voice coach for the whole brush, floss and rinse; Apple's VoiceOver does not re-read a changed
label, TalkBack re-reads the focused node. Red: `FaceSemanticsTest.aRunningSecondChangesNothingTalkBackHears`
(`red-timer-semantics.log`). Fix: the clock is in TalkBack's tree only while it stands still (paused
"Pause, 1:46", a Start card); green 88/88 (`green-timer-semantics.log`). Re-proved on the emulator:
focus lands on the mouth, only the cues are read, the paused clock reads "一時停止, 1:16" (`TB-31`).
TalkBack was turned off again and its settings put back.

### Largest text, both watches

- Wear OS 6: font scale 1.0 → 1.24, the largest step: the cards, controls, Done and Ready fit (Done and
  Ready grow and scroll; the running faces keep their fixed sizes); de and es through a whole ritual
  too (`LT36-*`, `sheet-LT36-{de,es}.png`).
- Wear OS 7 (384 px): Settings' "+" stops at 1.24 here too. Rituals in en, es, pt, de, ja: everything
  whole; the Tile shows "Escovar" whole (`WS7-*`, `sheet-WS7-*.png`).

### Ten languages, Wear OS 6

The face, the Tile, Ready, the brush title, brushing, the controls, Floss, the Rinse card, Done with
its answer and Done scrolled, in en, es, fr, ja, zh, zh-Hant, zh-HK, ko, pt, de: all whole ("▶ Enjuague"
and "▶ Enxágue" take the button's smaller step) (`LANG-*`, `sheet-*.png`). Complications on the
Numérique face: the long top slot fits all ten; in the round short-text slots "CEPILL…" is cut in all
three and "ESCOV…" in the two outer ones, the other eight languages fit (`sheet-a2-face-slots.png`):
W4e's finding confirmed, copy unchanged.

### Phone regression

With no watch connected (`P1-*`) and with one connected (`P2-*`): a resumed brush paid quietly once
(+5), a full brush +50 with a stamp, Erase Save with a fresh save and the journal taking the new
identity. Nothing else changed on the phone.

### The independent review (Astra, read-only) and its fixes

Eight claims, each checked against the code (run log). Fixed test first, commit `22804c2`:

1. **E4 carried every journal answer** into the redone erase, including a brush paid after the erase
   whose payment the rollback lost, so it was never re-paid (N9). Now rule 3 carries terminal answers
   only; a **new** erase still carries every answered entry (T1/T4, from the confirmation round).
2. **Q4's start order after an erase retry or a failed start snapshot:** the kept copies and the
   phone's note were skipped and a watch brush took the slot first. The start work now runs in the
   first pass that gets past reconciliation, and drains run it while a start has not finished it.

Red logs `red-e4-carried-answers.log`, `red-q4-start-retry.log`, `red-review-r2.log`,
`red-all-review-tests-at-base.log`; green 181/181 watch suites (`green-review-r2.log`). Confirmation
round 3: AGREE (`review-astra-r3.md`). Claim 8 rejected (the running faces' 0.5 shrink matches Apple's
`minimumScaleFactor(0.5)` and they do not grow with the font scale); claim 4 is a NIT.

### Observations and open items (no change made)

- **Open from the review (plausible, need a design call):** (2) the watch's file writer logs a failed
  outbox write and still clears the checkpoint, so a full disk plus a restart before the put could lose
  a brush; (3) an unreadable `outbox.json` is set aside and reconciliation may then delete its brush
  item as an orphan; (5) Home can show the old save for a moment before an E3/E4 erase is redone at
  launch; (7) a replacement watch with no last result takes the first enumerated ack as "Last brush"
  (part of re-pairing).
- Within one batch the listener appends in the Data Layer's enumeration order, not by brush time, so a
  later ritual can take the day's last full slot (cut2: 21A3F7E5 before 88468B05). The day's total is the
  same; Apple's queue is first in, first out. A sort by `at` inside a batch would match Apple.
- Ready's "Last brush" is the last **paid** result, so while newer brushes wait in the outbox it shows an
  older one (`LT36-06`).
- The Tile kept the previous language for a few seconds after a coach-language change once (the system
  schedules Tile refreshes).
- The Wear OS 7 emulator's clock ran 4 h 5 min behind after its snapshot restore, so its brushes were
  dated before the latest erase's cut-off and answered zero, as the rule says (`WS7-clock.txt`,
  `WS7-journal-after.json`).
- The watch diaries were removed with the uninstall; the excerpts each check needed are in its files.

### Left for the owner

- **§6.6 (b) unpair and re-pair** (out of this lane's scope: it needs the pairing assistant and terms on
  the owner's phone).
- The CEPILL… / ESCOV… cut in the round complication slots (a copy call), and "Watchに保存" in Japanese.
- Review items 2, 3, 5 and 7 above, and claim 4 (NIT).

### Left for W7 (a real watch)

A cut made by a real watch's radios and a walk-away disconnect; TalkBack by finger on a round bezel
with crown scrolling, TalkBack's voice over the coach, haptics felt with the speech; the wrist-down
criteria, voice and music on the speaker, wet-finger taps, battery over one ritual (§6.7); a watch
clock kept by the phone.

### Evidence index (`logs/w6/`)

`run-log.md`, `run-notes.txt`; setup and links (`emulator-*.log`, `link-wait-*.txt`,
`wearable-*.txt`, `build-wearqa-*.log`, `web-build-sync*.log`); §6.5 (`A-*`, `B-*`, `C-*`, `D-*`, `S-*`,
`E-*`, `L-*`); §6.6 (a) (`cut1-*`, `cut2-*`, `H-*`, `R-*`, `watch-radio-settings-*.txt`,
`phone-logcat*.txt`); TalkBack (`talkback-settings-before.txt`, `TB-*`, `red-`/`green-timer-semantics.log`);
large text (`font-scale-before-*.txt`, `LT36-*`, `WS7-*`); languages (`LANG-*`, `sheet-*.png`);
phone regression (`P1-*`, `P2-*`); review (`review-astra-*.md`, `red-*.log`, `green-*.log`,
`interim-*.log`); cleanup (`X-5554-*`); final checks (`final-*.log`).

## 21. W8 record (2026-12-05, desk; Play screenshots on the watch emulator)

The desk half of W8 (Packaging and Play), on the controls tip `3a97cbf` (Wear line, W2a, W5a and W5b
merged). The phone's `versionCode` 6 (1.1.0) is in Play closed testing without the watch receiver;
the next phone build, versionCode 7, carries it, and its version bump is not part of this slice.
Nothing was signed or uploaded and no Play Console form was touched: signing, uploads, the Wear OS
form factor, the opt-in and every agreement stay with the owner.

**Version codes (§4), validator and runbook changed together.**

- `android/wear/build.gradle`: `versionCode 1000001`, `versionName "1.1.0"` (the phone release it ships
  with). The band is 1000001 to 1999999; n counts watch uploads on any track.
- `npm run android:check-bundle`: `--min-version-code N` is now the highest **phone** code Play has
  seen. An N of 1000000 or more exits 2 (a watch code given by mistake), and a phone bundle whose own
  code is 1000000 or more fails. Phone 7 after watch 1000001 passes with N = 6.
- `docs/android-plan.md` §3: the phone rule as above (N = 6 as of today), and a new runbook block,
  "The Wear OS bundle": version, `./gradlew :wear:bundleRelease`, the check, signing by the owner
  (`jarsigner` typed by the owner in the Terminal panel, `-signedjar`, no key, path or password read
  or written), adding the Wear OS form factor with a dedicated Wear OS track, the Wear OS closed-
  testing release, the owner's opt-in to the Wear OS review, the review items Google lists, and the
  release order below.

**`npm run android:check-wear-bundle -- <wear-release.aab> --min-version-code W`** (new,
`scripts/android-check-wear-bundle.mjs`). W is the highest watch code Play has seen, or 1000000 before
the first; a W below 1000000 exits 2. It reads the bundle's proto manifest and both backup rule files
with `aapt2 dump xmltree` and fails on: a package other than `org.mouthlife.plaque`; `wearqa` anywhere
in the manifest; a versionCode outside the band or not above W; targetSdk below 35 (Play's Wear OS
floor); no required `android.hardware.type.watch`; `standalone` not `false`; merged permissions other
than exactly `VIBRATE`, `FOREGROUND_SERVICE`, `WAKE_LOCK`, `POST_NOTIFICATIONS` and
`org.mouthlife.plaque.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION` (`shortService` has no type
permission), `INTERNET` named on its own; `allowBackup` not `false`, either rule file not the
expected one, or any domain not excluded from cloud backup, device transfer and legacy backup; no
launcher icon or round icon; debuggable or testOnly; foreground services other than exactly the
private `BrushRunService` as `shortService`; a QA or debug-only component (the `.qa.` package,
`Qa…` names, the Compose test host `androidx.activity.ComponentActivity`) or QA strings in the dex
(`org/mouthlife/plaque/wear/qa/`, `QaPhoneSettingsReceiver`, `org.mouthlife.plaque.wearqa`); a native
library with no arm64-v8a copy (Wear OS 64-bit rule from 15 September 2026); and `base/assets/public`
(a phone bundle). Its fixtures (`tests/fixtures/wearBundle/`) are aapt2's own dumps of this slice's
`:wear:bundleRelease` and of the `wearqa` debug build, which fails on its id, `debuggable`, the
`QaPhoneSettingsReceiver` and the test host.

**Found and fixed: the watch app had no launcher icon.** The merged manifest had no
`android:icon` (aapt2: `application: label='MouthLife' icon=''`), so the watch launcher would show
Android's default icon, against Wear OS quality items WO-V6 (launcher icon and name) and WO-V15 (the
start-up icon matches the launcher icon). The watch now carries the phone's launcher icon, round icon
and adaptive layers, copied byte for byte (a test keeps them equal), and the check requires both.

**On the real bundle** (`:wear:bundleRelease` at this slice's head, unsigned, 7.2 MB): with W = 1000000
it prints `Wear OS check, org.mouthlife.plaque versionCode 1000001 (1.1.0), min 30, target 36,
permissions [android.permission.VIBRATE, android.permission.FOREGROUND_SERVICE,
android.permission.WAKE_LOCK, android.permission.POST_NOTIFICATIONS,
org.mouthlife.plaque.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION], 1 dex` and `OK`; with W = 1000001 it
fails ("not above 1000001"); with W = 6 it exits 2; on the phone bundle it fails (`base/assets/public`,
the band, the phone's manifest), and the phone check fails on the watch bundle (no web files). Its only
native code is androidx's `libandroidx.graphics.path.so`, for four ABIs including arm64-v8a. The phone guard on a phone test
bundle from the same head passes with N = 5 (the phone's code at this head is still 6; the bump to 7
comes with the next phone build).

**Tests first.** Red runs: `logs/w8-red-run.log` (the new test file could not load its script; the
phone band test failed: a watch-code floor exited 1, not 2), `logs/w8-red-run-2.log` (launcher icon,
runbook), `logs/w8-red-run-3-native.log` (64-bit rule). New tests: `tests/androidWearBundle.test.ts`
(27) and two phone cases in `tests/androidReleaseGuard.test.ts`.

**Listing text and release notes** (`store/google-play/wear.md`): a "WEAR OS WATCH" section for the
full description (timer by quarters with wrist taps, one-word voice and music; floss and rinse start
only on a tap on Start; brushes go to the phone app, which adds the reward when it is open, and the
watch shows it; the Tile and complication; needs MouthLife on a paired Android phone) and the Wear OS
closed-testing release notes, in English and the nine other Play languages (agy `gemini-4-neon-high`,
headless, read-only, worktree unchanged; one edit after: Japanese 歯磨き as the watch writes it). For
the owner: the current full description says "Nothing leaves your device", which the watch makes
inexact; a replacement is suggested there.

### For the owner: the privacy sentence and the Data safety answer (Q5)

**2026-12-11:** the owner approved the privacy sentence below; it is now in `public/privacy.html`, and the page's header names Windows and Wear OS. The Play Data safety answer must match it (option 1 below matches the sentence) and is picked on the day the form is filled in.

*(Superseded by the 2026-12-11 note above: the sentence is now in `public/privacy.html`.)* What is true of Google's watch connection
([Data Layer overview](https://developer.android.com/training/wearables/data/overview), read
2026-12-05): the Data Layer is part of Google Play services; with a Bluetooth connection the two
devices use one encrypted Bluetooth channel; otherwise data goes over Wi-Fi or mobile data through a
node on Google's servers, and Google states that everything sent through Google Cloud is end-to-end
encrypted; only the same package with the same signature on the other device can read it. MouthLife's
watch app has no network permission of its own and sends brushes only as Data Items to its own phone
app; the phone sends back the reward answers and its rinse, coach-language and voice settings the
same way (§3.3, §19).

**Draft sentence** (beside the Apple Watch item, built on the owner's Q5 wording):

> On a **Wear OS** watch, brushing progress stays on the watch and completed brushes go to MouthLife
> on your paired Android phone through Google's encrypted watch connection (Google Play services):
> directly over Bluetooth when the two are close, otherwise relayed through Google's servers,
> end-to-end encrypted. The phone sends back your reward and its language, voice and rinse settings
> the same way. MouthLife sends brushes nowhere else and keeps no copy anywhere else.

Done 2026-12-11: the header names Windows and Wear OS, the badge reads "No MouthLife Servers", and
section 2 is "Storage on Your Own Devices"; the in-app notice names the watch link too.

**Play Data safety** (one form per package, so the phone's form covers the watch app;
[Data safety help](https://support.google.com/googleplay/android-developer/answer/10787469), read
2026-12-05). Google's definitions, briefly: "collect" means "transmitting data from your app off a
user's device"; data processed only on the device is out of scope; and data sent off the device need
not be disclosed when it is unreadable by the developer or anyone but sender and recipient because of
end-to-end encryption. The options:

1. **Keep "No data collected" and "No data shared"** (today's phone answer). It rests on the brushes
   going only from one of the user's devices to another, and on Google's statement that the relay
   through its servers is end-to-end encrypted (the exemption above), with nothing ever readable by
   the developer. If chosen, the privacy sentence above says the same thing in plain words.
2. **Declare the watch brushes as collected, not shared**: the brush records (times, stages done,
   session id; no account, no identifiers) under an App activity category, "encrypted in transit:
   yes", "users can request deletion: yes" (Erase Save on the phone). This over-declares compared
   with Google's own exemption, and puts a "Data collected" line on a listing that today has none.

Either way the answer and the privacy page must match (Q5), and the definitions are re-read in Play
Console on the day the form is filled in.

**Release order** (unchanged from §4, now in the runbook): phone versionCode 7 (the receiver) to the
phone's closed test first or together with watch 1000001 on the Wear OS closed-testing track; public
Wear OS only after a phone build with the receiver is in phone production. A watch whose phone is on 6
says "Saved on watch" and keeps its brushes.

**Play screenshots** (`store/google-play/wear/`, six, listed in `store/google-play/wear.md`): Ready,
brushing, the floss and rinse Start cards, Done with "+100 F⁻ ★ All clean!", and the Brush tile;
454 × 454, 24-bit PNG without alpha, app screens only, English, default text size, each looked at.
Captured after W6's emulators had stopped (checked every 5 minutes; free at 16:12), on
`mouthlife-wear36-round` (`emulator-5554`) alone, headless and muted, no wipe; only the
`org.mouthlife.plaque.wearqa` debug build was installed (the notification permission granted with
`pm grant` so no dialog showed), then the tile removed, the build uninstalled and the emulator shut
down; language, text size, screen timeout and battery were the same before and after. The watch had
the phone's last Data Items (Portuguese, voice off) from W6's paired run, so the shell's settings
receiver set the coach language to English; the full ritual ran with each card started by its tap.
With the phone not running, the Done answer came from a new debug-only shell stand-in
(`QaPhoneAckReceiver`, `src/debug`, DUMP-guarded, tests `QaPhoneAckTest` 3, red run
`logs/w8-red-run-qa-ack.log`) sending the answer the phone gave a full ritual in W5b (100, a stamp);
it goes through `WatchRuntime.received` like a phone's answer, and the watch's next start deleted its
brush item (diary: `brush item … deleted`), so nothing was left for the phone. Also seen there: the
watch launcher shows the new MouthLife icon and name, and the launch shows that icon (WO-V6, WO-V15).
**For the owner (WO-V13):** the faces' background is `#0D0A12` (measured on the captures), a very
dark violet, not pure black; the Tile's is black. Google's checklist asks for black backgrounds;
whether to change the faces' colour is a design call, not made here.

**Still open:** signing, upload, the form factor, the Wear OS opt-in and review, and Q5's answer
(owner); W6's emulator QA and W7's wrist; whether WO-V3 (swipe to close) and WO-V14 (12 sp) hold,
which W6 can see on the emulator; WO-V13 (the faces' near-black background, above).
