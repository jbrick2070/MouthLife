# Coding task: sprint G4, "Feel and guidance": sound, a brush that answers, a goal you can see

You are the coder for sprint G4 of MouthLife for Meta Quest, a WebXR app on three.js r174. Work only
in the git worktree `/private/tmp/mouthlife-quest` (branch `quest`), from the head you find there. G1,
G2, G3 and Q3c will have landed by then, each reviewed and QA'd.

**Why:**
- The owner wants the Quest app to be really high quality, in gameplay as well as graphics.
- Fable (art and game-feel lead) and Astra (reviewer) were asked separately for the next ideas. They
  converged on the same three gaps from the seat:
  - The cab is **silent**. Q4's first headset check ("hear contact, and tell it from an
    already-clean pass") can't pass without sound.
  - The brush doesn't show **which side is on plaque**, or whether plaque is actually coming off.
  - **Nothing in the world points to the next job.** The dash line says "follow ➤ Colony!", and
    nothing points anywhere.

Read first:
- Fable's ideas, `…/scratchpad/vr-r3/ideas-fable.md`, §0–§3: the spec for G4.1 to G4.3.
- Astra's ideas, `…/scratchpad/vr-r3/ideas-astra.md`, items 1–3. Where Fable and Astra differ, this
  brief says which to follow.
- `docs/quest-cockpit.md`, `AGENTS.md`.
- The seat screenshots in `…/scratchpad/g1/`, and in the G2 and G3 folders once they exist.

## Build

### G4.1 The cab has a voice (Fable idea 1, plus Astra idea 3)

1. **One `SoundEngine`.** Use the web game's `src/engine/audio/SoundEngine.ts`. Import it; don't
   copy it, and don't change it.
   - Build it with the Quest's prefixed storage, so audio preferences never touch web keys.
   - Start it from the user gesture that starts the session.
2. **Wire the run's events to its existing cues:**
   - scrub swish, with chimes **only when cells actually come clean** (from the step's
     `actuator:scrub` read), so a pass over clean enamel sounds different from a pass over plaque;
   - colony restored, district seal, floss zip, rinse, Surge, knock-back, city complete.
   - Throttle the cues so a long scrub never machine-guns.
3. **Music: the synth music only, for now** (to keep storage down). The bundled recordings stay
   out of `dist-quest`. Prove it with a byte and file-name check.
4. **Germ approach cue (Astra 3).**
   - One soft, playful two-note cue for the nearest closing, unstunned germ within a short range,
     with enter and exit thresholds.
   - It's panned against the **viewer's head**, not the cab.
   - Cap repeats across the whole group of germs. Visual play stays fully usable with sound muted.
5. **Session life.** Audio pauses with the run (visibility, exit) and resumes with it, with no
   queued cue replayed on return. Handle the fact that `SoundEngine` mutes itself when the document
   reports hidden (`SoundEngine.ts:192`): document what happens in an immersive session, and make
   the Quest path resume correctly. The headset day confirms it.
6. **Settings.** Volume and mute live in the Quest settings, with all-ages wording. The default
   volume must be comfortable.

### G4.2 The brush answers (Fable idea 2, plus Astra idea 1)

1. **Which side is working (Astra 1).**
   - Sample three small footprints under the actual left, middle and right tuft groups while
     scrubbing. Read the mounted grid.
   - The loaded group darkens slightly and its tips flex. Over clean enamel the tufts straighten.
   - Roots stay fixed and tip travel is capped. Under Reduce Motion it's tint only.
2. **Plaque coming off (Fable 2).**
   - When `actuator:scrub` reports cells cleaned: the tufts splay and buzz, a few flecks fly, and
     the lever rattles.
   - Nothing happens on a clean pass.
   - Flecks use an existing instanced draw, and a five-point star if they're star-shaped.
3. **Streak lights.**
   - Five boom lights fill from the sim's own synergy or streak multiplier. Read it; don't copy the
     rule.
   - Inside the existing lamp instancing, so no new draw call.
   - Static under Reduce Motion.

### G4.3 A goal you can see (Fable idea 3, plus Astra idea 2)

