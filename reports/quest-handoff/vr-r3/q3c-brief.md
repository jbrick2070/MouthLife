# Coding task: Q3c, "Session life" plus two comfort rules

You are the coder for slice Q3c of MouthLife for Meta Quest, a WebXR app on three.js r174. Work only in
the git worktree `/private/tmp/mouthlife-quest` (branch `quest`). Start from the head you find there.
At that point G1, G2 and G3 will have landed: graphics sprints, each reviewed and QA'd.

**Why:**
- Q4 is the owner's first headset day. Before it, taking the headset off, opening the system menu,
  recentring, or exiting and coming back must never lose or jolt the run.
- The owner also decided two comfort rules on 2026-12-06:
  - **Gentle speed must be able to clear acid.** The calmest speed must be able to finish every city.
  - **Full eases down to Cruise in narrow passages**, the tight-space cap.

There is no headset testing. Every check is desk-side: vitest, the IWER smoke script and screenshots.

Read first:
- `docs/quest-cockpit.md`:
  - §2, the speed, height and tight-space rows, and the per-city check paragraph;
  - §4;
  - §6, row Q3c.
- `docs/quest-plan.md`, row Q3 (the "refused second session" case).
- `AGENTS.md`.
- `src/quest/main.ts`: `startSession`, `onSessionEnd`, `cab`, the `visibilitychange` handler, and
  `needsCalib`.
- `src/quest/loop.ts`, `src/quest/input/mapping.ts` (`CAB_STRAFE`, `CAB_SPEED_MPS`,
  `driveMagnitude`, `cabStick`), `src/quest/input/QuestInput.ts`, `src/quest/run.ts`,
  `src/quest/save.ts`.

## Build

### Q3c.1 Session life (docs/quest-cockpit.md §6, Q3c)

1. **Pause on XR visibility change.** `visible-blurred` and `hidden` pause the run.
   - On pause, held input is cleared: stick, scrub, grip and snap are released, and the lever and
     stick return to rest.
   - On return to `visible`:
     - no time jump, and the first frame back takes 0 steps;
     - every control must return to neutral before it acts again, as on the Y switch;
     - a dash line says the run is paused while blurred, and clears on return.
2. **Recenter.** Handle the reference space's `reset` event (the Quest's system recenter). It
   re-takes the seat: eye height back to the cab's eye with the 0.8 m floor rule, and the cab
   heading preserved.
   - A recenter at the table re-fits the table pose.
   - No visible jump except the comfort fade (150 ms, the same fade as Y).
   - Also add a desk-testable recenter path that the smoke can drive under IWER, without a new
     visible button.
3. **Exit and re-enter keeping the run.** Ending the session (Exit, headset off for good, or the
   system ending it) keeps the live run, with the same session object, rescue clock, zip, awards
   and save. Re-entering puts you back in the cab at HYDRA-1's position and heading, parked, with
   held input cleared.
   - A zip in flight at exit resolves exactly once.
   - A refused or failed second `requestSession` leaves the run paused, not lost, and says so on
     the 2D page.
   - Do it twice in a row in the smoke.
4. The save keeps working across all of the above, with no double award and no lost award.

### Q3c.2 Gentle clears acid (owner decision)

- Today Gentle's sideways speed is 3.5 m/s × `CAB_STRAFE` 0.6 = 2.1 m/s. Acid's slow factor
  (`ACID_POOL_SLOW_MULT`) takes it below the sim's scrub or sweep threshold, so strafing in an acid
  pool at Gentle doesn't clean.
  - Find the real threshold and factor in the sim. **Import them; don't copy numbers.**
  - Check every tier at every supported cab scale (0.8, 1.0 and 1.25 m per unit), because metres
    per unit change sim units a second.
- **Fix it Quest-locally.** Keep the tiers' forward speeds. Give each tier a sideways floor so
  that strafing in acid stays at least 10% above the threshold, at every tier and scale, in sim
  units, after the ramp. Shared game rules (`src/engine/`) do not change.
