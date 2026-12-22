# Version 7: what to apply, and how to start

For the coder of MouthLife VR (agy), 19 December 2026. The plan is section 16 of `docs/vr-sprint-plan.md`. This file
holds the patches, the exact commands and the two messages that start other agents. Claude wrote it; the two patches
were built and run in a copy of `6fa67841`. Everything else in version 7 is a plan: not built, not run.

## 1. The start message (the owner pastes this)

```text
Carry on as lead coder of MouthLife VR. The repo is /Users/jab/MouthLife, branch master. Sprints A to F are done. Now do everything that is left, from G1 to the push, as section 16 of docs/vr-sprint-plan.md says (version 7). Keep replies short. This same message starts the run and restarts it; it replaces START-AGY.md.

Check first:
- You are on master. If git status shows only docs/vr-sprint-plan.md and new files in docs/vr-patches/, that is the plan itself: commit those as "VR plan v7". If the only changes are your own half-done task, finish or undo it. Anything else: change nothing, tell me, and stop.
- If docs/vr-build-log.md already has "step" entries from version 7, carry on after the last one, as 16.12 says.
- No other agent is working in this folder. The one in .claude/worktrees/apple-models is not yours: leave it alone.
- Use PLAYWRIGHT_DIR=/Users/jab/stageforge-agents in every shell.
- These answer: claude -p --model claude-sonnet-5-6 'Reply with only: ready' </dev/null ; codex exec -s read-only -m gpt-6.3-astra 'Reply with only: ready' </dev/null ; ssh jeffr@10.55.0.1 "curl -s http://127.0.0.1:8199/queue". If one does not, tell me in your first reply and carry on.

Read AGENTS.md, then sections 1 to 3 and all of 16 of the plan, then docs/vr-patches/APPLY-V7.md and NOTE-models.md. Read each task in sections 11 to 13 when you get to it. Where they differ, section 16 wins.

Who does what:
- You write the code, run the checks and make the commits. Sonnet 5.6 reviews every task and batch with scripts/quest/sonnetQa.sh. Codex Astra 6.3 reviews the whole repo once, in step 9.
- You may make Meshy models with its script, as NOTE-models.md says, down to 150 credits. Never buy any. Never open the key.
- You may push once: at the very end, to origin master, after "GATE PASS: final"; 16.10 says which two files may still change after it. I approve that push. It puts the website live. If the website's own checks then fail, you may push one repair after the final gate has passed again. No other push, no force, no rebase, no --no-verify. Send nothing to any store.

Never weaken, skip or delete a check. A fix counts only when the check that failed has passed again. I am not at a headset: log [H] tasks as "built, not proven on a headset".

Don't stop to ask me about small things: decide, log it and carry on. After each step, tell me in two or three plain sentences what a player will now notice, what the checks and reviews said, and what you skipped. At the end give me docs/vr-headset-test.md and a list of everything open, skipped or not proven.

Start with step 0 now.
```

## 2. Step 0: the two patches

From the repo's top folder, with the plan committed and nothing else changed. If the second command already gives the
four lines below, the patches are in: skip the first.

```bash
git am docs/vr-patches/V7-1-brush-boom.patch docs/vr-patches/V7-2-tooling.patch
```

```bash
git rev-parse HEAD:src HEAD:scripts HEAD:tests HEAD:.github
```

The four lines must be these, in this order:

```
c0572b8e1056c0b5e4d7757d08ef1c9a867d2095
9093b943708bc6db33d96b441718dcebfbdef4b0
2a489ccfd3d21319c1c48570cf3eb7affbd2dca0
0d5b640c56f099762b5a7a6c5ad80a195d32ab14
```

If they are, this is exactly the code that was tested, and no check below needs to run again. If `git am` stops, run
`git am --abort`, find what changed since `6fa67841`, and apply by hand with `git apply -3`; then the tests do need to
run: the quick checks and `scripts/quest/gate.sh gate`.

