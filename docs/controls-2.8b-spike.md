# Slice 2.8b spike: native controller navigation of the Controls screen

Design: DESIGN r5 §2.13, §6 (row 2.8b), K9; pre-code review `precode-nav-ios.md` §2 (S1 to S6).
Date: 2026-12-04. Lane N.

## How it was run

Headless only. No controller was available, MouthLife was not launched, and no simulator or device
was used (only one MouthLife copy may run on the Mac, and simulators play audio).

- A throwaway SwiftPM package outside every worktree (`/private/tmp/mouthlife-spike-2.8b`, deleted
  afterwards) with one XCTest per check. Each test hosts a small SwiftUI view in an `NSHostingView`
  inside an off-screen `NSWindow` (origin −20000, −20000; activation policy prohibited, so the test
  process never took focus from anything).
- Machine: macOS 27.2, Xcode 27.2 (Swift 6.4.2). Keyboard Navigation was **off**
  (`defaults read -g AppleKeyboardUIMode` = 0; `NSApp.isFullKeyboardAccessEnabled` = false). The
  setting was only read, never changed.

## Results

| # | Check | Result | Evidence |
|---|---|---|---|
| S1 | `@FocusState` set from code, Keyboard Navigation off | **Confirmed (macOS 27).** Setting focus from code reaches a `TextField` but not a `Button`, `Toggle` or segmented `Picker`. No action ran. | A view with a `TextField`, `Button`, `Toggle` and segmented `Picker`, each `.focused($focus, equals:)`. Setting `.text` focused it: the read-back was `.text` and the first responder became SwiftUI's field editor. Setting `.button`, `.toggle` and `.segmented` afterwards changed nothing: the read-back stayed `.text`, the first responder stayed the field editor, and the button's action count stayed 0. SwiftUI has no public call that activates the focused control. |
| S2 | Does the OS turn pad input into UI events? | **Owner / QA.** Needs a real pad. | Not checkable headless. Run it with the Xbox pad and a DualSense on the Mac (M12), and on iOS in 3.4. |
| S3 | Can a custom cursor drive system dialogs? | **Confirmed: it cannot.** | `confirmationDialog` with Swap, Replace and Cancel became an `_NSAlertPanel` attached to the window as a sheet: a separate window whose buttons are AppKit `NSButton`s outside the SwiftUI hosting view (`isDescendant(of:)` false). Nothing the screen draws can outline them, and SwiftUI has no call to press one. `alert` and a `.menu` picker were not run here; they open the same kind of AppKit alert panel and an AppKit menu, outside the hosting view, so they are treated the same way. |
| S4 | One pad owner across the stage → menu → stage handoff | **Owner / QA.** Needs a real pad and the app. | The pure navigator core pins the rule it relies on: after entry, a held button or direction does nothing until it is released and pressed again (`MenuNavigatorTests`). |
| S5 | VoiceOver follows the cursor | **Owner / QA.** Needs VoiceOver and a pad. | The cursor sets `AccessibilityFocusState` (PadCursor). M12 checks it by hand. |
| S6 | `ScrollViewReader.scrollTo(id)` keeps the outlined row visible | **Confirmed (macOS 27).** | 60 rows of 34 pt text wrapping to 120 pt each, in a 320 × 568 pt viewport. `scrollTo` rows 5, 30, 59, 0 and 42 in turn: each row ended fully inside the viewport. iPhone SE at `.accessibility5` was not run (no simulator), so X13 records that later. |

**Not covered:** macOS 14 (only 27 was at hand); S1 with Keyboard Navigation on; the iPad simulator
with and without a hardware keyboard. S1 and S3 were expected to come out negative and they did. As
the pre-code review says, their results pick the dialog strategy and do not block 2.8b.

## Decision (adopted whatever S2, S4 and S5 show)

- **The navigator owns the cursor.** `@FocusState` is not used to activate anything. The pure core
  is `MouthLifeCore/Controls/MenuNavigator.swift`. It keeps the ordered ids, wraps from last to
  first, turns pad samples into commands (fixed menu map, never the remap table; repeat after 0.4 s,
  then every 0.12 s, on an injected clock; a fresh press after entry) and routes each command. Every
  control registers its own actions (`activate`, plus `left`/`right` and `increment`/`decrement`
  where they apply) through `.padCursor(id:actions:)`. The cursor has its own high-contrast outline,
  scrolls into view with `ScrollViewReader` and moves VoiceOver with `AccessibilityFocusState`.
  Keyboard focus may follow where the system allows, but nothing depends on it.
- **Dialogs are in-screen views, not system dialogs.** The conflict prompt (Swap, Replace, Cancel),
  the "Choose from a list…" picker, the reset confirmations and the Shift warning are drawn inside
  the Controls screen and registered with the cursor like any other control. No
  `confirmationDialog`, `alert`, `.sheet` picker or `Menu` is opened from the Controls screen. The
  input switcher's narrow-width `.menu` picker is never opened by the controller: the bumpers and
  left/right change its selection directly.
- **Menu rule.** With Controls open, Menu or B closes only Controls. A second Menu resumes from the
  pause card. One press never does both. (X14 step 7 reads the same way.)

## Left for later slices

- The GameController adapter (`MenuPadNavigator`) and the single pad owner with `stage` and
  `menu(screen)` routes. They need `MacStageGamepad.swift`/`StageGamepad.swift` and the viewport's
  menu-route predicate, which lane M owns during 2.4. The seam is ready on this side: the owner's
  menu route turns the 16 standard values it already reads into
  `MenuPadSample(padValues:stickX:stickY:)` (fixed menu buttons only), calls
  `PadCursorController.active?.enter(_:)` on the handoff and then `step(_:now:)` with a steady clock.
- Registering the pause card's Resume, Controls and Exit, and applying the Menu rule in
  `ArcadeHudView.swift`, after M.
- S2, S4 and S5 by hand (M12), and X14 as an XCUITest with a DEBUG-only pad-injection hook.
