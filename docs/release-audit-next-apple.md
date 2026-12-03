# Release audit and next Apple sprint

Status: planned; none of these checks are recorded as passed.

## Starting point and build identity

- Work from the current GitHub `master`, not an old checkout. At planning time its head is `edfa1de0c64b345bc921acac60c834725e7ac64e`; re-check the remote head at sprint start and before release. Integrate the rinse fix from this branch without overwriting newer work.
- GitHub records version 1.0 build 12 as submitted and later approved for iPhone/iPad, and 1.0.1 build 14 as submitted for review. These are project records, not verification of the binary installed on any particular device. Confirm versions, build numbers, App Store Connect state, and the exact archive/source commit; do not infer binary contents from Git alone.
- Compare the actual live build's source/archived provenance with the proposed release commit, including changes already in 1.0.1. Enumerate user-requested features and review fixes from commit messages, sprint plans, tester briefs and release notes. For each: request, source commit, shipped version/build if verified, expected behavior, actual result, and pass/fail/unknown. Trace any reversals and get owner decisions for genuine conflicts. A diff alone does not prove the binary contains or executes a change.

## Required device checks

- On a clean installation of the candidate build on a physical iPhone: start the first brush; confirm the Apple Health offer appears before the timer. Test yes, no, interruption and returning; verify the timer starts after the answer and a permitted completed brush appears in Health. Check denial and previously authorized paths without claiming existing system permissions have reset.
- Reproduce the reported missing prompt on the existing App Store installation before resetting anything. Record app version/build, whether TestFlight or an earlier app was installed, previous Health decisions and observed screens; review the one-time flag and permissions. Preserve the user's health data and app progress.
- Fluoride rinse: a new installation defaults on, can turn it off and back on without a grown-up question, retains age and label guidance, and performs the expected rinse step. Check a previously saved on and a previously saved off choice across upgrade, app restart, and paired Watch settings; document that existing explicit choices remain intact.
- Audit the remaining owner requests and material fixes across onboarding, brushing/floss/rinse, voice and accessibility, Health, watch sync, saves, widgets, game and settings. Prioritize paths affected by changes since the live build. Test normal and interrupted flows, not just source presence.
- Check iPhone, iPad, Apple Watch and Mac as applicable; record device, OS, exact build and results. Run `swift test`, iOS and macOS Release builds, and any relevant web/Android parity tests. A Windows checkout cannot substitute for Apple builds or physical-device Health/Watch checks.

## Release gate

Record the exact Git commit and archive/build uploaded, the result of each required check, unresolved issues and owner decisions. Do not mark the audit complete or upload a replacement build based solely on a code diff. Determine whether the fixes belong in a replacement 1.0.1 build or the next App Store version based on actual App Store Connect status; use 1.0.2 only if that is the intended next version.

## Cross-platform parity and unfinished work

- Inventory local Git stashes, uncommitted changes, unmerged branches and other active development machines or worktrees without applying or discarding them. The older Windows checkout inspected on December 2 has no local Git stashes, but that does not establish whether any exist on the Mac or elsewhere. Compare candidates with the latest source and released builds; catalog language and bug fixes as included, missing, superseded or needing review.
- Retest the rinse default and saved choices on web and Android as well as Apple, including storage unavailable and erase/reset. Verify translations for all supported languages and keep user-facing wording in sync.
- Display the actual installed version and build in Android settings using Android package metadata, and identify the deployed web build separately. Do not substitute the web package version for Android's native versionCode/versionName. Apple settings reads its actual bundle version and build.
- Investigate Android health integration independently: verify current platform APIs and actual support for toothbrushing before proposing any mapping. Do not assume feature parity or collect health data without consent.
