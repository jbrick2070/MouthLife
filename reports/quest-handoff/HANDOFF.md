# MouthLife Quest: handoff to agy and codex (Claude is paused until Fri 2026-12-11, 5 am)

## Where things are
- **Code:** git worktree `/private/tmp/mouthlife-quest`, branch `quest`. It is local only: never
  push or merge; the owner decides.
- **Accepted:** G1 (cdf8c81), G2 (6319cff). All gates were green at 6319cff: vitest 4699 passed /
  3 skipped, dist-test 345 ×3, dev 339 ×3, dist 39 ×3, parity 7/7 ×3.
- **In progress: G3**, "Things in the street" (generated 3D props).
  - b1a8585: the G2 carry-over items (done).
  - a96dc43: **an unfinished WIP commit.** The coder stopped partway. Its new files are
    convertProps.mjs, src/quest/assets/, streetProps, propPlacement, propRoutes, propShapes,
    ambientMotes, and tests. **None of it is reviewed or QA'd.** Check `git diff 6319cff..a96dc43`
    against the brief before going on.
- **This folder** (durable copies, because /private/tmp can be wiped on reboot):
  - `vr-r3/`: every brief and review.
    - `g3-brief.md` is the current task. Read ALL of it: the appended sections at the end are
      binding and override earlier text.
    - Next come `q3c-brief.md`, `g4-brief.md` and `seat-polish-queue.md`.
    - `headset-day-list.md` holds the things only a headset can check.
  - `comfy3d/game/*.glb` plus `comfy3d/README.md`: the prop models and their licence notes.
  - `g2/`: the accepted G2 pictures and the budget and fill logs. `g3-partial/` holds the G3 coder's
    partial shots and probes.
  - `qa-template.sh`: the full QA gate script. Copy it, set `Q=` to a new folder and `S=` to a
    folder that holds `vr-r3/web-dist-baseline.txt`, then run it.

## The order of work
G3 (finish) → review → QA → fixes → Q3c → G4 → seat-polish sprint. The protocol for each step: code →
an independent exact-diff review → the full QA gates → fix rounds until clean. Small review findings
with no must-fix go into the next sprint's brief.

## The rules (all binding)
- Change only `src/quest/`, `scripts/quest/`, `quest.html`, `tests/quest*.test.ts`, plus the
  compact assets G3 allows. Shared web code (`src/engine`, `src/config`, `src/worlds`) is never
  changed unless a brief authorizes it, and `scripts/quest/webParity.mjs` must pass.
- Test-only code goes inside `if (TEST_HOOKS) { … }` statements only, and every test-only name goes
  in the `testOnly` regex in `scripts/quest/smoke.mjs`.
- The hard budget: ≤120 stereo draw calls and ≤250k stereo triangles in every budget row.
- Five-point stars only (never four-point sparkles). All-ages wording. No post-processing. No
  headset testing.
- **The exit gates:**
  - `npx tsc --noEmit`; `npx vitest run`;
  - `npm run build` (dist names unchanged apart from the stamped index);
  - `npm run build:quest` and `npm run build:quest:test`, with 0 warnings and no test-only names in
    `dist-quest`;
  - smoke `PLAYWRIGHT_DIR=/private/tmp/pw node scripts/quest/smoke.mjs --dist-test`, then the same
    without a flag (dev), then `--dist`: 3 consecutive passes each, one at a time;
  - `node scripts/quest/webParity.mjs`, 3 passes.
- Fix flaky checks at their cause; never loosen a threshold without a measured reason.
- Commit in small steps on `quest`, with a clear message.
- The Mac is short on disk. Delete `dist`, `dist-quest` and `dist-quest-test` and big logs after a
  run. Leave no servers or browsers running. Keep `/private/tmp/pw` (the Playwright browsers).
- The 5080 PC (`ssh jeffr@10.55.0.1`) is only for 3D model work, in `C:\tmp\mouthlife-3d`. Stop any
  ComfyUI you start.

## Tools
- **codex as reviewer**:
  `codex exec -m gpt-6.2-astra --sandbox read-only -- "…" </dev/null`. Add pictures with one
  `-i "a.png,b.png"` before `--`.
- **codex as coder** (owner OK, 2026-12-08: codex can run the whole loop too):
  `codex exec -m gpt-6.2-astra --sandbox workspace-write -C /private/tmp/mouthlife-quest -- "…" </dev/null`.
  Use whichever of agy or codex didn't write the code as the reviewer.
- **agy** (owner, 2026-12-08: agy can do everything Claude does here): agy runs the whole loop as
  coordinator, coder and QA (it runs the shell, tests and git), and uses codex as the independent
  reviewer. As a read-only advisor:
  `agy --mode plan --sandbox --model gemini-4-neon-high --add-dir /private/tmp/mouthlife-quest -p "…"`
  (with `-p` last).

When Claude is back, point it at this file and at the state of the `quest` branch.