- If a tier can't meet it at some scale without exceeding its forward speed, report that rather
  than hiding it.
- Unit tests:
  - a table over tier × scale × {open ground, acid} × {forward, sideways, diagonal};
  - a test that fails if `CAB_STRAFE` or the sim's constants change so that any cell drops below
    threshold × 1.1.

### Q3c.3 Tight-space ease (docs/quest-cockpit.md §2, "Tight spaces")

- In narrow passages, Full eases down to Cruise.
  - Narrow means alleys and gaps between walls narrower than a set width, measured from the
    cartridge's walls (`cab.walls`) and HYDRA-1's footprint.
  - Use separate enter and exit distances, so it never pulses.
  - Ease over the same ramp times as the speed ramp; no step change.
  - Gentle and Cruise are unaffected.
- The dash's speed jewel shows the capped state, a non-text cue.
- Deterministic: computed from geometry, not frame rate.
- Tests:
  - unit tests on a synthetic corridor: enter, hold, exit, and a slalom with no pulsing (at most
    one change per crossing);
  - a smoke drive at Full through a real Toronto alley and a Tokyo gap, checking speed in sim
    units against Cruise ± 5% inside and Full again after the exit distance.

### Q3c.4 The per-city check (docs/quest-cockpit.md §2)

- An automatic check for every shipped cartridge and the synthetic city, at Gentle, Cruise and
  Full. Each city's timed mechanics must be completable:
  - Tokyo's acid clock, and Pulp Rescue's 90 s;
  - "sweep speed stays above the threshold in an acid pool and along walls", with the real strafe
    floor and the tight-space cap applied.
- Use the sim headless where you can (vitest), and the smoke for one real-input drive per tier.
- A failure names the city, tier, route segment and measured speed.

## Rules

- Change only `src/quest/`, `scripts/quest/`, `quest.html` and `tests/quest*.test.ts`. No shared
  code changes. `scripts/quest/webParity.mjs` must keep passing.
- Don't change the tiers' forward speeds, the Q3a cockpit constants, the eye floor, or the visuals
  from G1–G3.
- Test-only code goes in `if (TEST_HOOKS) { … }` statements only. Add every new test-only name to
  the smoke's testOnly list.
- Use pinned clocks and poses, and `placeCab` with the sim held.
- The hard budget gate still holds: ≤120 stereo calls and ≤250k stereo triangles, all rows.
- All-ages wording, and dash text within the Q3a glyph sizes. Five-point stars only. Nothing
  leaves the device.
- One commit per item, each ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
  Don't push or merge.
- The owner's Mac is short on disk space. Delete your build output, temporary files and big logs,
  and leave no servers or browsers running.

## Exit

- tsc clean; npm test passing.
- Web build with unchanged dist names apart from the stamped index.
- Both quest builds with 0 warnings and no test-only names in `dist-quest`.
- Smoke dist-test, dev and dist: 3 consecutive passes each, run sequentially.
- Parity: 3 consecutive passes.
- Report:
  - each item with its evidence: numbers next to their thresholds;
  - the Gentle/Cruise/Full × scale × acid table before and after;
  - the tight-space enter and exit distances chosen, and why;
  - the per-city check results;
  - deviations;
  - anything the headset day (Q4) must still confirm.

---

## Changes from Astra's pre-code review (binding; they override the text above)

Astra's full review is at `…/scratchpad/vr-r3/q3c-prereview-astra.md`; read it. All of its must-fix
and should-fix items are adopted. My decisions:

1. **The sweep target, in sim units.**
   - The threshold is 1.5 cartridge units a second, inclusive, measured from the real XZ
     displacement after collision. Acid multiplies velocity by 0.70.
   - Target: a moving sweep of **≥1.65 u/s** with the stick settled at full deflection, in every
     tier, at every scale (0.8, 1.0, 1.25), in acid, forward, sideways and on normalized diagonals.
   - This includes Cruise at 1.25, which also misses today (1.512).
