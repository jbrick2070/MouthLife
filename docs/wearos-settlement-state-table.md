# Wear OS settlement: the §3.4 state table (W2a)

Status: **agreed at `ad48f6d` (Astra AGREE, round 6), 2026-12-04; frozen 2026-12-05** as
`tests/fixtures/watchSettlement.json`, one fixture (or variant) per row id, run by
`tests/watchSettlement.test.ts` against the real save loader and the three-layer fakes of
`tests/helpers/watchWorld.ts`. Written before any settlement code or fixture, as
`docs/wearos-plan.md` §10 (W2a) asks, then revised to the review resolution (four Astra rounds):
the nine questions of the first draft are answered (§9), the erase is decided by a clock-free
erase identity (§3), and about twenty rows are new. Row M3's horizon is owner-decided (§9).

Grounded in the code as it stands at `1407697`:
`src/engine/persistence/SaveSystem.ts` (`commitBrushReward`, `writeSave`, `absorbStoredSave`,
`load`, `keepCopy`, `resetToFreshSave`, `eraseSaveAndKeptCopies`, `mergeConcurrentSaves`,
`encodeSaveToSyncCode`), `src/engine/persistence/pendingBrush.ts` (`settleBrush`, `settling`,
`writePendingBrush`, `payNote`, `recoverPendingBrush`, `FULL_BRUSH_TIMES_KEY`,
`readFullBrushTimes`, `clearBrushNotes`), `src/config/brushDays.ts` (`reminderTimeMs`,
`brushesCountedToday`), `src/ui/CompanionHubOverlay.ts` (`eraseBackToFirstLaunch`), and Apple's
`AppCoordinator.importWatchBrush`, `noteBrushEnded`, `eraseSave` with `WatchImportLedger.apply`.

## 1. The layers and the notation

Five things hold state. The table gives each a column.