1. **Directional colony rings (Astra 2).**
   - Split each open colony's ground ring into four world-aligned sectors.
   - At 4 Hz, sample the paintable cells inside the shared restoration radius, and send four dirt
     levels through one instance attribute.
   - Solid on the dirty side, dashed on the clean side. `site.restored` retires the ring, and the
     real restoration event always wins.
2. **Light columns (Fable 3).**
   - A thin, soft column over each colony still to restore in the current district, visible over
     hills and mounds.
   - One instanced draw. Depth-tested. Fades near the cab.
   - Budget-checked in the worst view (looking across a district with every column visible).
3. **Binnacle needle.**
   - Points at the nearest thing left to do: an open colony in this district, else the nearest
     unsealed district.
   - It replaces the "follow ➤" text line's pointer role. Keep any text the dash still needs within
     the Q3a glyph sizes.
   - It's cab-relative, so it reads correctly after snap turns.
   - It follows the no-art city too.

## Rules

- Change only `src/quest/`, `scripts/quest/`, `quest.html` and `tests/quest*.test.ts`. Shared code
  (`src/engine/` including `SoundEngine`, `src/config/`, `src/worlds/`) is imported, never changed.
  `webParity.mjs` must pass.
- No post-processing. Five-point stars only. All-ages wording. No text-heavy UI. Nothing leaves the
  device.
- The hard budget gate: ≤120 stereo calls and ≤250k stereo triangles in every row. Add a row for the
  columns' worst view. Every new visible layer gets an on/off picture check that must be able to
  fail.
- No first-use program links or texture uploads after prewarm. Extend the fresh-tour proof to the
  needle, columns, ring sectors and flecks.
- Use pinned clocks and poses, and `freezeFrame` for any geometric measurement that rides the
  probe's hover bob.
- Test-only code goes in `if (TEST_HOOKS) { … }` statements only, and every new name goes in the
  testOnly list.
- Audio checks are desk-side: spy on `SoundEngine` calls and the AudioContext graph (gains and
  panner positions). Don't judge by listening.
- One commit per item or less, each ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
  Don't push or merge.
- The Mac is short on disk space. Delete build output and big logs, and leave no servers or
  browsers running.

## Exit

- The same gates as G1:
  - tsc clean; npm test passing;
  - web build with unchanged dist names;
  - both quest builds with 0 warnings and no test-only names;
  - smoke dist-test, dev and dist, 3 consecutive passes each, run sequentially;
  - parity, 3 consecutive passes.
- `dist-quest` size before and after, and proof that the bundled music isn't in it.
- Screenshots to `…/scratchpad/g4/`, each with a before picture from the same pose:
  - the brush straddling a dirty edge, both halves;
  - streak lights empty and full;
  - a colony ring with one dirty side;
  - columns across a district;
  - the needle before and after a snap turn;
  - the no-art city.
- Report each item with its evidence (numbers against thresholds), the budget table, deviations,
  and what the headset day must confirm (especially audio in an immersive session).

---

## Changes from Astra's pre-code review (binding; they override the text above)

Astra's full review is at `…/scratchpad/vr-r3/g4-prereview-astra.md`; read it. All of its must-fix
and should-fix items are adopted. My decisions:

1. **Narrow edits outside the file list, authorized under conditions.**
   - **`vite.config.ts`, Quest modes only.** In `quest` and `quest-test`, the music plugin returns
     an empty list and doesn't serve or emit recordings. The web build's `dist/` must stay
     byte-identical: webParity passes unchanged.
   - **`SoundEngine` storage writes.** First try a Quest-local route that keeps every web byte, for
     example:
     - a Quest-only subclass or wrapper that persists through the Quest's prefixed storage;
     - calling only non-persisting gain paths.

     If no Quest-local route works, a minimal, behaviour-preserving change is allowed: setters write
     to the injected storage, which defaults to `localStorage` exactly as now. Then:
     - all web tests must pass;
     - add a unit test proving the web's default behaviour is unchanged;
     - web pixel parity must pass;
     - rebaseline byte parity only for the changed module chunk, and show that diff in the report.
   - **Germ voice.** A small additive `playGermApproach(pan)` on the existing SFX bus is allowed
     under the same conditions. Prefer pan-at-trigger.
   - State in the report exactly which shared files changed and why. I'll flag it to the owner.
