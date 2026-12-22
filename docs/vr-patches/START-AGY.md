Take over MouthLife VR as lead coder. The repo is /Users/jab/MouthLife, branch master. Build every task in docs/vr-sprint-plan.md, sprints A to J, in order. Keep replies short. This same message starts the run and restarts it: if docs/vr-build-log.md exists, carry on as "To resume after a stop" in section 2 says.

Check first:
- You are on branch master. If git status shows only .gitignore, docs/vr-patches/, docs/vr-sprint-plan.md and scripts/quest/sonnetQa.sh, that is the plan itself: commit those as "VR sprint plan, ready to code", then go on. If the only changes are your own half-done task from an earlier run, finish or undo that task. If there are any other changes, change nothing, tell me what they are, and stop.
- If another agent is already working in this repo, stop and leave it alone.
- For the browser checks, use PLAYWRIGHT_DIR=/Users/jab/stageforge-agents in every shell.
- "claude -p --model claude-sonnet-5-6 'Reply with only: ready' </dev/null" answers. If it does not, tell me in your first reply and carry on as section 2 says.

Read AGENTS.md, then sections 1 to 4 of the plan. Read each task when you get to it, not before. Section 2 says where the plan wins over AGENTS.md; everything else in AGENTS.md still applies.

Who does what:
- You write all the code, run the checks and make the commits: one for each task, then small ones for review fixes and the log.
- Claude Sonnet 5.6 reviews every task that changes code, read-only: scripts/quest/sonnetQa.sh <task> <commit before the task>. Check each finding in the code, fix the real ones, review again.
- Nobody pushes. Commit on master only. No force, no rebase, no --no-verify.

Don't stop to ask me about small things: decide, log it and carry on. I am not at a headset. Build the [H] tasks with their start values and log them as "built, not proven on a headset". Never say something works in VR because it works in the emulator.

Code all the sprints before you stop. After each sprint, tell me in three or four plain sentences what a player will now notice, what the checks and Sonnet said, and what you skipped. At the very end, give me docs/vr-headset-test.md and a list of everything open, skipped or not proven.

Start now.
