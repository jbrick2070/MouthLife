# G2 fix round 2 re-review (739d94a..6319cff, 6 commits) - Sonnet

## Verdict: APPROVE (no must-fix; two should-fix, a few nits)

Read-only review. I ran only vitest on questShaderSmoothstep, questPrewarm and questSkyGlow: 20/20 pass. I did not run the smoke. The "0 first-use links after prewarm" proof is the smoke's prewarmRound (smoke.mjs ~6836), which needs your QA gate result.

## compileAndWait (prewarm.ts:94-108), against three r174 WebGLRenderer.compileAsync (1039-1097)

- Same waiting semantics. `renderer.compile()` is synchronous and returns the same material Set. In getProgram, `materialProperties.currentProgram` is set unconditionally (WebGLRenderer.js:1746), so every material in the set has a program straight after compile(). The poll then calls `program.isReady()` on each, the same call three makes. With KHR_parallel_shader_compile, isReady is `getProgramParameter(COMPLETION_STATUS_KHR)`, so it waits for the real link. Without the extension, `programReady` is true from construction (WebGLProgram.js:1044), so isReady is true at once. That is also what three's code reaches, because its 10 ms "give them a chance" timeout only delays a check that is always true. Dropping that delay costs nothing: no link is skipped, and a first-use stall in that case was always possible.
- A material with no program is skipped. After compile() the only way a set member has no `currentProgram` is dispose(): `properties.remove` drops its state, so `get()` returns a fresh `{}`. A material that merely has not got a program yet cannot exist at the first poll, because compile() is synchronous and sets it. A disposed material has nothing to wait for. The test "disposed meanwhile (gone: {})" would throw in the old code and passes now.
- Stale stop. `!current()` resolves the wait while some programs may still be linking. `current` is `gen === run.gen && stage.city === city && !contextLost` (main.ts:1052). It goes false when the city is replaced, the context is lost, or a newer prewarm gen is issued.
  - After a city change, the old city's scene is gone, and nothing of it is drawn.
  - After a gen bump for the same city (for example an XR session starting), the newer job calls compile() on the same materials. That is a program-cache hit, so it polls the very same programs. Nothing is left that first use must link.
  - `prewarm()` returns 'stale' before any texture upload, and the `finally` still disposes the stand-ins. Nothing half-done.
- Timers. The loop is self-rescheduling and ends on empty set or stale. After a city dispose the next 10 ms poll sees `current()` false (or the program missing) and resolves, so no timer outlives that. Same as three, there is no cancel on a lost context with a never-ready program: `current()` includes `!contextLost`, so that one is covered too.
- The `current` argument is not checked before the first poll, only after it. Harmless.
- Public type `PrewarmRenderer` (adds `properties`, `compile`) is satisfied by the real renderer in main.ts:1054. tsc is claimed clean.
- Verdict on the out-of-brief change: justified (it fixes a real page error) and does not weaken the proof. Keep it.

## Should fix

1. Glow-edge margin is thin and unexplained. After: every one of the 38 columns in both eyes reads 0->5 at the bright level (limit 6, before 0->3). It is deterministic (pinned clock, software GL, identical per column), so it is not noise riding. But the trim claims to cut only where the glow adds under 1 level, and the new hard top edge measures 5 on a summed 3-channel step (verticalStep sums |dR|+|dG|+|dB|). Most likely the hard cut puts 1-2 levels in each of three channels into one row, where the old feather spread it over rows. Either that is the explanation, or the sRGB model in `screenLevels` differs from the shader (the dial can be above 1, `brightestAt` assumes 1). Fix: add one line to the GLOW_EDGE_STEP comment (smoke.mjs:4910) saying the bright step is 5 by the summed-channel metric (trim hard edge), so the next change sees why 6 is close; or raise the limit to 8 with that note; or lower `GLOW_TRIM_LEVEL` to 0.5 and re-measure (should bring it back to about 3).
2. The "pictures unchanged" claim: before/after pictures differ in 103848 vs 102955 px between dark and bright, which is fine, but the brief asked for a before/after picture diff. I only see the two pairs in S/g2/r2/pictures; I see no diff number in the logs. State the max per-pixel difference (should be 1-2 levels) in fill.log's round note.

## Nits

- skyGlow.ts brightestAt/lerpCorner allocate in a 0.01-step loop (up to 600 steps x triangles x 3). It stops at the first bright row, so it is small, and it runs once at city build. Fine; a one-line comment saying so is enough.
- questShaderSmoothstep.test.ts UNDECIDED: the CabShell reason ("uOuterTan = tan(min(88, inner+18)), inner <= 80") is asserted only by the string, not checked. Add an `expect` on the exported constants if they are exported; otherwise leave.
- The test is genuine: a new literal reversed pair fails (checked the scanner on made-up lines); a swapped non-literal pair changes its key and fails "unknown"; unparseable calls fail. Strings-only reading means a smoothstep built by string concatenation across two literals fails parse (good, loud). Dedupe by key means a second identical undecided call passes without a new look; acceptable.
- Glow triangles went 18 -> 21 (the clip splits triangles). The fill ceiling 41.3/47.6% vs measured 35.92/41.37% is 15% headroom as asked. The saving is only 0.6-0.9 points, so the trim barely moves the fill; the log note says that honestly. Say so in the commit body if not already.

## Checked, fine

- Three fixed smoothsteps are exactly `1.0 - smoothstep(low, high, x)` with the same pair swapped: skyGlow.ts:68, cabSky.ts:93, madeWorld.ts:86. madeWorld is outside src/quest/stage but inside src/quest.
- World bake: `updateWorldMatrix(true,true)` on the skyline group, `fromWorld = inverse(parent.matrixWorld)` (identity when no parent), `toGlow = fromWorld * mesh.matrixWorld`. The glow mesh sits in `stage.group` beside the skyline group (QuestStage.ts:331-336), which is the same frame as the skyline group's parent, so the bake lands exactly where the meshes stood. The test with a moved, rotated, scaled parent and a moved group covers it.
- The trim keeps each kept vertex's colour and `tops` (the district's own top), so the feather is unchanged for kept pixels; clipUnder keeps winding and interpolates colours linearly along cut edges, which equals the rasterised original.
- Beacon core gate now requires `b.coreLeftOut.share < 1`; prints both pixels. Trough log prints max depth, tie count and over-3 count. Both as claimed.
- No new test-only names in src; `GLOW_TRIM_LEVEL` is a shipping constant. Nothing changed outside src/quest, scripts/quest, tests.
