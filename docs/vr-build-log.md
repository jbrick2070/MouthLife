# MouthLife VR Build Log

| Task | Commit | Checks | QA | Open / Notes |
| --- | --- | --- | --- | --- |
| A0 | 4394de9 | tsc, vitest, build:quest:test, build:quest, i18n --check, smoke prewarm/iwer/budget | QA NOT RUN (claude CLI not logged in; retry at sprint end) | [H] built, not proven on a headset |
| A1 | 1ec134f, 9f400c2 | tsc, vitest, build:quest:test, build:quest, i18n --check, smoke prewarm/iwer/budget/--dist | 2 rounds, PASS | Open MINORs: add `Invalid ?tune` to `TEST_ONLY_NAMES` (in A2); `tests/questTuning.test.ts` bundle check delegates clean-checkout proof to `smoke.mjs --dist` (Rule 13 forbids skip) |
