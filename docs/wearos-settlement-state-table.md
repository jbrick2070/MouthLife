# Wear OS settlement: the §3.4 state table (W2a, for review)

Status: **draft for review, 2026-12-04.** Written before any settlement code or fixture, as
`docs/wearos-plan.md` §10 (W2a) asks. Each row below becomes one settlement fixture or one
fault-injection case of §6.2, named by its row id. The fixtures are frozen only after this table is
reviewed; the questions in §7 need an answer first.

Grounded in the code as it stands at `1407697`:
`src/engine/persistence/SaveSystem.ts` (`commitBrushReward`, `writeSave`, `absorbStoredSave`,
`resetToFreshSave`, `eraseSaveAndKeptCopies`, `mergeConcurrentSaves`, `encodeSaveToSyncCode`),
`src/engine/persistence/pendingBrush.ts` (`settleBrush`, `FULL_BRUSH_TIMES_KEY`,
`clearBrushNotes`, `recoverPendingBrush`), `src/config/brushDays.ts` (`reminderTimeMs`), and
Apple's `AppCoordinator.importWatchBrush` with `WatchImportLedger.apply`.

## 1. The layers and the notation

Five things hold state. The table gives each a column.

| Column | What it is | Survives a process kill | Survives a power loss |
|---|---|---|---|
| **J** | The native journal file (`WatchJournal`): cutoff, generation, entries. Every change is tmp file → `fsync` → rename → directory `fsync` (W0a §13), so a write is old or new, never a mix. | yes | yes, once the directory sync returned; a write caught mid-way reads as the old version |
| **H** | The page's heap: `SaveSystem.currentSave` and `lastSeenSave`. | no | no |
| **V** | WebView `localStorage` as the process sees it, and as the next process reads it after a kill (OS cache; a restart does not flush and does not drop, §6.2). | yes | no: becomes **D** |
| **D** | WebView `localStorage` as it is on disk. Catches up with V at some unknown later moment. | yes | yes |
| **DI** | Data Layer items: the watch's `/mouthlife/brush/<id>`, the phone's `/mouthlife/ack/<id>`. | yes | yes (Google's store) |

**T** is the side key `mouthlife.pacer.fullBrushTimes` (`FULL_BRUSH_TIMES_KEY`), which lives in V/D
beside the save; it is shown where it matters.

**Failure kinds.**

- **K, kill:** the process dies. H is lost; J, V, D, DI are kept.
- **R, rollback:** a power loss, or a WebView write that never reached storage. V becomes D, which
  is *some earlier state* of V. Assumed prefix-consistent (§7 Q3): storage loses the newest writes,
  never an older write while keeping a newer one. J keeps its last completed write.

**Codes used in the cells.**

- Journal entry for brush A: `—` none · `R` received · `A1`/`A2` answered with `seq` 1/2 ·
  `T(a)` terminal carrying answer `a` · `T0` terminal with a zero answer · `X` the file does not
  read. Journal header: `c0`/`c1` erase cutoff (old/new), `g0`/`g1` generation.
- Save (in H, V or D): `p` without A's reward and answer · `P` with A paid and answer `a1` in
  `localWatchAnswers` (one write) · `P'` re-paid, answer `a2` · `O` the old save from before an
  erase · `F` the fresh save after an erase (cutoff `c1`, generation `g1`, answers carried over
  without `fullBrushAtMs`) · `Fp` the same with `localWatchErasePending` set.
- DI: `b` the brush item is present · `k1`/`k2` the ack item with that `seq` · `·` absent.
- T: `t` A's reminder time present · `·` absent.
- Events: **pay** = a reward is committed and `pacer:complete` emitted; **store** = an answer is
  taken from the save, nothing paid, no event; **zero** = a zero answer stored, nothing paid, no
  event.

## 2. Invariants every row must end in

- **I1** One payment per session id per save that survives. A save that lost a payment is paid
  again once per loss (§8 of the plan), never twice for one loss.
- **I2** After the next reconcile, the newest ack delivered for an id carries the answer the
  surviving save holds for it, with a `seq` higher than any earlier ack for that id.
- **I3** The save never holds a reward without its answer or an answer without its reward (one
  `writeSave`, as `commitBrushReward` already does for a phone brush).
- **I4** Nothing is paid or answered while any of these holds: persistence suspended
  (`newer-version`), storage is the in-memory fallback, the journal reads `X`, the save's
  generation changed since the drain began, `localWatchErasePending` is set.
- **I5** A terminal entry is never paid, never re-paid, never adds a reminder time, emits nothing.
- **I6** Cutoffs only move forward, in both stores.
- **I7** For every non-terminal entry whose stored answer carries `fullBrushAtMs`, T holds that
  time after the next start ("made true", step 4).
- **I8** `localWatchAnswers`, `localWatchEraseCutoffSec`, `localWatchErasePending` never reach a
  Sync Code or the backup download.

## 3. One brush, the ordinary path, every crash point

The steps, in order. A crash point `Cn` lies just after step n.

| Step | What happens | J | V (D lags) | T | DI |
|---|---|---|---|---|---|
| 0 | Watch saves A in its outbox and puts `/brush/A`. | — | p | · | b |
| 1 | `WatchListenerService` (or the plugin's enumeration) validates A and appends it. | R | p | · | b |
| 2 | The page drains: snapshot of J, then `settleWatchBrush` absorbs the stored save and checks I4. | R | p | · | b |
| 3 | Reward computed on a **candidate** clone; the one `writeSave` lands in V. | R | P | · | b |
| 4 | H takes the candidate (`assignInPlace`); T written if full. | R | P | t | b |
| 5 | `watchAnswered({id, answer, generation})`: journal synced. | A1 | P | t | b |
| 6 | The phone puts `/ack/A` seq 1; `pacer:complete` emitted. | A1 | P | t | b k1 |
| 7 | The watch applies the ack: saves its last result. | A1 | P | t | b k1 |
| 8 | The watch removes A from its outbox. | A1 | P | t | b k1 |
| 9 | The watch deletes `/brush/A`. | A1 | P | t | k1 |
| 10 | Some time after step 3, D catches up with V. | A1 | P (D = P) | t | k1 |

| Id | Crash | Kind | State at crash (J · V · D · T · DI) | Next start does | Ends with |
|---|---|---|---|---|---|
| N0 | before step 1 | K or R | — · p · p · · · b | enumeration finds `b`, appends R, path resumes at step 2 | pay once, `a1`, `k1` |
| N1 | inside step 1 | K or R | — or R (old or new, never a mix) · p · p · · · b | as N0 (if —) or N2 (if R) | pay once |
| N2 | C1 (page not open yet) | K or R | R · p · p · · · b | drain settles A | pay once; the watch shows "Sending to phone" until then |
| N3 | C3 | K | R · P · p or P · · · b | R whose id has a stored answer: **store**, `watchAnswered(a1)`, put `k1`, T made true | paid once (before the crash), no second event |
| N4 | C3 | R, D = p | R · p · p · · · b | R with no stored answer: settled as new | pay once (the first payment died with the write) |
| N5 | C3 | R, D = P | R · P · P · · · b | as N3 | paid once |
| N6 | C4 | K | R · P · P or p · t · b | as N3; adding T again changes nothing | paid once |
| N7 | C4 | R, D = p | R · p · p · · · b | as N4 (T was written after the save, so prefix rollback drops it too) | pay once |
| N8 | C5 | K | A1 · P · P or p · t · b | answered, answer present: nothing paid; own-ack reconcile finds no `/ack/A`, puts `k1` | paid once, `k1` |
| N9 | C5 | R, D = p | A1 · p · p · · · b | answered, answer **absent**: settled again, recorded as `A2`, put `k2` | pay once in the surviving save; watch gets `a2` |
| N10 | C6 | K | A1 · P · P or p · t · b k1 | nothing to do; the watch's own enumeration of `/ack/*` finds `k1` | paid once |
| N11 | C6 | R, D = p | A1 · p · p · · · b k1 | as N9: `A2`, `k2` replaces `k1`; a watch that already applied `k1` replaces its last result (same id, higher seq) | pay once; watch shows `a2` |
| N12 | C7 (watch dies) | K (watch) | A1 · P · P or p · t · b k1 | watch restart: outbox has A, enumerates acks, finds `k1`, retires A; phone sees `b` with an answer and re-puts the ack with seq raised (§7 Q2) | paid once; last result unchanged in substance |
| N13 | C9, then later | R, D = p | A1 · p · p · · · k1 | answered, answer absent: `A2`, put `k2` although `b` is gone (the phone's own reconcile); a watch that was off finds it at its start | pay once; the watch replaces its last result only if it still shows A |
| N14 | after N13's re-pay, a second rollback | R | A2 · p · p · · · k2 | settled again: `A3`, `k3` | one payment per loss (I1) |
| N15 | entry retired (30 days, or oldest of more than 200) | — | — · P · P · t · · | J drops the entry and deletes `/ack/A` | a rollback past this point is not recovered (accepted, plan §8) |

Notes on N3/N5/N6: the payment happened in the crashed process and its `pacer:complete` was
emitted there or never. Recovery stores the answer quietly, like `recoverPendingBrush` pays an
unfinished phone brush quietly. See §7 Q9.

## 4. Refusals and interleavings

| Id | Situation | J · V · DI before | Expected |
|---|---|---|---|
| G1 | Persistence suspended (the stored save came from a newer version; `isPersistenceSuspended()`). | R · newer · b | Refuse: nothing written, nothing answered, J stays R, `b` stays. The watch keeps "Sending to phone". |
| G2 | Storage is the in-memory fallback (`getStorage` returned the `Map`), shown by the write-and-read-back probe failing. | R · (none) · b | Refuse, as G1. |
| G3 | Journal reads `X`. | X · p · b | No append, no settle, no answer, no erase marker. Never treated as empty. Settles normally once it reads. |
| G4 | `SAVE_GENERATION_KEY` changes between the drain's absorb and the write (`commitBrushReward`'s check). | R · p · b | Refused, nothing written; the drain re-reads J and starts again. |
| G5 | `localWatchErasePending` set. | R · Fp · b | Refuse every settle and answer until the journal takes the erase (E6). |
| G6 | Two `watchRecords` events, or an event and an `appLifecycle` return, while a drain runs. | R,R · p · b,b | Folded into one drain; A and B each settled once. |
| G7 | A phone brush finishes (`settleBrush`) while a watch drain is mid-way. | R · p · b | One serialized path: one waits for the other (§7 Q6). Both paid once, each from the save the other committed. |
| G8 | **H03**, one full slot left today: A (full) then B (full) in one drain. | R,R · p · b,b | A pays the full slot; B gets the reward for a later brush that day; `a.full = true`, `b.full = false`. Both answers in their own writes. |
| G9 | G8 after a rollback that lost both payments (both `A1`). | A1,A1 · p · k1,k1 | Lost answered entries are re-paid **before** any received entry, in journal order (§7 Q4): A takes the slot again. If a phone brush took it meanwhile, A's answer changes and goes out as `k2`. |
| G10 | A rinse-on record while the phone now has rinse off. | R · p · b | Paid as a brush with the rinse step off (Apple's `rinseAllowed`). |
| G11 | A brush dated in the future, or more than 2 days old (`backdateLimit`, Apple uses `completedAt`). | R · p · b | Credited to today. A re-pay after a rollback days later can move the day: answer may differ (accepted), and see §7 Q1 for T. |
| G12 | Two tabs (web build only; the Android app has one WebView). | R · p · b | `absorbStoredSave` merges; `mergeConcurrentSaves` keeps this device's local fields, joined by id; no payment twice because the answer is in the merged save. |
| G13 | Erase in the same page between A's `writeSave` (gen g0) and the native handling of `watchAnswered(g0)`. | R · P · b | Either order ends in `T(a1)`: if `watchAnswered` reaches J first, A1 then the erase makes it terminal; if the erase does, it passes `a1` from the save in `answers`, and the stale `watchAnswered(g0)` is refused. |
| G14 | A resend of A (same id) after A1. | A1 · P · b | **store**: same answer, no payment; ack re-put with seq raised if `b` is there. |
| G15 | Brush item from a phone node, or under another path. | — · p · b | Ignored, not appended. |
| G16 | A record the codec rejects (unknown outcome word, bad id). | — · p · b | Not appended, no answer (Apple ignores it too); the watch keeps it until its outbox's 30 days. |

## 5. Erase Save

The steps. `c0 < c1` throughout. A crash point `En` lies just after step n.

| Step | What happens | J | V |
|---|---|---|---|
| 1 | Page reads the journal snapshot. | c0 g0 | O |
| 2 | `watchErased({cutoffSec: c1, generation: g1, answers})` — answers: the save's stored answers for J's ids. One journal write: cutoff, generation, and every entry dated at or before `c1` made terminal. Awaited. | c1 g1 | O |
| 3 | `eraseSaveAndKeptCopies`: the kept copies go, then `clearBrushNotes` (T and the paid list), `SAVE_GENERATION_KEY`, then the fresh save F. | c1 g1 | F |
| 4 | D catches up with V. | c1 g1 | F |

If step 2 fails, step 3 writes **Fp** instead (the promise to erase comes first), and every
start and return to the app retries `watchErased` (step R1); once J takes it, the flag is cleared
in a save write (step R2).

| Id | Crash or failure | Kind | J · V · D at crash | Next start does | Ends with |
|---|---|---|---|---|---|
| E1 | before step 2 finished | K or R | c0 · O · O | nothing: both stores agree on c0 | not erased, nothing half-erased; the person erases again |
| E2 | E2 (journal has c1) | K or R | c1 · O · O | J's cutoff later than the save's: carries the erase out again in the save from `c1`, answers from J's terminal entries, before any drain | erased once |
| E3 | E3 | K | c1 · F · O or F | cutoffs equal, no flag: done | erased once |
| E4 | E3 | R, D = O | c1 · O · O | as E2 | erased once |
| E5 | step 2 failed, Fp written | — | c0 · Fp · Fp | J earlier than the save: the save is **never** erased again; settlement held (G5); retry R1 | as E6 or E7 |
| E6 | E5, then R1 succeeds | — | c1 · Fp | R2 clears the flag | erased once; progress since the reset kept; settlement resumes |
| E7 | E5, R1 succeeded, crash before R2 | K or R | c1 · Fp · Fp | cutoffs equal and flag set: clear the flag, erase nothing | erased once |
| E8 | E5, then Fp rolled back | R, D = O | c0 · O · O | neither store has c1: the erase did not happen | the old save back whole; both agree |
| E9 | E5, the person keeps playing on the phone, J fixed days later | — | c0 · Fp+progress | R1, R2 | progress kept, watch rewards released |

What happens to each kind of journal entry at step 2 (and at R1):

| Id | Entry before | Becomes | Later |
|---|---|---|---|
| T1 | `A1`, dated ≤ c1 | `T(a1)`, record details dropped | resend → `a1`; never re-paid after a rollback; T not repaired; no event |
| T2 | `R`, dated ≤ c1, payment landed (answer in the save, passed in `answers`) | `T(a)` | as T1 |
| T3 | `R`, dated ≤ c1, payment not landed | `T0` | zero ack put by the native side; resend → zero |
| T4 | full brush answered ≤ c1 | `T(a)`; F carries `a` without `fullBrushAtMs` | T stays empty after the erase (`clearBrushNotes`), I5 |
| T5 | `R`, dated after c1 (the watch's clock ahead of the phone's) | stays `R` | paid into F once the erase completes (§7 Q8) |
| T6 | `A1`, dated after c1 (clock ahead) | stays `A1`; F carries its answer | answer present → nothing paid; its reward went with the erased save (§7 Q8) |

After every erase row: a restart, a resend of an old id, a new brush, and an unseen brush dated
between c0 and c1 arriving first now:

| Id | After | Resend of A | New brush dated after c1 | Unseen brush dated in (c0, c1] |
|---|---|---|---|---|
| A-E1 | E1 | stored answer from O | pays into O | pays into O (ordinary) |
| A-E2..E4 | E2, E3, E4 | terminal answer | pays into F | J appends it as `T0` on arrival (its own cutoff), zero ack from the native side; the page stores the zero silently |
| A-E5 | E5 (flag set) | held | appended `R`, held | appended `R` (J still c0), held; becomes `T0` when R1 lands |
| A-E6/E7 | E6, E7 | terminal answer | pays into F | `T0` |
| A-E8 | E8 | stored answer from O | pays into O | pays into O (ordinary, against the restored save) |

Also: a `watchAnswered` carrying `g0` after any erase that J took is refused; the settings
revision counter is not reset, so the watch accepts the reset settings.

## 6. Retention and trimming

| Id | Situation | Expected |
|---|---|---|
| M1 | 201 settlements without a restart, then a reload through the real `migrateSave`. | `localWatchAnswers` keeps every id J holds plus the newest 200 others; `migrateSave` and the merges never shorten it below 1,000, so no answer J needs is lost and nothing is paid twice. |
| M2 | An entry retires; its id is still among the newest 200 others in the save; the watch resends it. | **store** from the save, no payment. |
| M3 | An entry retires and its id has also left `localWatchAnswers`; the watch resends it. | Would pay again. Unreachable while the watch's outbox (50 records, 30 days by the watch's clock) retires first; see §7 Q5 for clock skew. |
| M4 | Retirement of an entry deletes `/ack/<id>`. | The item count stays at or under 200. |
| M5 | Merge or import of a save from another device. | This device's local fields kept, joined by id (I8); Sync Code bytes unchanged. |

## 7. Questions to settle before the fixtures are frozen

Found while writing the table; each names the rows it changes.

- **Q1 — the reminder time can differ on a re-pay (N9, N11, N13, G11).** `reminderTimeMs(brushedAtMs,
  paidAtMs)` uses the *paid* day: a brush paid on the day it was brushed gets its wall-clock time,
  one paid later gets a time in the first minute of the paid day. A rollback re-paid on a later day
  therefore makes a second, different `fullBrushAtMs`, and "made true" (I7) adds both, so T counts
  two full brushes for one. Proposed: the journal keeps the first answer's `fullBrushAtMs`, and a
  re-pay reuses it. Also proposed: `fullBrushAtMs` follows `rewardInputs.fullBrush` (as
  `settleBrush` writes T from `brush.fullBrush`), not the answer's `full` (`slotType === 'full'`),
  so a re-pay that finds the full slot taken still keeps the same reminder time.
- **Q2 — every `seq` the phone puts must be journaled before the put (N12, G14, N13).** Plan §3.3
  raises `seq` to re-deliver an unchanged answer. If that raise is not written to J first, a later
  correction computed as "journal seq + 1" can reuse a `seq` already delivered, and the watch,
  which takes an answer only for a higher `seq`, ignores the correction. Proposed: J records the
  new `seq` (synced) before any ack put, re-deliveries included.
- **Q3 — prefix-consistent WebView storage is assumed (N7, E2–E4).** Rows assume a lost write takes
  every later write with it (the save before T; the generation key before the fresh save).
  Chromium commits `localStorage` in ordered batches, which supports this, but it is not checked
  on a device. If it fails: T can survive without its save write (harmless once Q1 holds, since a
  re-pay adds the same time), and the erase rows still hold because the cutoffs, not the side keys,
  decide recovery.
- **Q4 — order at start (G9).** Proposed: lost answered entries first, then received entries, each
  in journal append order. It decides which brush gets the last full slot after a rollback.
- **Q5 — retention clock (M3).** The journal's 30 days should count from the phone's receive time,
  and the watch's from its own `at`; a watch clock behind the phone's could keep a record longer than
  the journal. Proposed: 31 days from receive time, which with M2's newest 200 others leaves no
  reachable re-payment.
- **Q6 — one guard for both payers (G7).** `settleBrush` uses a module-level `settling` flag;
  `settleWatchBrush` must take the same guard (or a shared queue), not a second flag.
- **Q7 — which generation (G4, G13, E2).** The plan names a journal generation that the fresh save
  holds "in its own write", but its list of local save fields has only the answers, the cutoff and
  the pending flag, and `SAVE_GENERATION_KEY` is a separate key written before the fresh save.
  Proposed: either add `localWatchGeneration` to the local fields, or use the cutoff itself as the
  journal generation (it only moves forward, and each erase sets a new one).
- **Q8 — entries dated after the cutoff at erase time (T5, T6).** With the watch's clock ahead,
  a brush received before the erase can be dated after it. As written, a received one is paid into
  the fresh save and an answered one counts as paid with its reward erased. Confirm, or make every
  entry received before the erase terminal regardless of its date.
- **Q9 — quiet recovery (N3, N5, N6).** A payment whose event died with the process is stored
  quietly on the next start. Confirm that no "Brushed on your watch" card is wanted then (Apple's
  `importWatchBrush` shows one each time it pays, but it never meets this case).

## 8. What this table does not cover

- The watch's own files (checkpoint, outbox, last result): W3/W4's Kotlin tests.
- Whether the sync calls behave on a real device's storage: W0a's desk note (§13) only proves they
  compile against API 36; W0b/W6 check them on emulators and a device.
- Health Connect, widgets and reminders scheduling beyond T: outside settlement.