2. **Audio follows the live-run gate.**
   - Unlock synchronously inside the trusted Enter VR click, before the first `await`. Playback
     stays gated until entry succeeds.
   - One live-run gate covers blur, hidden, exit, refused re-entry and successful return, building
     on Q3c's paused state.
   - On each transition: stop scrub, discard pending cues, reset approach history. No replay on
     return.
   - Exercise a visible XR session while the document reports hidden. Real audibility is a headset
     item.
3. **Germ cue frame.** Pan = the germ's direction projected onto the current viewer's right axis
   in cartridge space. Keep the viewer's orientation, not just position.
   - Test two identical approaches with the cab fixed and head yaw reversed, and read the real
     panner's signed value.
   - Also cover retreat, stun, competing germs, the global cooldown and re-arming.
4. **Scrub per sim step.**
   - Clear the step's result before `session.step` and collect `actuator:scrub` synchronously.
   - Feed `updateScrub` on every active scrub step, clean passes included, gated on real brush
     eligibility (not during a zip).
   - Set `setAmbientMode(city.mode)` and the world context on mount.
   - Chime only when `newlyCleaned > 0`, throttled. Silence after release.
   - Keep `surge:ready` and `rinse:surged` distinct.
   - Subscribe to the mounted bus and detach on remount.
5. **Synergy lights** (named that, not streak lights). Read `session.scoring.getSynergyMultiplier()`,
   with five display thresholds over the imported `SYNERGY_MIN` and `SYNERGY_MAX`.
   - Test brush only, tool alternation, and decay in sim time.
   - Under Reduce Motion the count still updates, without animation.
   - **Place them on the cab hood**, inside the existing cab lamp instancing (the boom moves every
     frame). Grow the halo capacity if needed, and count it.
6. **Needle target, in this order:**
   1. the nearest open colony in the current district;
   2. the nearest dirty paintable patch in the current unsealed district, from a coarse cached
      search;
   3. a defined point in the nearest other unsealed district.

   Stable ties. No needle once everything is done. If step 2's search isn't ready, hide the needle
   and keep the cleanup line. Keep the translated goal text at the glyph minimum. Test against
   known world coordinates, the synthetic city included, rotating head and cab independently.
7. **Budget for the columns.**
   - Rebaseline on the landed head with every earlier row kept, and add a verified
     all-columns-visible row plus projected coverage in both eyes.
   - If 120 calls or 250k triangles would be exceeded, the columns are cut first: the rings and
     needle carry the guidance. Report the cut.
   - A column-count ceiling with zero columns isn't evidence.
8. **Should-fix:**
   - Tufts: the override goes after the entity renderer writes the matrix, anchored at the root.
     Three bounded footprints at the transformed groups. Local load is kept separate from the
     step's clean count. For the frozen-pose picture proof, swap dirty sides, measure root and tip
     displacement in both eyes, and disable only the new feedback.
   - Rings: cache cells and sectors at mount, and read once at 4 Hz with the sim's cell-centre
     circle, paintability and clean threshold. An empty sector counts as clean. Record the
     worst-city cells per tick. Test compaction across a restoration between ticks.
   - Exit checks: zero recording files and bytes in both Quest builds, and zero recording requests
     during dev play. Update `allowedFiles.mjs` and `questIsolation.test.ts` to match. Each new
     prewarm-tour feature must be visibly exercised. Require a positive seal count before comparing
     cues. Isolate flecks from mound bursts and G3 glints.
   - Settings: a reachable mute and volume control in the Quest's existing settings path. If none
     is reachable in VR yet, a dash toggle on an existing control. Starting levels: master 0.6,
     music 0.35, SFX 0.7, unless the engine's defaults are already lower. "Comfortable" and
     "audible in an immersive run" are headset sign-offs.

## Added from Astra's look at the G2 pictures

- **Larger goal text (Astra 2).** The goal line is tiny, with empty card height above and below it.
  - In `fitDashText()`, try a balanced two-line fit at each size before stepping down.
  - Start the cab trial at 68 px. Keep the 46 px floor and the 14 mm Latin / 18 mm CJK physical
    minima.
  - The card stays at 0.75 m.
  - Gate: projected cap height up 25% for the Toronto goal, with no clipping, checked on the
    longest Latin and CJK goals.
  - Do this together with the needle work, since both change the dash's text.