2. **How the floor reaches the sim.**
   - Keep the forward magnitude `k = driveMagnitude(tierMps, metresPerUnit)`.
   - The lateral coefficient is `max(CAB_STRAFE × k, 1.65 / (PROBE_MOVE_SPEED_at_full × 0.70))`,
     computed from the imported constants, applied before heading rotation and the ramp, and scaled
     by analog deflection (neutral stays 0).
   - Test real `probeSpeed` through `QuestInput.command()` and `WorldSession.step()`. Replace the
     existing test that expects two failures.
3. **Tight-space cap: defining narrow.**
   - Narrow is measured between opposing faces with an overlapping passage length. Gum walls used
     by collision count as well as `cab.walls`. Free width = the gap minus HYDRA-1's diameter
     (1.30 u).
   - Default: narrow when the free width is below 1.5 u over at least 1.0 u of overlap. Enter
     1.0 u before the narrow segment; release 2.0 u after it.
   - Tune these only with a stated reason, and report the final values, plus which walkable
     corridors in each city they cap.
   - The named Toronto alley and Tokyo gap are impassable (0.90 u, which is narrower than
     HYDRA-1), so they're used only for the approach, zip and release check. The speed check uses a
     verified walkable corridor per city, or a synthetic corridor if a city has none (say so).
   - Each crossing must show the cap engaging **and** releasing.
4. **Cap easing is its own fixed-step transition**, separate from the start/stop ramp.
   - Test the slow-down and the speed-up while the grip stays held, each with a non-empty settled
     window.
   - Compare `WorldSession.probeSpeed` against scale-adjusted Cruise and Full.
5. **Dash cue.**
   - Keep the three jewels' meanings (Surge, floss, city).
   - Add the capped state as a small amber pip beside them, inside the existing lamp instancing, so
     no new draw call.
   - Check its rendered capped and uncapped looks with Full requested in both cases.
6. **Session exit has its own paused state.**
   - `onSessionEnd` no longer unpauses. The preview keeps rendering while the run stays parked
     through exit, failed requests and setup.
   - Resume only when the new session is ready, visible, and has a pose.
   - Keep the cab's snap heading separately from `probeFacingRad`.
   - Define re-entry from the table, under Reduce Motion, and in passthrough (which selects the
     table today: keep that, and state it).
   - The same `WorldSession` survives across sessions.
7. **Lifecycle tests:**
   - blurred and hidden;
   - held movement, scrub, grip and snap, then release, then re-actuation behind the neutral gate,
     including controllers absent at first;
   - two same-page re-entry cycles with fresh clicks;
   - a one-shot injected `requestSession` rejection (test-only hook), checking the paused 2D status
     and then a successful retry.
8. **Recenter through the real reference space.**
   - Attach `reset` to `renderer.xr.getReferenceSpace()` after setup, and remove it on end.
   - Drive it with IWER's `recenter()` from a displaced, turned head, so that ignoring the reset
     fails.
   - Cab: the drawn eye returns to the calibrated seat, respects the 0.8 m floor, and keeps the
     heading.
   - Table: define the expected board pose relative to the new head.
   - Check the transition frame by frame without calling Y.
9. **Per-city check with observable success.**
   - Enumerate the registry plus `FUTURE_CITY` through the production mode selector. Drive
     deterministic waypoint routes through the real Quest input, cap and fixed-step sim.
   - Tokyo: witness a sip and a player-caused buffer or sugar cutoff.
   - Pulp Rescue: `mission:complete.won === true` within 90 sim seconds.
   - Wall speed on a specified sliding trajectory.
   - Mark absent mechanics as absent.
   - "Gentle can finish every city" needs real winning routes per city. If a full winning route is
     too heavy for vitest, run it once per city in the smoke at Gentle and report the times.
10. **Zip and award continuity are falsifiable.**
    - Exit during a confirmed in-flight zip. Across the gap, sim time, the zip and the session
      identity are unchanged. After re-entry, exactly one landing at the expected endpoint.
    - Cross a real award boundary across an exit, and compare the save delta with one uninterrupted
      run.
    - Use `placeCab` only for setup.
