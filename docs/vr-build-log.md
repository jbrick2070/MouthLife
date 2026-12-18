# MouthLife VR Build Log

| Task | Commit | Checks | QA | Open / Notes |
| --- | --- | --- | --- | --- |
| A0 | 4394de9 | tsc, vitest, build:quest:test, build:quest, i18n --check, smoke prewarm/iwer/budget | QA NOT RUN (claude CLI not logged in; retry at sprint end) | [H] built, not proven on a headset |
| A1 | 1ec134f, 9f400c2 | tsc, vitest, build:quest:test, build:quest, i18n --check, smoke prewarm/iwer/budget/--dist | 2 rounds, PASS | Open MINORs: add `Invalid ?tune` to `TEST_ONLY_NAMES` (in A2); `tests/questTuning.test.ts` bundle check delegates clean-checkout proof to `smoke.mjs --dist` (Rule 13 forbids skip) |
| A2 | 4d3e164 | tsc, vitest, build:quest:test, build:quest, i18n --check, smoke citybudget (15/15) + 40-obj negative test + --dist (45/45), webParity (8/8) | 1 round, PASS | Worst city view: world_2 (41.00, 9.33) S (102 calls, 239,298 tris, 47 progs). QA notes: scenePrograms matches `docs/vr-plan.md:340` per-scene cap (56) while `gameplayScene` stays mounted (`finaleSession.ts:312`); `closePic` (`finaleSession.ts:568`) frees RideWorld ImageBitmaps until G1 ref-counts `rideKit.ts`. |
| A3 | 3d059d7 | tsc, vitest (16/16 questFinaleVictory), build:quest:test, build:quest, i18n --check, smoke flight (7/7) & --dist (45/45) | 2 rounds, PASS | Flight vignette L/R edge 10.4% vs centre 0.00%, Porthole 0.00%, veil maxLum <= 7.6, 0 shaders compiled mid-flight (links 85 -> 85). |
| A4 | 5947a32 | tsc, vitest (19/19 questFinaleVictory), build:quest:test, build:quest, i18n --check, smoke q3c (25/25) | 1 round, PASS | Card/flight buttons, pointer, poke, reveal timers, and haptics suspended while presenting & away; desktop veil opens cleanly after leaving VR. |
| A5 [H] | b94ac5e | tsc, vitest (7/7 questRidePath), build:quest:test, build:quest, i18n --check, smoke flight --shots (11/11, 5 cities t=0..36s) | 1 round, PASS | built, not proven on a headset. Route <= 12.39 m/s & <= 3.52 m/s^2; all 5 city flight sheets visually verified clear of buildings. |