| Column | What it is | Survives a process kill | Survives a power loss |
|---|---|---|---|
| **J** | The native journal file (`WatchJournal`). Header: `eraseId` (current), `seenEraseIds` (ids applied or told superseded, newest 64, root always in it), `cutoffMs`, an append counter, a seq counter, the capture-token bindings (§3.4). Entries: `{id, n, receivedAtSec, record, answer?, seq}`, or terminal `{id, n, receivedAtSec, answer, seq, terminal}`, or `{id, n, receivedAtSec, terminal, unresolved}`; making an entry terminal, and resolving a `Tu`, keep its original `receivedAtSec`. Every change is tmp file → `fsync` → rename → directory `fsync` (W0a §13), so a write is old or new, never a mix. | yes | yes, once the directory sync returned; a write caught mid-way reads as the old version |
| **H** | The page's heap: `SaveSystem.currentSave` and `lastSeenSave`. | no | no |
| **V** | WebView `localStorage` as the process sees it, and as the next process reads it after a kill (OS cache; a restart does not flush and does not drop, §6.2). | yes | no: becomes **D** |
| **D** | WebView `localStorage` as it is on disk. Catches up with V at some unknown later moment. | yes | yes |
| **DI** | Data Layer items: the watch's `/mouthlife/brush/<id>`, the phone's `/mouthlife/ack/<id>`. | yes | yes (Google's store) |

**Watch brushes are never written to T** (`mouthlife.pacer.fullBrushTimes`). The reminder reader
unites `readFullBrushTimes()` (phone brushes, unchanged) with the `fullBrushAtMs` of the save's
`localWatchAnswers`, so a watch brush's reminder time lives and dies with its answer in the one
save write. The T column of the first draft is gone.

**Save fields, local** (in the one save key, stripped from Sync Codes and backups, I8):
`localWatchAnswers`, `localEraseId` (absent = root, never erased by this version),
`localEraseSuperseded` (ids this lineage replaced, newest 16), `localWatchEraseCutoffMs` (integer
ms, for the date test only), `localWatchEraseUpToN` (journal append bound at the erase; absent
when the journal could not be read then), `localWatchCutoffUnknown` (a default save that has not
yet adopted the journal's erase state), `localKeptCopyCapture` (the capture token of the kept copy
that default save's `load` wrote). There is no pending flag: "pending" means the journal does not
hold this save's erase id.

**Failure kinds and the two-tier fault model.**

- **K, kill:** the process dies. H is lost; J, V, D, DI are kept.
- **R, rollback:** a power loss, or a WebView write that never reached storage. V becomes D.
- **Tier 1, per-key rollback.** Every watch invariant (I1–I6, I8, I9) must hold when **each**
  `localStorage` key rolls back independently to any earlier value of its own (D need not be a
  prefix of the write log). All watch state lives inside the one save key, so it is old or new
  together. The pending phone note and the kept copies hold under tier 1 too, because each carries
  the erase identity it belongs to (§3.3, §3.4).
- **Tier 2, ordered commit.** Rows about the phone's remaining side keys (T and the paid list
  `mouthlife.pacer.paidBrushSessions`) assume a lost write takes every later write with it, and
  are labelled **(ordered commit)**. Neither key can pay into a save: T only feeds the reminder
  reader, and the paid list is read only for the phone note.
- J keeps its last completed write under every kind.

**Codes used in the cells.**

- Journal entry for brush A: `—` none · `R` received · `A1`/`A2` answered (first, second answer)
  · `T(a)` terminal carrying answer `a` · `T0` terminal, zero answer · `Tu` terminal unresolved
  (no details, no answer, no ack yet) · `X` the file does not read. Journal header: `e0`/`e1`
  current erase id, `c0`/`c1` cutoff.
- Seqs come from **one journal-wide counter** (§2), so `k1`/`k2` mean "the ack carrying the entry's
  first/second answer"; the numbers on the wire only increase, they are not 1, 2.
- Save (in H, V or D): `p` without A's reward and answer · `P` with A paid and answer `a1` in
  `localWatchAnswers` (one write) · `P'` re-paid, answer `a2` · `O` the old save from before an
  erase (id `e0`) · `F` the fresh save after an erase (id `e1`, its cutoff and `upToN`, answers
  carried over without `fullBrushAtMs`) · `F?` the same while the journal has not seen `e1` · `U`
  a default save from `load` outcome `new` or `unreadable`, marked `localWatchCutoffUnknown`.
- DI: `b` the brush item is present · `k1`/`k2` the ack item with that answer · `·` absent.
- Events: **pay** = a reward is committed and `pacer:complete` emitted · **store** = an answer is
  taken from the save, nothing paid, no event · **zero** = a zero answer stored, nothing paid, no
  event · **redeliver** = the journal records the save's answer under a new seq and it is put;
  nothing paid, no event.

## 2. Rules every row assumes

- **Start and drain order (Q4).** Start: load → journal snapshot (`X` stops here) → erase
  reconciliation (§3.2) → `recoverPendingBrush` → answered-but-lost entries → received entries,
  each group in append order (`n`). Every drain repeats the reconciliation and the same two
  groups in the same order, from a fresh snapshot.
- **Answers.** The save's stored answer is the truth; the journal's answer is
  a delivery record. Reconcile compares wire fields (`ions`, `stamp`, `full`): where they differ,
  the page sends the save's answer and the journal records it under a new seq (**redeliver**). The
  page never overwrites a stored answer with a zero.
- **Native never originates an answer.** An old brush first arriving after an erase is appended
  as `Tu` with no details and no ack; the next drain answers it with the save's stored answer,
  else zero.
- **Seqs (Q2).** Only the journal allocates a seq, from its one journal-wide counter, in a synced
  write, before any put: a first answer, a correction, and a re-delivery of an unchanged answer
  (at most one raise per id per reconcile pass). Data Layer puts and deletes run on one serial
  queue; a put carries no captured values but reads the journal's current answer and seq when it
  runs.
- **Own items, both directions.** The phone reconciles `/ack/*` against the journal at every
  start and reconnect: a missing or older ack is put, an ack with no journal entry is deleted.
  The watch reconciles `/brush/*` against its outbox the same way.
- **One guard (Q6).** `settleWatchBrush` is synchronous (absorb → candidate → one `writeSave` →
  assign) and shares `settleBrush`'s one `settling` flag. No `await` runs under it; awaits
  (`watchJournal`, `watchAnswered`) happen only between records. Nobody waits: a call that meets
  the flag is refused, a refused watch record is drained again, a refused phone brush keeps its
  note.
- **Settling one record.** On the refreshed candidate: a stored answer → **store**; else the date
  test `(brushAt ?? at) * 1000 <= cutoffMs` (the later of the journal's and the save's) →
  **zero**; else **pay** on the candidate. `fullBrushAtMs` is recomputed at each payment from that
  payment's reward day and is present iff `rewardInputs.fullBrush` (not the answer's `full`).
  `settleWatchBrush(record, snapshotEraseId)` refuses unless the refreshed candidate holds that
  erase id. `watchAnswered({id, answer, eraseId})` is refused unless `eraseId` is the journal's.
- **Quiet recovery (Q9).** A stored answer found at start (N3, N5, N6) is stored, acked, and shows
  nothing. A re-pay (N4, N9, N11, N13) pays now and emits `pacer:complete`.
- **Retention (Q5).** An entry is retired 30 days after its `receivedAtSec` (the phone's clock at
  append), or when it is the oldest of more than 200. An entry whose `receivedAtSec` is later than
  now (clock set back) is not retired by age; a `Tu` entry is not retired by age while it is
  unresolved (age retirement resumes from its original `receivedAtSec` once it is answered).
  Terminal entries keep their original `receivedAtSec` (§1). Retiring
  deletes `/ack/<id>` through the serial queue.

## 3. Erase identity and the phone's own erase hardening

### 3.1 The operation

