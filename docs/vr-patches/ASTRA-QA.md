READ-ONLY. You are the last reviewer before MouthLife goes to its public website: the flat web game and the Quest edition. Read the repo in this folder. Don't edit, commit, push, build, start servers or open browsers: a timed browser sweep is running on this machine. Plain reading commands are fine.

Read first: AGENTS.md; docs/vr-sprint-plan.md sections 1 to 3 and 16; docs/vr-build-log.md (the open items); docs/vr-assets.md. They are background, not proof: trust the code.

Review the whole repo except native-apple/, the Android and Windows packages, and node_modules. Look hardest at what changed since 992085f (git diff 992085f..HEAD), and at how the parts meet:

1. Player bugs in VR: controllers, hands, left-handed, one-handed, look-and-pinch; Home, prologue, first city, rush, flights, pause, leaving and entering VR half way, a lost WebGL context, a save that cannot be written, offline.
2. Player bugs in the flat game, above all from the 2D true-up: look, loading, memory, older devices, both themes, saves and Sync Codes unchanged.
3. Hard limits: 120 calls, 400,000 triangles and 56 programs for both eyes; nothing compiled or uploaded in play; nothing allocated every frame; every texture, material, sound and listener freed once; under 3 flashes a second, worked out from the constants; the view never rolls or tilts by itself.
4. Privacy: hand and head positions older than one second anywhere in memory, stored or sent; any request to another site beyond the songs; erase clears every Quest key.
5. Checks: tests weakened, skipped or unable to fail; names missing from scripts/quest/smokeChecks.json; rounds in GPU_ROUNDS that should not be there; claims in the log that the code does not support.
6. Text: words a player sees that skip translation, or that are wrong, unclear or say the game is for children.
7. The website: public/sw.js, the build for the pages, the deploy workflow, file sizes, licences in docs/vr-assets.md.

For every finding give: a number; BLOCKER, MAJOR or MINOR; file and symbol; what goes wrong, when, and how you know; the exact fix, as a patch or before-and-after code that can be applied as it is; and the test that would fail without the fix. If you are not sure, write UNSURE and say what would settle it. Leave out praise and style. Order them by how much a player would mind.

After the findings, list what you did not look at.
The last line must be exactly "VERDICT: PASS" (no BLOCKER and no MAJOR) or "VERDICT: FAIL".
