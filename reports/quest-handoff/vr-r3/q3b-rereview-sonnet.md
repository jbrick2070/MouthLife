VERDICT: APPROVE. Every earlier finding is fixed or properly resolved. I found nothing in the fix round that blocks. Four small should-fix and nit items remain, listed at the end.

Range: `git diff 336d62f..23337a8`, 17 commits, read-only. Nothing was built or run. Scope is clean: `git diff --name-only` shows nothing outside `src/quest/`, `scripts/quest/`, `tests/quest*` and `docs/`.

## Status of earlier findings

1. **Must-fix C: `forceNoCulling` did not unculled mounds, rings and domes.** FIXED.
   - main.ts `forceNoCulling` now sets `frustumCulled = !on` on `stage.mounds.mesh` and the two `closeUp.meshes`. `cullingState` reports `selfCulled`.
   - The smoke asserts `selfCulled === 0` while forced off and `=== 3` after it is restored.
   - It adds two headings (±0.8 rad).
   - A new check requires at least 20 mound and 1 ring placements near the frustum sides, so the comparison cannot be vacuous.
   - A new Aurora dome-shell culled-vs-unculled check requires at least 2 headings with the shell straddling a frustum side.
   - Weak point: the ring floor is only 1 placement. Raise it, or note it.
2. **Should-fix D1: raggedness metric.** FIXED.
   - The metric is now the spread of the on-minus-off edge series about its median shift (`spreadOf`). That is the warp itself, and the median no longer eats the lobes.
   - Threshold 0.5 px against a measured 1.33 px gives a margin of more than 2.5×, a real one.
   - Residual: grain and rim colour still shift the colour-threshold edge slightly. The in-code claim "with no warp it is 0 by construction" is not exactly true, though I judge the effect small. It would be tighter with a warp-only toggle. Optional.
3. **Should-fix D2: grain.** FIXED.
   - The spots are now restricted to paintable cells via the new `paintable` array from `densityGrid`. This removes the old off-enamel spots.
   - The plaque is wiped by the existing `setPlaqueCleared` fixture. That hook is a Q3a name already in the regex. The pop sparks are hidden in both pictures.
   - The check needs the mean ratio ≥1.12 and at least 75% of spots individually ≥1.1. The measured share is 88–94%, so the margin is sound.
4. **Should-fix D3: pooled allocations.** FIXED, one gap found (new finding 1).
   - Mounds use pooled `MoundSite` and pop objects and swapping maps. `QuestStage` reuses its frame objects. `colonyRingPose` takes an `out` parameter. `contactShadows` reuses one list. `drawnState` is now a getter that builds on demand, so the shipping frame no longer pushes into it.
   - Correctness of the pooling holds.
     - In `PlaqueMounds.update`, `moundPops` runs on the previous frame's `shown` map before `selectMounds` refills the pooled site objects. The pop objects are copies from `popPool`. The map swap (`spare` and `shown`) is cleared before reuse. Entries at index ≥ count are never drawn, because `mesh.count = sites.length` and the bounding sphere is computed over `count`.
     - The hook copies pops with `{...p}`.
     - The `shadowList` holds references to the entity batch's own vectors, rewritten every frame and trimmed to length.
   - Not fully allocation-free: see new finding 1.
5. **Should-fix D4: non-germ near-faded batches visible at 5 m.** FIXED, with a caveat (new finding 2).
   - The check is a hide-layer diff on one frozen frame, with an own-side clear-line requirement from `xrFirstHit`. The cab is turned 0.6 rad aside, the head turns back, and the dash is hidden in both pictures. A batch that is faded out would give a zero diff, so it cannot pass trivially.
   - Caveat: absent batches are only reported, never failed.
6. **Should-fix D5: warp cap and misalignment.** FIXED.
   - The warp is capped at `QS_WARP_MAX` 0.12 (half a cell). Only red, the plaque, is read warped.
   - `surf.gba` is re-read at the true uv (`qsTrueUv`), so the seal and armour edges now sit on their cells and the dome shell's cut edge matches the armour lip.
   - The re-read sits in a non-uniform branch, but the surface texture has no mipmaps (`generateMipmaps = false`, linear filters), so implicit derivatives do not matter. The gradient taps still use the warped uv for red only, which is intended.
   - Mounds stand at true cells and the film edge is within half a cell. That is fine.
