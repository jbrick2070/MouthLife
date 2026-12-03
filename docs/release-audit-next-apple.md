# Release audit and next Apple sprint

Status: source audit and web regression suite completed for this draft. Device and Apple Release build checks are pending.

Local checks passed: 987 web tests, the production web build, and Capacitor Android asset sync. A browser check confirmed the web version label, fresh rinse default, both saved choices after reload, and the Android version label with a simulated bridge. The native Android compile stopped before compilation because Gradle could not download its distribution.

## Findings from the source audit

| Item | GitHub evidence | Remaining check |
| --- | --- | --- |
| Three previously parked fixes | Stage mounting and input lock `ff5c540`, web/Android erase and localization `bfa6501`, offline web updates `bca11b1`. Retirement of the parked patches is recorded in `e91c9e6`. | Retest these paths in the installed builds. Check for Mac-local stashes separately. |
| Later language and bug fixes | `db5e4b5` records the build 12 wording review across eight languages, the native chart/lab/history localization, the widget Health flow and VoiceOver fixes, and the Android OpenGL declaration. `6fd3338` records Android closed-test build 4 with those fixes. | Verify the actual Apple archive, web deployment and Play closed-test build, including the translated screens. |
| Apple Health offer disappears after an interrupted setup | The old flow saved the one-time flag when it displayed the question. The draft saves it when the user answers, so quitting before an answer leaves the question due on the next launch. | Reproduce on the test iPhone. The cause on the owner's phone is still unconfirmed. |
| Two open Apple review findings | T2 and T3 in [the checked pre-release review](reviews/pre-release-2026-11-30-checked.md) are still visible in source: a delayed Watch brush can arrive after Erase Save, and failed Health writes are silently dropped. | Reproduce and track both separately from the first-brush permission fix. |

## Starting point and build identity

- Work from the current GitHub `master`, not an old checkout. At planning time its head is `edfa1de0c64b345bc921acac60c834725e7ac64e`; re-check the remote head at sprint start and before release. Integrate the rinse fix from this branch without overwriting newer work.
- GitHub records version 1.0 build 12 as submitted and later approved for iPhone/iPad, and 1.0.1 build 14 as submitted for review. These are project records, not verification of the binary installed on any particular device. Confirm versions, build numbers, App Store Connect state, and the exact archive/source commit; do not infer binary contents from Git alone.
- Compare the actual live build's source/archived provenance with the proposed release commit, including changes already in 1.0.1. Enumerate user-requested features and review fixes from commit messages, sprint plans, tester briefs and release notes. For each: request, source commit, shipped version/build if verified, expected behavior, actual result, and pass/fail/unknown. Trace any reversals and get owner decisions for genuine conflicts. A diff alone does not prove the binary contains or executes a change.

## Required device checks

- On a clean installation of the candidate build on a physical iPhone, start the first brush and confirm the Apple Health offer appears before the timer. Force quit before answering, then reopen and confirm the same question still appears. Check Yes, Not Now and denial, and verify that a permitted completed brush appears in Health. Start a second brush to confirm an answered question stays answered.
- Reproduce the reported missing prompt on the existing App Store installation before resetting anything. Record app version/build, whether TestFlight or an earlier app was installed, previous Health decisions and observed screens; review the one-time flag and permissions. Preserve the user's health data and app progress.
- Fluoride rinse: a new installation defaults on, can turn it off and back on without a grown-up question, retains age and label guidance, and performs the expected rinse step. Check a previously saved on and a previously saved off choice across upgrade, app restart, and paired Watch settings; document that existing explicit choices remain intact.
- Audit the remaining owner requests and material fixes across onboarding, brushing/floss/rinse, voice and accessibility, Health, watch sync, saves, widgets, game and settings. Prioritize paths affected by changes since the live build. Test normal and interrupted flows, not just source presence.
- Check iPhone, iPad, Apple Watch and Mac as applicable; record device, OS, exact build and results. Run `swift test`, iOS and macOS Release builds, and any relevant web/Android parity tests. A Windows checkout cannot substitute for Apple builds or physical-device Health/Watch checks.

## Release gate

Record the exact Git commit and archive/build uploaded, the result of each required check, unresolved issues and owner decisions. Do not mark the audit complete or upload a replacement build based solely on a code diff. Determine whether the fixes belong in a replacement 1.0.1 build or the next App Store version based on actual App Store Connect status; use 1.0.2 only if that is the intended next version.

## Cross-platform parity and unfinished work

- Inventory local Git stashes, uncommitted changes, unmerged branches and other active development machines or worktrees without applying or discarding them. The older Windows checkout inspected on December 2 has no local Git stashes, but that does not establish whether any exist on the Mac or elsewhere. Compare candidates with the latest source and released builds; catalog language and bug fixes as included, missing, superseded or needing review.
- Retest the rinse default and saved choices on web and Android as well as Apple, including storage unavailable and erase/reset. Verify translations for all supported languages and keep user-facing wording in sync.
- Verify the Settings label against the actual Apple bundle, the Android package's version name and version code, and the web bundle's version and commit. Capture the label from the installed build or deployment when reporting a bug.
- Google's [Health Connect data type list](https://developer.android.com/health-and-fitness/health-connect/data-types) has no toothbrushing record. Apple Health is the only system integration in this release.
