You are taking over the MouthLife Meta Quest VR work while Claude is paused (until Fri 2026-12-11).

1. Read /Users/jab/MouthLife/reports/quest-handoff/HANDOFF.md in full. Then read
   vr-r3/g3-brief.md in the same folder, ALL of it: the sections appended at the end are binding
   and override earlier text.
2. Work only in the git worktree /private/tmp/mouthlife-quest, branch `quest`. Commit there in
   small steps. Never push or merge.
3. **First job: finish sprint G3.**
   - Commit a96dc43 is unfinished, unreviewed work from the previous coder. Check
     `git diff 6319cff..a96dc43` against the brief: keep what is right, fix what is wrong, and
     build what is missing.
   - Meet every exit gate in HANDOFF.md: tsc, vitest, the web build, both quest builds with no
     test-only names, smoke dist-test/dev/dist at 3 consecutive passes each, run one at a time, and
     webParity 3 passes.
   - Put the seat screenshots, each with a before picture, in
     /Users/jab/MouthLife/reports/quest-handoff/g3/.
4. Then get an independent exact-diff review of 6319cff..HEAD. Use the other CLI: codex
   (read-only) if agy wrote the code, or agy (`--mode plan`) if codex did. Do fix rounds until it
   approves and every gate is green.
5. Then do the same for Q3c (vr-r3/q3c-brief.md), then G4 (vr-r3/g4-brief.md), then the
   seat-polish sprint (vr-r3/seat-polish-queue.md: write its brief first and have it reviewed).
6. After each accepted sprint, write a short report, `<sprint>-report.md`, in the handoff folder:
   - the commits;
   - the gate results;
   - the budget table;
   - deviations;
   - anything for vr-r3/headset-day-list.md.
7. Follow every rule in HANDOFF.md:
   - five-point stars only;
   - all-ages wording;
   - the ≤120 stereo calls / ≤250k stereo triangles budget;
   - test-only code inside `if (TEST_HOOKS)` only;
   - shared web code unchanged;
   - delete the dist folders and big logs after runs (the disk is tight);
   - leave no servers or browsers running.
   Stop and ask the owner if a decision is needed.