7. **Nits.** All addressed.
   - 7: `--only` prints PARTIAL, never PASS.
   - 8: stereo and per-eye budget numbers.
   - 9: projection-layer test with a fake `XRWebGLBinding`, asserting `scaleFactor` 0.9 and foveation.
   - 10: `QuestStage.dispose` calls `mounds.dispose()`, with a test that checks geometry, material and mesh dispose events.
   - 11: the skyline test no longer skips `z > 0` blindly. It identifies prop vertices by anchor proximity, asserts every other block vertex has z ≤ 0, and asserts props were found, so it is not vacuous.
   - 12: the tuft comment is added.
   - 13: mounds fade in over the last 1.5 m before the edge (see the mound checks below).

## Extras

- **A, foam flake (`soloSpark`):** sound. The solo hook empties every other particle matrix after the batch's update, inside an `if (TEST_HOOKS)`, so the pair differs only by the one spark.
- **Foam reference change (`sparkNearFade`):** this is a sound test of the fade, and better than the old one.
  - It compares the same spark from the same 0.5 m with the fade on and off. Only the fade differs, so the one-third threshold is now a direct fade test. Geometry, size and pixel-blend noise cancel; the old 3 m reference was a 4 px dot whose peak change drifted 55–209 between runs.
  - The 3 m "seen" floor of 30 stays, and the new `at05Off.anywhere >= 30` floor stops a trivially small unfaded reading from making the one-third test pass.
  - The hook fades from 0 to 0.0001 m, which is whole everywhere, restores the saved fade vector on `on`, and throws if the cab particle material is not on. It lives in an `if (TEST_HOOKS)` block.
  - Minor: if a check throws between `sparkNearFade(false)` and `(true)`, the fade stays off for the rest of the page. Wrap it in try/finally.
- **B, parity determinism:** the clock is now installed and paused at load, and Home is reached with stepped clock plus real-time waits, then an absolute `pauseAt`. Sound. Baseline-vs-baseline is still a gate.
- **E, mound look:**
  - They are now lathe lumps with an enamel-matched film shader sharing the enamel's uniform objects, a dither fade-in at the outer edge, and near scaling that sinks them to zero by 1.15 m.
  - The one-burst-per-cell rule is intact: pops depend only on the previous `shown` map and density, not on fade or scale.
  - A mound fully faded out at the edge, or sunk under the cab, still counts as shown and still pops once when its cell clears. That is correct and harmless.
  - The cap holds. `edgeM` shortens to the farthest kept mound when the cap bites. Fade only drives the dither and the scale; it never changes count, ordering or the cell sets.
  - Bounds are still recomputed after every change. `mount()` rebinds uniforms with `needsUpdate` and resets.
- **Test-only code:** `entitySpots`, `sparkNearFade` and `soloSpark` are in the `testOnly` regex, and the hooks sit inside `if (TEST_HOOKS) { ... }` blocks. The new `import type` of `NEAR_FADE_*` is erased. `setPlaqueCleared` already existed. `selfCulled` is a property key inside the hook only.
- **Scope:** clean, as above.

## New findings

1. **Should-fix: not allocation-free per mound.**
   - mounds.ts, in the `update` per-mound loop (`moundSize(s.density)` returns `{radius, height}` and `moundLook(...)` returns `{fade, scale}`).
   - Failure: up to about 512 small objects per frame at the cap, plus 256 `Math.hypot` pairs, so the comment that the update allocates nothing is untrue. V8 may scalar-replace after inlining, but that is not guaranteed on Quest.
   - Fix: give both helpers out-parameters, or inline them into the loop, and drop the second `hypot`.
2. **Should-fix: the D4 check can pass with no batches present.**
   - smoke.mjs, `fadeBatchesAt5m` consumer: absent batches only log "no X in this city". If acid pools never arrive in 40 s, and Toronto has no bridge, spring, beacon or sucrose at start, only the colony crystal check remains, and if that were absent too the whole block would pass silently.
   - Fix: require `siteInst` present (Toronto has colonies), and add a minimum count of batches actually checked, so a vacuous pass fails.
3. **Nit: held references after unmount.** QuestStage.ts: the reused `entityFrame`, `closeUpFrame` and `moundFrame` keep `session`, `cartridge` and `grid` of the last city alive until the next update. Null them in `unmount()`.
4. **Nit: mounds at the table still allocate.** mounds.ts `update` returns `[]` when not in the cab. Return a shared empty array, as `QuestStage` now does with `NO_POPS`.
5. **Nit: the culling check's ring floor is 1 placement** (see item 1 above); raise it when the Toronto route allows.