| Patch | What it does |
| --- | --- |
| `V7-1-brush-boom.patch` | **The last open failure of sprint F.** "A frozen frame draws the same twice" still failed on `fae14dc8`: the brush boom went on swinging in a frozen picture. It also fixes what players would meet: turning only the head, with the hand still and the trigger held, counted as brush strokes and swung the boom. A stroke now has to move the hand both in the cab and relative to the head. Three new tests; the one for a still hand fails on the old code |
| `V7-2-tooling.patch` | `smoke.mjs --jobs`, `--rounds`, `--write-checks` and `smokeChecks.json`; `--dist-test --only` now really picks rounds (it ran the whole sweep before), every whole run includes `uikit`, and `--dist` has its list of names too; `gate.sh`; `scripts/quest/relief/relief.sh` for Tatami; `sonnetQa.sh` in a copy of its own, with an exact verdict; `deploy-pages.yml` fetches the whole history |

**Tested with both patches, on this Mac:**

| Check | Result |
| --- | --- |
| `gate.sh gate`, the whole command | `GATE PASS`, 26 min: builds, unit tests on two Nodes, `--dist` 46/46, `ending` and `uikit` 18/18, `--dist-test` 588/588, pages, parity |
| `--dist-test --jobs 2`, three more times | 584/584 in 20, 21 and 22 min (before `uikit` joined); the run before them found the brush boom |
| Dev server, whole, `--jobs 2` | 587/587 in 21 min |
| Names against the old one-browser run of sprint F | the same 480 names, none missing |
| Unit tests | 5,399 passed, 1 skipped (it was skipped before) |
| `gate.sh rounds gum,prewarm` | 19/19 in a copy, 87 s |
| `sonnetQa.sh` on F2 and on sprint D | exact verdicts, exit 0, copies removed. Changed after the gate (it takes a last commit now), so it was tried again by itself |
| `relief.sh` with `plaque_reference.jpg` | the shipped tile again, 2 min 20 s |
| **Not tested** | `gate.sh final`, `reference` and `long`; `deploy-pages.yml` on GitHub; anything on a headset |

**Why the deploy file changes.** The push of sprint F failed on GitHub in `tests/questVrText.test.ts`: the test reads
an older commit and GitHub fetches only the newest. The website therefore still shows the version before it.

**What `--jobs 2` does.** Every round gets its own process and page. 24 rounds that gave the same answers on the Mac's
GPU run there, one at a time. The others share two software browsers with five threads each. One round that is timed
by the clock runs last, alone. A round that fails is run once more, alone and in software, and only that counts. Five
browsers at once were tried: the rounds failed, because one software browser already uses ten cores.

Then do the rest of step 0 as 16.3 and 16.5 say (F-close, its rounds, the orders of 16.7), and
log: "sprint F closed: whole `--dist-test` passed on the
patched code (Claude, APPLY-V7.md)".

## 3. Commands used again and again

```bash
scripts/quest/gate.sh rounds citybudget,street,prewarm
```

```bash
node scripts/quest/smoke.mjs --dist-test --only citybudget --jobs 2
```

```bash
node scripts/quest/smoke.mjs --only ending
```

```bash
scripts/quest/sonnetQa.sh G2 <commit before G2>
```

```bash
scripts/quest/gate.sh gate
```

With `--dist-test`, `--only` takes round names, needs `--jobs`, and needs `npm run build:quest:test` first. Without it, the
dev server's blocks. One sweep at a time: a second one refuses to start and names the first one's process. `--only`
prints PARTIAL: it is for finding and fixing, never the gate.

## 4. Tatami, on iDream

```bash
scripts/quest/relief/relief.sh assets-src/vr/street/enamel_reference.jpg enamel_relief
```

The server must answer on port 8199; `C:\tmp\mouthlife-3d\start_tatami.cmd` on iDream starts it. The script only adds files
there. What the three reference pictures should show is in 16.7.

## 5. Step 9: Astra's QA

In a copy, so that fixes can start while it reads:

```bash
git worktree add --detach "$TMPDIR/mouthlife-astra" HEAD
```

```bash
(cd "$TMPDIR/mouthlife-astra" && codex exec -s read-only -m gpt-6.3-astra -o /Users/jab/MouthLife/reports/vr-qa/astra-final.md - < docs/vr-patches/ASTRA-QA.md)
```

```bash
git worktree remove --force "$TMPDIR/mouthlife-astra"
```

The question is `docs/vr-patches/ASTRA-QA.md`. If Astra stops early or its last line is not a verdict, run it once more.
After the fixes, send it `git diff <commit it read>..HEAD` with its own findings and the words "Are these findings
closed? Is anything new wrong?".
