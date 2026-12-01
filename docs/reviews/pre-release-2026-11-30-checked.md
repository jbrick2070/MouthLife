# Pre-release review, checked against the code (30 November 2026)

Reviewers: Gemini 4 Carbon ([report](carbon-review-2026-11-30.md), C1-C12) and GPT-6.1 Terra
([report](terra-review-2026-11-30.md), T1-T6), both read-only. Verdicts below are from reading the
code unless a test is named. Nothing is fixed yet.

## Real, worth fixing before submission

| # | Finding | How it was checked |
|---|---|---|
| T4 | A widget tap on a cold start can ask about Apple Health and then never start the brush (the answer only starts it from Home). Needs: opening seen, never brushed, Health not yet asked. | Code path |
| C2 | The App Store text never mentions Apple Health (guideline 2.5.1 asks for it in the description). | `listing.md`, Apple's guideline text |
| C4 | The privacy text says a grown-up chooses Apple Health, on iPhone; the prompt has no grown-up question and runs on iPad too. | Code and `privacy.html` |
| C7 | Spanish (and likely the other languages) shows English in the tooth quiz name, history source lines, the "Ligament" pill and "Clear World 1". | Temporary Swift test, then removed |
| C6, T1 | VoiceOver cannot press Floss (steering by VoiceOver is also not offered). | Code |

## Real, minor

| # | Finding |
|---|---|
| T2 | A Watch brush not yet delivered when the save is erased is paid into the fresh game when it arrives. |
| T5 | Erase Save does not remove Apple Health entries, and the in-app notice says it erases "all saved data". |
| C5 | Android does not declare OpenGL ES 3.0, so very old devices can install and see the "can't run" card. |
| C11 | The web and Android score screen's Home button is not the white house pill (project rule 6). |
| C12 | The Sync Code is passed through the translator before display. |
| T6 | A picked backup file is read whole before its size is checked. |
| T3 | A failed Apple Health write is dropped silently. The locked-phone example is wrong: Apple says apps can still write while locked. |

## Not confirmed or overstated

| # | Finding | Result |
|---|---|---|
| C1 (called blocker) | Closing the Mac window leaves the app running with music. | **False**: a test app with the same single `Window` scene quit when its window closed. |
| C3 (called blocker) | The widget's privacy manifest lists no UserDefaults use. | **Overstated**: the code is linked into the widget, but Apple has processed every upload. Declaring it is cheap insurance. |
| C8 | The Watch's spoken "Done" can be silent. | Order of calls is as described; whether speech is silenced needs a Watch. |
| C9 | A finale can start while the app is away. | Only in a window of about one frame; not reproduced. |
| C10 | The Health alert can close without an answer. | No way found to close that alert without a button. |