`watchErased({id, superseded, cutoffMs, upToN?, answers})`, idempotent on `id`:

- `id` is the journal's current → "agreed", nothing changes;
- `id` is in `seenEraseIds` and not current → "superseded", nothing changes;
- `id` is unseen → the journal applies its boundary: on the at-once path (erase step 2) **every
  entry present** becomes terminal, whatever its date (Q8); on a retry, every entry with
  `n <= upToN` when `upToN` is given, or dated at or before `cutoffMs`. It sets
  `cutoffMs = max(own, given)`, makes `id` current and adds `id` and `superseded` to
  `seenEraseIds`. Terminal answers: the save's answer (from `answers`) wins, else the journal's,
  else unresolved (`Tu`, answered at the next drain). Every terminal entry keeps its `n` and its
  original `receivedAtSec`, so retention (§2) still runs from the first receive.

The erasing page sends `superseded` = the erased save's list plus the erased save's own id
(newest 16), and **`cutoffMs = max(nowMs, the erased save's cutoff, the journal's cutoff when
known)`**: the cutoff never moves back along a lineage (Astra r4-1). Stated effect: after the
phone's clock is set back, brushes dated up to the older cutoff are zeroed.

### 3.2 Reconciliation, at every start and before every drain, by id only

1. The save is marked `localWatchCutoffUnknown` → it adopts the journal's id and cutoff (and the
   kept-copy binding of §3.4) in one save write; nothing is erased.
2. The ids are equal → settle.
3. The save's id is in `seenEraseIds` and is not current → the save is behind or superseded: the
   **whole** `eraseBackToFirstLaunch` runs again, before Home shows; the fresh save takes the
   journal's id and cutoff.
4. The save's id is unseen → `watchErased` (the save's own op) is retried at every start and
   return; nothing settles meanwhile.

An erase in this page blocks settling from before its journal call until the fresh save is
written (I4). Erase checks its writes: the journal took it → complete; the journal failed and the
save stored → rule 4 retries; both failed → the heap holds the fresh save, every later save write
tries to store it, and Settings does not report the watch part complete; killed before either →
the old save is back (E8). `resetToFreshSave` returns whether its write landed.

**Stated limits.** A save more than 16 erases behind, or an id pushed out of the journal's 64,
counts as unseen (rule 4). Without `upToN` (journal unreadable at the erase) only the date test
applies, so a fast-clock brush received before that erase can be paid into the fresh save.
`SAVE_GENERATION_KEY` stays what it is today: the in-process check inside `commitBrushReward`,
never compared with the journal.

### 3.3 The pending phone note

`writePendingBrush` stores the save's `localEraseId` in the note. `payNote`, under the brush
lock, pays only when the note's id equals the save's (both absent = equal: a legacy note against
a never-erased save); otherwise the note is dropped, nothing paid. No clock is involved.

### 3.4 The kept copies

- `keepCopy` writes `{v: 1, lineage, raw}` when the lineage is known (the v1 copy: the migrated
  save's `localEraseId`, root when absent), or `{v: 1, capture, raw}` with a fresh random token
  (an unreadable save), in one `setItem`. A legacy bare string counts as lineage root. An existing
  copy is never re-stamped: `keepCopy` leaves it as it is and reports that it captured nothing.
  The default save records the token it captured in `localKeptCopyCapture`, in its first write
  (absent when nothing was captured).
- At start, once the save is readable and adopted, a copy stays only if its `lineage` equals the
  save's id, or its `capture` equals the save's `localKeptCopyCapture` **and the journal binds
  that token to its current erase id**. At the first adoption the page asks the journal to bind
  the token; the journal stores `token → its current id` durably and returns the bound id on every
  later ask. Bound id equal to the journal's current id → the copy is rewritten with that
  lineage, then the token is cleared in a save write. A different id, or no evidence → the copy is
  removed. Web builds have no journal: the copy is stamped in the same start (an erase that
  reached no durable store did not happen).

## 4. Invariants every row must end in

- **I1** One payment per session id per save that survives. A save that lost a payment is paid
  again once per loss (plan §8), never twice for one loss. Terminal entries are delivered, never
  paid. The one exception is M3's horizon (Owner decision 2026-12-04: accepted, same horizon as Apple's 200-id ledger).
