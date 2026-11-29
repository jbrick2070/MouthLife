# Unfinished fixes from the final QA pass (kept, not applied)

**29 November:** the stage-lock patch is gone: its fix was already in `master` (commit ff5c540
holds `stageLock` for the whole of `mountStage`). The web Erase Save and joined-text patch is gone
too: it was ported by hand onto today's code in Sprint 5 of `docs/review-fixes-sprint-plan.md`.
The service-worker patch below is being finished in Sprint 6.

On 2026-11-22 the last QA pass sent eight fixers to work in separate copies of the repo. Five
finished and were checked; their work is in `master` (the "Last-pass web fixes" and "Last-pass
native fixes" commits). The session ran out of usage at 01:08 while three were still working, so
they stopped partway. **None of them was finished, tested or reviewed.** They were kept here as
patches so nothing is lost and nothing half-done ships; one is left.

Each patch is against commit `28579bd` (the code then). `master` has moved on, so expect conflicts.
To pick one up: make a branch, `git apply --3way docs/unfinished-fixes/<name>.patch`, read every
line, finish it, test it, then commit it and delete the patch from this folder.

| Patch | Meant to fix | Notes before reusing |
| :--- | :--- | :--- |
| `web-service-worker-offline-update.patch` (2 files) | Web finding 3: after an update, an installed copy of the web game can open to a blank page offline, because the new page is stored before the scripts it names. The fix stores a page only once every script and style it names is cached. Adds `tests/serviceWorker.test.ts`, which loads the real `public/sw.js`. | Every installed copy runs `sw.js`, and a mistake cannot be undone from the page. Check every changed behaviour against today's worker, run the test, and try it offline in a real browser before shipping. |