- **I2** After the next reconcile, the newest ack for an id carries the answer the surviving save
  holds for it (else the journal's terminal answer, else zero), under a seq higher than any seq
  the journal ever allocated before it.
- **I3** Within one save lineage (between erases) a reward and its answer are in one write. After
  an erase the fresh save may hold carried answers whose rewards were erased; they are delivery
  records only.
- **I4** Nothing is paid or answered while any of these holds: persistence suspended
  (`newer-version`); storage is the in-memory fallback; the journal reads `X`; an erase is in
  progress in this page; the save's erase id differs from the journal's; the save is marked
  `localWatchCutoffUnknown`; the drain's snapshot erase id differs from the refreshed candidate's.
- **I5** A terminal entry is never paid, never re-paid, adds no reminder time, emits nothing.
- **I6** Cutoffs never move back along a lineage, in either store (§3.1); `seenEraseIds` only
  gains ids (bounded at 64, root kept).
- **I7** Deleted (watch brushes are never written to T; the "made true" step is gone).
- **I8** The local fields of §1 never reach a Sync Code or the backup download.
- **I9** The reminder reader counts each watch brush at most once: one answer per id, one
  `fullBrushAtMs` per answer.

## 5. One brush, the ordinary path, every crash point

The steps, in order. A crash point `Cn` lies just after step n.

| Step | What happens | J | V (D lags) | DI |
|---|---|---|---|---|
| 0 | Watch saves A in its outbox and puts `/brush/A`. | — | p | b |
| 1 | `WatchListenerService` (or the plugin's enumeration) validates A and appends it with `n` and `receivedAtSec`. | R | p | b |
| 2 | The page drains: snapshot of J, reconciliation (§3.2), then `settleWatchBrush` absorbs the stored save and checks I4. | R | p | b |
| 3 | Reward computed on a **candidate** clone; the one `writeSave` lands in V. | R | P | b |
| 4 | H takes the candidate (`assignInPlace`). | R | P | b |
| 5 | `watchAnswered({id, answer, eraseId})`: the journal allocates a seq from its counter, synced. | A1 | P | b |
| 6 | The serial queue puts `/ack/A` from the journal's current answer; `pacer:complete` emitted. | A1 | P | b k1 |
| 7 | The watch applies the ack: saves its last result. | A1 | P | b k1 |
| 8 | The watch removes A from its outbox. | A1 | P | b k1 |
| 9 | The watch deletes `/brush/A`. | A1 | P | k1 |
| 10 | Some time after step 3, D catches up with V. | A1 | P (D = P) | k1 |

| Id | Crash | Kind | State at crash (J · V · D · DI) | Next start does | Ends with |
|---|---|---|---|---|---|
| N0 | before step 1 | K or R | — · p · p · b | enumeration finds `b`, appends R, path resumes at step 2 | pay once, `a1`, `k1` |
| N1 | inside step 1 | K or R | — or R (old or new, never a mix) · p · p · b | as N0 (if —) or N2 (if R) | pay once |
| N2 | C1 (page not open yet) | K or R | R · p · p · b | drain settles A | pay once; the watch shows "Sending to phone" until then |
| N3 | C3 | K | R · P · p or P · b | R whose id has a stored answer: **store**, `watchAnswered(a1)`, put `k1` | paid once (before the crash), no second event |
| N4 | C3 | R, D = p | R · p · p · b | R with no stored answer: settled as new | pay once (the first payment died with the write) |
| N5 | C3 | R, D = P | R · P · P · b | as N3 | paid once |
| N6 | C4 | K | R · P · P or p · b | as N3 | paid once |
| N7 | C4 | R, D = p | R · p · p · b | as N4 | pay once |
| N8 | C5 | K | A1 · P · P or p · b | answered, stored answer equal: nothing paid; own-ack reconcile finds no `/ack/A`, puts `k1` | paid once, `k1` |
| N9 | C5 | R, D = p | A1 · p · p · b | answered, answer **absent**: settled again, the journal records `A2` under the next seq from its counter, put `k2` | pay once in the surviving save; watch gets `a2` |
| N10 | C6 | K | A1 · P · P or p · b k1 | nothing to do; the watch's own enumeration of `/ack/*` finds `k1` | paid once |
| N11 | C6 | R, D = p | A1 · p · p · b k1 | as N9: `A2`, `k2` replaces `k1`; a watch that already applied `k1` replaces its last result (same id, higher seq) | pay once; watch shows `a2` |
| N11b | C6, then a restart that reads P from the OS cache, then R | K, then R with D = p | A1 · P (V) · p · b k1 | first restart: answer present, nothing to do. After the power loss: as N9 | re-paid once; `k2` |
| N12 | C7 (watch dies) | K (watch) | A1 · P · P or p · b k1 | watch restart: outbox has A, enumerates acks, finds `k1`, retires A; the phone sees `b` with an answer and re-delivers: the journal raises the seq (synced, once per pass), then the put | paid once; last result unchanged in substance |
| N13 | C9, then later | R, D = p | A1 · p · p · k1 | answered, answer absent: `A2` (next seq from the counter), put `k2` although `b` is gone (own-ack reconcile); a watch that was off finds it at its start | pay once; the watch replaces its last result only if it still shows A |
| N13b | after N13's `A2`, its put lost, `b` gone | K | A2 · P' · P' or p · k1 | own-ack reconcile: DI holds an older seq than J → put `k2` | `k2` delivered, nothing paid |
| N14 | after N13's re-pay, a second rollback | R | A2 · p · p · k2 | settled again: `A3`, `k3` | one payment per loss (I1) |
| N14b | the journal's answer differs from the save's stored answer (`P` with `a1` back beside `A2`, or a terminal zero beside a stored non-zero answer) | — | A2 · P · P · k2 | value compare: **redeliver** the save's `a1` under a new seq | nothing paid, no event; watch shows `a1` |
| N15 | entry retired (30 days from `receivedAtSec`, or oldest of more than 200) | — | — · P · P · · | J drops the entry; the serial queue deletes `/ack/A` | a rollback past this point is not recovered (accepted, plan §8); M2/M3 for a resend |
| N16 | `A2` is recorded while a put for A is (a) already running, having read `k1`, or (b) still waiting in the queue | — | A2 · P' · P' · b | (a) `k1` finishes; the serial queue then runs the put for `A2`, which reads the journal and puts `k2`. (b) the waiting put reads the journal when it starts and puts `k2` | the item ends as `k2`, never `k1` |
| N17 | watch dies between steps 8 and 9 (watch-side, W4/W5 Kotlin test) | K (watch) | A1 · P · P · b k1 | the watch's reconcile finds `/brush/A` with no outbox record and deletes it | no re-delivery loop; paid once |
| N18 | the phone retires A and dies before deleting the ack | K | — · P · P · k1 | own-ack reconcile finds `/ack/A` with no journal entry and deletes it | item count stays bounded |
| W1 | an older brush's ack replayed after a newer brush's result (watch-side, plan §6.2) | — | — · · · k(old) | the watch applies acks by session id: an older brush's ack retires its outbox record if any, leaves the last result alone | last result unchanged |

## 6. Refusals and interleavings

| Id | Situation | J · V · DI before | Expected |
|---|---|---|---|
| G1 | Persistence suspended (the stored save came from a newer version; `isPersistenceSuspended()`). | R · newer · b | Refuse: nothing written, nothing answered, J stays R, `b` stays. The watch keeps "Sending to phone". |
| G2 | `SaveSystem` is on the memory fallback (`getStorage` returned the `Map`, which passes its own read-back), **or** a direct `localStorage` write-and-read-back fails. The fixture's fake is installed where both `SaveSystem` and pendingBrush's direct `window.localStorage` calls see it. | R · (none) · b | Refuse, as G1. |
| G3 | Journal reads `X`. | X · p · b | No append, no reconciliation, no settle, no answer. Never treated as empty. Settles normally once it reads. |
| G4 | Between the drain's snapshot and the commit, the refreshed candidate's `localEraseId` differs from the snapshot's erase id (or `SAVE_GENERATION_KEY` changed in this process, `commitBrushReward`'s check). | R · p · b | Refused, nothing written; the drain re-reads J and starts again. |
| G5 | The save's erase id is not the journal's current one (unseen → §3.2 rule 4; seen and superseded → rule 3), or the save is `U`. | R · F? · b | Refuse every settle and answer until reconciliation reaches rule 2 (E5, E6, E10). |
| G6 | Two `watchRecords` events, or an event and an `appLifecycle` return, while a drain runs. | R,R · p · b,b | Folded into one drain; A and B each settled once. |
| G7 | A phone brush finishes (`settleBrush`) while a watch drain is between records. | R · p · b | One shared `settling` flag, synchronous sections, nobody waits (Q6): whichever meets the flag is refused; a refused watch record is drained again, a refused phone brush keeps its note. Both paid once, each from the save the other committed. |
| G8 | **H03**, one full slot left today: A (full) then B (full) in one drain. | R,R · p · b,b | A pays the full slot; B gets the reward for a later brush that day; `a.full = true`, `b.full = false`. Both answers in their own writes. |
| G9 | G8 after a rollback that lost both payments (both `A1`). | A1,A1 · p · k1,k1 | Answered-but-lost entries are re-paid **before** any received entry, each group in append order (Q4): A takes the slot again. If a phone brush took it meanwhile, A's answer changes and goes out as `k2`. |
| G10 | A rinse-on record while the phone now has rinse off. | R · p · b | Paid as a brush with the rinse step off (Apple's `rinseAllowed`). |
| G11 | A brush dated in the future, or more than 2 days old (`backdateLimit`, Apple uses `completedAt`). | R · p · b | Credited to today. A re-pay after a rollback days later can move the day: the answer may differ (accepted), and `fullBrushAtMs` is recomputed from the paying day (reminder rows RM1, RM2). |
| G12 | Merge shape only (web build, two tabs; the Android app settles in its one WebView). | — · p · · | `mergeConcurrentSaves` keeps this device's local fields, joined by id. No paid-once claim across tabs. |
| G13 | Erase in the same page between A's `writeSave` (id `e0`) and the native handling of `watchAnswered(eraseId e0)`. | R · P · b | Either order ends in `T(a1)`: if `watchAnswered` reaches J first, `A1`, then the erase makes it terminal with the save's answer; if the erase does, it passes `a1` in `answers`, and the stale `watchAnswered(e0)` is refused. |
| G13b | A settle attempted between the erase's journal write and the fresh save write; separately, a drain holding an older snapshot resuming after the erase. | e1 · O · b | The first is refused (erase in progress, I4); the second is refused at commit (snapshot id `e0` ≠ candidate's `e1`) and its callbacks are discarded. |
| G14 | A resend of A (same id) after A1. | A1 · P · b | **store**: same answer, no payment; the ack re-delivered with a journal-raised seq (once per pass) if `b` is there. |
| G15 | Brush item from a phone node, or under another path. | — · p · b | Ignored, not appended. |
| G16 | A record the codec rejects (unknown outcome word, bad id). | — · p · b | Not appended, no answer (Apple ignores it too); the watch keeps it until its outbox's 30 days. |
| G17 | `writeSave` returns false (quota, a throw). | R · p · b | Nothing answered; the entry stays R and is retried at the next drain. |
| G18 | `watchAnswered` fails (journal I/O) after the save write landed. | R · P · b | As N3 at the next drain: **store**, answer, put. |

## 7. Erase Save

The steps. A crash point `En` lies just after step n. `O` holds id `e0`; the new op has id `e1`.

| Step | What happens | J | V |
|---|---|---|---|
| 1 | Page enters "erase in progress" (I4) and reads the journal snapshot; `upToN` = its last append number (absent if the snapshot read `X`). | e0 c0 | O |
| 2 | `watchErased({id: e1, superseded, cutoffMs, upToN, answers})` (§3.1) — `answers`: the save's stored answers for J's ids. One journal write: every entry present terminal, cutoff `max`, `e1` current and seen. Awaited, result checked. | e1 c1 | O |
| 3 | The whole `eraseBackToFirstLaunch` (hints, tutorial, rinse and reminder prefs, then `eraseSaveAndKeptCopies`: the kept copies, `clearBrushNotes` (T, paid list, pending note), `SAVE_GENERATION_KEY`, then F with `e1`, `superseded`, the cutoff, `upToN`, carried answers). Write result checked. | e1 c1 | F |
| 4 | "Erase in progress" ends once F is in the heap. | e1 c1 | F |
| 5 | D catches up with V. | e1 c1 | F |

If step 2 fails, step 3 still runs (the promise to erase comes first) and writes **F?**; §3.2
rule 4 retries `watchErased` at every start and return. If both fail, see E13.

| Id | Crash or failure | Kind | J · V · D at crash | Next start does | Ends with |
|---|---|---|---|---|---|
| E1 | before step 2 finished | K or R | e0 · O · O | ids equal (`e0`): settle | not erased, nothing half-erased; the person erases again |
| E2 | E2 (journal has `e1`) | K or R | e1 · O · O | `e0` seen, not current → rule 3: the whole `eraseBackToFirstLaunch` again before Home shows; F takes J's id and cutoff; carried answers: the save's stored answer wins, else J's terminal answer | erased once |
| E3 | E3 | K | e1 · F · O or F | V = F: ids equal, settle | erased once |
| E4 | E3 | R, D = O | e1 · O · O | as E2 | erased once |
| E5 | step 2 failed, F? written | — | e0 · F? · F? | `e1` unseen → rule 4: retry at every start and return; settlement held (G5) | as E6 or E7 |
| E6 | E5, then the retry succeeds | — | e1 · F? | J applies the retry boundary (`n <= upToN`, or dated at or before the cutoff), cutoff `max`; ids equal → settle | erased once; progress since the reset kept; settlement resumes |
| E7 | E5, the retry succeeded, crash before anything else | K or R | e1 · F? · F? | ids equal: nothing to do | erased once |
| E8 | E5, then F? rolled back | R, D = O | e0 · O · O | ids equal (`e0`): the erase did not happen | the old save key back; side keys **(ordered commit)**; both stores agree |
| E9 | E5, the person keeps playing on the phone, J fixed days later | — | e0 · F?+progress | retry: entries `n <= upToN` or dated at or before the cutoff become terminal; later entries dated after it stay R and are paid once ids agree | progress kept, watch rewards released |
| E10 | `load` ends `unreadable`: U with `localKeptCopyCapture` C and a capture-stamped copy; J at `e1`. Also with a kill before adoption. | K | e1 · U · U | rule 1: adopt `e1` and its cutoff in one write, erase nothing; J binds C → `e1` at the first ask; the copy is stamped lineage `e1`, then the token cleared. After a kill before adoption the mark is still in U's first write: the next start adopts | kept copy stays; nothing erased |
| E11 | `load` ends `new` (no stored save) with J at `e1` | — | e1 · U · U | rule 1: adopt, erase nothing | default save at `e1`; settles |
| E12 | an old pending save back after a later successful erase: F?(Y1) pending, then erase Y2 lands in J (`seen` gains Y1, Y2); the save rolls back to F?(Y1) with progress | R | Y2 · F?(Y1) · F?(Y1) | Y1 seen, not current → rule 3: erased again | Y2's erase holds; pre-Y2 progress gone |
| E13 | the journal write **and** the fresh save write both fail | — | e0 · O (H = F?) · O | heap holds F?; every later save write tries to store it; Settings does not report the watch part complete. A kill before any store → E8 | erased once the save stores; then as E5 |
| E14a | save id unseen, cutoffs equal: J holds X (`c` 1000); the save holds Y (cutoff 1000) J never took. With `upToN`, and without (J unreadable at Y). | — | X · F?(Y) · F?(Y) | rule 4: J applies Y's boundary and makes it current. With `upToN`: an entry received between the two erases (`n <= upToN`) dated 1100 → terminal. Without: date test only → that entry stays R and is paid into F (stated limit) | Y current; ids decide, not cutoffs |
| E14b | save id seen and superseded, cutoffs equal: J applied X then Y (`seen` root, X, Y); the save comes back as X with pre-Y progress. With and without `upToN`. | R | Y · X · X | rule 3: erased again; `upToN` plays no part | Y's erase holds |
| E15 | Astra r4-1: erase X at 1000 while J is unreadable (F?(X)), clock set back, erase Y at 900 before J has X | — | e0 · F?(Y) · F?(Y) | Y was built with `cutoffMs = max(900, X's 1000) = 1000` and `superseded` ∋ X; the retry lands: J current Y, cutoff 1000, `seen` gains X, Y. A brush dated 950 first arriving afterwards → `Tu`, answered **zero** at the next drain (unless the save holds an answer) | no payment for the 950 brush |
| E16 | the pending phone note (§3.3) | K or R | — | (a) an old note (id `e0`) beside F with the clock set back → dropped, nothing paid; (b) a note written after the erase (id `e1`) → paid; (c) a legacy note (no id) and a never-erased save → paid | the note pays only into its own lineage |
| E17 | the kept copies (§3.4) | R | — | (a) a pre-erase copy back beside F: legacy bare string, lineage-stamped `e0`, and capture-stamped with a token not bound to `e1` → removed; (b) a copy first kept after the erase, kill before adoption, restart → kept and stamped, then removed by the next erase; (c) Astra r3-2: after erase Y an old unstamped copy comes back, then the save turns unreadable: `keepCopy` captures nothing, U records no token → removed; (d) Astra r4-2: U with token C and its copy, adoption in V binds C → `e_k` in J, then erase Y reaches J, power fails before D advances: restart adopts Y, the journal returns C → `e_k` ≠ Y → removed | no copy of an erased save survives a start |

What happens to each kind of journal entry at step 2 (and, bounded by `upToN` or the date, at a
retry). T5 and T6 of the first draft are deleted (Q8): there is no "dated after the cutoff" case
for an entry present at the erase.

| Id | Entry before | Becomes | Later |
|---|---|---|---|
| T1 | `A1` | `T(a)`: the save's answer (from `answers`) wins, else the journal's; record details dropped, `n` and `receivedAtSec` kept | resend → `a`; never re-paid after a rollback; no event |
| T2 | `R`, payment landed (answer in the save, passed in `answers`) | `T(a)` | as T1 |
| T3 | `R`, payment not landed | `Tu`, no details, no ack; `n` and `receivedAtSec` kept | the next drain answers it with the save's stored answer, else zero; resend → that answer |
| T4 | full brush answered | `T(a)`; F carries `a` without `fullBrushAtMs` | the reader counts nothing for it; T emptied by `clearBrushNotes` (I5) |

After every erase row: a restart, a resend of an old id, a new brush, and an unseen brush dated
after the previous cutoff and at or before the attempted one (`c0 < date <= c1`; a brush at or
before `c0` was already terminal by date before this erase) arriving first now:

| Id | After | Resend of A | New brush dated after the cutoff | Unseen brush dated in `(c0, c1]` |
|---|---|---|---|---|
| A-E1 | E1 | stored answer from O | pays into O | pays into O (ordinary) |
| A-E2..E4 | E2, E3, E4 | terminal answer | pays into F | J appends `Tu` on arrival (its own cutoff), no ack; the next drain answers with the save's stored answer, else zero; no event |
| A-E5 | E5 (`e1` unseen) | held | appended R, held | appended R (J still at `e0`), held; becomes terminal by the date test when the retry lands |
| A-E6/E7 | E6, E7 | terminal answer | pays into F | `Tu`, answered at the next drain |
| A-E8 | E8 | stored answer from O | pays into O | pays into O (ordinary, against the restored save) |
| A-E10/E11 | E10, E11 | terminal answer if J holds one, else as an ordinary id | pays into the adopted save | `Tu`, answered at the next drain |

Also: a `watchAnswered` carrying an erase id other than the journal's is refused; the settings
revision counter is not reset, so the watch accepts the reset settings.

## 8. Retention, trimming and the reminder reader

| Id | Situation | Expected |
|---|---|---|
| M1 | 201 settlements without a restart, then a reload through the real `migrateSave`. | `localWatchAnswers` keeps every id J holds plus the newest 200 others; `migrateSave` and the merges never shorten it below 1,000, so no answer J needs is lost and nothing is paid twice. |
| M2 | An entry retires; its id is still among the newest 200 others in the save; the watch resends it. | **store** from the save, no payment. |
| M3 | An entry retires, and its id has also left the save's newest 200 other answers; the watch resends it. **Owner decision 2026-12-04: accepted, same horizon as Apple's 200-id ledger.** | A resend is paid again into a save that still has the first payment. This is the double-pay horizon: a watch brush may be paid twice only after its id has left both the journal (30 days from `receivedAtSec`, or 200 entries) and the save's newest 200 other answers. Apple's 200-id `WatchImportLedger` has the same horizon. The fixture is written to this horizon. |
| M4 | Retirement of an entry deletes `/ack/<id>` through the serial queue. | The item count stays at or under 200. |
| M5 | Merge or import of a save from another device. | This device's local fields (§1) kept, joined by id (I8); Sync Code bytes unchanged. |
| M6 | Pay A, retire its entry (its answer kept under M2), erase, the watch resends A, the phone app stays closed for 40 days, then opens. | J holds `Tu` for A (not retired by age); the drain answers it with the save's stored answer. The watch gets that answer, never a zero. |
| RM1 | Later-day re-pay: A paid on day 1 with `fullBrushAtMs` t1, the save rolls back, A re-paid on day 3. | The surviving answer holds t3 only; the reader counts A once, on the day credited. |
| RM2 | Same-date re-pay after a time-zone change: A paid, rollback, re-paid the same local date with a different wall-clock time. | One answer per id: `brushesCountedToday` counts 1, not 2. |

## 9. Resolved answers, and what is open

| Q | Answer (resolved 2026-12-04) | Rows |
|---|---|---|
| Q1 | `fullBrushAtMs` is recomputed at each payment from that payment's reward day, present iff `rewardInputs.fullBrush`. Watch brushes are never written to T; the reader unites T with the save's answers. The plan's "made true" step and I7 are deleted. | N3–N7, G11, RM1, RM2 |
| Q2 | Only the journal allocates a seq, from one journal-wide counter, in a synced write, before any put. One serial queue; a put reads the journal when it runs. Both sides reconcile their own items in both directions. | N9–N18, G14 |
| Q3 | Two tiers (§1): watch invariants under per-key rollback; T and the paid list under ordered commit, labelled. The note and the kept copies carry an erase identity. | §1, E8, E16, E17 |
| Q4 | Answered-but-lost first, then received, each in append order, on every drain. Start: load → snapshot → erase reconciliation → `recoverPendingBrush` → answered → received. | G9, §2 |
| Q5 | 30 days from `receivedAtSec`; a future `receivedAtSec` is not retired by age; the real guard is the save's newest 200 other answers. | N15, M2, M3 |
| Q6 | `settleWatchBrush` is synchronous and shares `settleBrush`'s one flag; no `await` under it; nobody waits. | G7 |
| Q7 | A clock-free erase identity in the save key (§3); the cutoff only for the date test; `SAVE_GENERATION_KEY` stays in-process. | G4, G5, G13, E2–E15 |
| Q8 | Every entry the journal holds when it takes an erase is terminal, whatever its date (on a retry: `n <= upToN`, or dated at or before the cutoff). T5 and T6 deleted. An unseen brush arriving later is judged by date, as on Apple. | T1–T4, E9, E14a |
| Q9 | Quiet: N3/N5/N6 store, ack, show nothing. A re-pay emits `pacer:complete`. | N3–N13 |

**Open:** none. The reviewer pass on this revision agreed (`ad48f6d`); the fixtures are frozen.

**Decided:** M3's double-pay horizon. Owner decision 2026-12-04: accepted, same horizon as Apple's 200-id ledger (the owner's answer: "Yes, match Apple").

**For the owner, information only:** Erase Save makes every watch brush the phone had already
received worth nothing in the new save, even one from a watch whose clock was ahead (Apple judges
by date only). W2a includes two small hardening changes to the phone's own Erase Save on every
platform (§3.3, §3.4); they change shipped behaviour only under power-loss faults. If the journal
write failed and a power loss also undoes the fresh save, the old save comes back (E8).

## 10. What this table does not cover

- The watch's own files (checkpoint, outbox, last result): W3/W4's Kotlin tests. Rows N17 and W1
  are watch-side and are listed here by id so those tests carry them.
- Whether the sync calls behave on a real device's storage: W0a's desk note (§13) only proves they
  compile against API 36; W0b/W6 check them on emulators and a device.
- Health Connect, widgets and reminder scheduling beyond the reader: outside settlement.
