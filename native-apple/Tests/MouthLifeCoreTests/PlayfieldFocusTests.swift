import Foundation
import XCTest
@testable import MouthLifeCore

/// Lane X (owner playtest, 2026-12-04): the Mac QA build, Full Keyboard Access off. Pause, the pause
/// card's "Scrub automatically while moving" toggle, Resume, System Settings and back: Space did
/// nothing until one click on the playfield. Whenever play is live and no sheet or text field needs the
/// keyboard, the playfield is first responder, and Space never presses a focused button in play. The
/// pure rule is `PlayfieldFocus`; the app's wiring is read from source, as the other native wiring
/// tests do. The hands-on repro (pause card toggle, Resume, app switch, Space) is the owner's.
final class PlayfieldFocusTests: XCTestCase {
    /// A stage at play in the key window of the active app, with the playfield not first responder.
    private func live() -> PlayfieldFocusFacts {
        var f = PlayfieldFocusFacts()
        f.windowKey = true
        f.appActive = true
        f.stageLive = true
        return f
    }

    // MARK: The rule

    func testEveryFactStartsFalseAndNothingOwnsTheKeyboard() {
        let f = PlayfieldFocusFacts()
        XCTAssertFalse(PlayfieldFocus.canOwn(f))
        XCTAssertFalse(PlayfieldFocus.shouldReclaim(f))
    }

    func testALiveStageTakesTheKeyboardBack() {
        XCTAssertTrue(PlayfieldFocus.canOwn(live()))
        XCTAssertTrue(PlayfieldFocus.shouldReclaim(live()), "after Resume, the window coming back or a sheet ending")
        var focused = live()
        focused.playfieldFocused = true
        XCTAssertTrue(PlayfieldFocus.canOwn(focused))
        XCTAssertFalse(PlayfieldFocus.shouldReclaim(focused), "already first responder: nothing to do")
    }

    func testEachBlockerKeepsThePlayfieldFromTheKeyboard() {
        let blockers: [(WritableKeyPath<PlayfieldFocusFacts, Bool>, Bool, String)] = [
            (\.windowKey, false, "another window is key (the Controls window, an alert)"),
            (\.appActive, false, "System Settings in front"),
            (\.stageLive, false, "Home, a finished stage, the tutorial or a prompt"),
            (\.sheetUp, true, "the Controls sheet over the pause card"),
            (\.suspended, true, "Escape on its way to the pause card"),
            (\.paused, true, "the pause card: its buttons take the keyboard"),
            (\.finale, true, "a finale covers the stage"),
        ]
        for (path, value, name) in blockers {
            var f = live()
            f[keyPath: path] = value
            XCTAssertFalse(PlayfieldFocus.canOwn(f), name)
            XCTAssertFalse(PlayfieldFocus.shouldReclaim(f), name)
        }
    }

    func testATextFieldKeepsItsTyping() {
        var f = live()
        f.textInputFocused = true
        XCTAssertTrue(PlayfieldFocus.canOwn(f))
        XCTAssertFalse(PlayfieldFocus.shouldReclaim(f), "a field editor owns its text and composition")
    }

    /// The owner's path, step by step, with the facts the Mac playfield sees.
    func testTheOwnersPathEndsWithThePlayfieldTakingTheKeyboard() {
        var f = live()
        f.playfieldFocused = true
        // Escape: the keyboard is suspended and given up; the card opens and the game pauses.
        f.suspended = true
        f.playfieldFocused = false
        XCTAssertFalse(PlayfieldFocus.shouldReclaim(f))
        f.suspended = false
        f.paused = true
        XCTAssertFalse(PlayfieldFocus.shouldReclaim(f), "the card's toggle and Resume have the keyboard")
        // Resume: the card goes, and the game is no longer paused.
        f.paused = false
        XCTAssertTrue(PlayfieldFocus.shouldReclaim(f), "Resume takes the keyboard back")
        // System Settings in front, then back (the stage pauses again while away and resumes).
        f.appActive = false
        f.windowKey = false
        XCTAssertFalse(PlayfieldFocus.shouldReclaim(f))
        f.appActive = true
        f.windowKey = true
        XCTAssertTrue(PlayfieldFocus.shouldReclaim(f), "the window becoming key takes it back, with no click")
    }

    // MARK: A sheet on its way out

    func testASheetLeavingIsWaitedForOnlyWhenNothingElseBlocks() {
        var f = live()
        f.sheetUp = true
        XCTAssertTrue(PlayfieldFocus.waitsForSheet(f, sheetLeaving: true), "Controls closing after a controller Resume")
        XCTAssertFalse(PlayfieldFocus.waitsForSheet(f, sheetLeaving: false), "a sheet that stays up keeps the keyboard")
        f.paused = true
        XCTAssertFalse(PlayfieldFocus.waitsForSheet(f, sheetLeaving: true), "back to the pause card: nothing to take")
        var none = live()
        none.sheetUp = false
        XCTAssertFalse(PlayfieldFocus.waitsForSheet(none, sheetLeaving: true), "no sheet: no wait")
    }

    // MARK: Keys that reach the window elsewhere during play

    private let legacy = StageControls(stored: nil, platform: .mac)

    private func takes(_ f: PlayfieldFocusFacts, _ token: String?, shortcut: Bool = false) -> Bool {
        PlayfieldFocus.takesStrayKey(f, token: token, shortcutModifiers: shortcut, bound: { self.legacy.action($0) != nil })
    }

    func testSpaceNeverPressesAFocusedButtonInPlay() {
        XCTAssertTrue(takes(live(), PlayfieldFocus.spaceToken), "Space goes to the playfield, not to a HUD button")
        XCTAssertTrue(
            PlayfieldFocus.takesStrayKey(live(), token: "k:44", shortcutModifiers: false, bound: { _ in false }),
            "even with Space unbound by a remap"
        )
        XCTAssertTrue(takes(live(), "k:26"), "W, a bound key")
        XCTAssertTrue(takes(live(), "k:41"), "Escape pauses wherever the focus is")
    }

    func testTabShortcutsUnboundKeysAndTextKeepTheirOwnKeys() {
        XCTAssertFalse(takes(live(), PlayfieldFocus.tabToken), "Tab keeps moving the focus")
        XCTAssertFalse(takes(live(), "k:44", shortcut: true), "Cmd, Ctrl and Option keep their shortcuts")
        XCTAssertFalse(takes(live(), "k:9"), "an unbound key stays where it is")
        XCTAssertFalse(takes(live(), nil), "a key with no token")
        var text = live()
        text.textInputFocused = true
        XCTAssertFalse(takes(text, "k:44"), "a text field types its space")
        var focused = live()
        focused.playfieldFocused = true
        XCTAssertFalse(takes(focused, "k:44"), "the playfield has it already: the normal keyDown")
        var paused = live()
        paused.paused = true
        XCTAssertFalse(takes(paused, "k:44"), "on the pause card Space presses the focused button")
    }

    // MARK: The app's wiring (source text)

    private func source(_ path: String) throws -> String {
        try String(contentsOf: ControlMergeTests.root.appendingPathComponent(path), encoding: .utf8)
    }

    private func appkitViewport() throws -> String {
        let view = try source("native-apple/MouthLifeApp/Render/MouthLife3DViewport.swift")
        let start = try XCTUnwrap(view.range(of: "#elseif canImport(AppKit)"))
        return String(view[start.upperBound...])
    }

    private func uikitViewport() throws -> String {
        let view = try source("native-apple/MouthLifeApp/Render/MouthLife3DViewport.swift")
        let start = try XCTUnwrap(view.range(of: "#if canImport(UIKit)"))
        let end = try XCTUnwrap(view.range(of: "#elseif canImport(AppKit)"))
        return String(view[start.upperBound..<end.lowerBound])
    }

    private func body(_ text: String, from needle: String, length: Int = 700) throws -> String {
        let start = try XCTUnwrap(text.range(of: needle), needle)
        return String(text[start.lowerBound...].prefix(length))
    }

    func testTheMacPlayfieldAsksTheRule() throws {
        let view = try appkitViewport()
        XCTAssertTrue(view.contains("PlayfieldFocus.canOwn(focusFacts)"), "canOwnKeyboard is the shared rule")
        XCTAssertTrue(view.contains("PlayfieldFocus.shouldReclaim(focusFacts)"))
        XCTAssertFalse(view.contains("keyboardFocusRequested"), "no one-shot request: every trigger asks the rule")
    }

    func testTheMacPlayfieldTakesTheKeyboardBackAtEveryTrigger() throws {
        let view = try appkitViewport()
        for (needle, name) in [
            ("fileprivate func resumeKeyboard()", "Resume"),
            ("@objc private func windowReadyForInput()", "the window becoming key, the app coming back"),
            ("@objc private func appReadyForInput()", "the app coming back"),
            ("@objc private func sheetDidEnd()", "a sheet ending (Controls closed by a controller Resume)"),
            ("fileprivate func configureKeyboard(", "the stage becoming live after an overlay"),
        ] {
            let text = try body(view, from: needle, length: 1500)
            XCTAssertTrue(text.contains("reclaimKeyboardFocus()") || text.contains("windowReadyForInput()"), name)
        }
        XCTAssertTrue(view.contains("selector: #selector(sheetDidEnd), name: NSWindow.didEndSheetNotification"))
        XCTAssertTrue(view.contains("selector: #selector(windowReadyForInput), name: NSWindow.didBecomeKeyNotification"))
        XCTAssertTrue(view.contains("selector: #selector(appReadyForInput), name: NSApplication.didBecomeActiveNotification"))
        let hub = try source("native-apple/MouthLifeApp/Render/MouthLife3DViewport.swift")
        XCTAssertTrue(hub.contains("func focusPlayfield() { playfield?.reclaimKeyboardFocus() }"))
    }

    func testAMacKeyThatLandsElsewhereInPlayGoesToThePlayfield() throws {
        let view = try appkitViewport()
        XCTAssertTrue(view.contains("NSEvent.addLocalMonitorForEvents(matching: [.keyDown, .flagsChanged])"))
        XCTAssertTrue(view.contains("NSEvent.removeMonitor("))
        let take = try body(view, from: "private func takeStrayKey(", length: 1800)
        XCTAssertTrue(take.contains("event.window === window"), "only this window's keys")
        XCTAssertTrue(take.contains("PlayfieldFocus.takesStrayKey("))
        XCTAssertTrue(take.contains("window.makeFirstResponder(self)"))
        XCTAssertTrue(take.contains("keyDown(with: event)"), "the key acts at once: the first Space scrubs")
    }

    func testThePauseCardLeavesNoSwiftUIFocusBehind() throws {
        let hud = try source("native-apple/MouthLifeApp/UI/ArcadeHudView.swift")
        let close = try body(hud, from: "private func closePauseCard()", length: 1200)
        // DESIGN-212 F2: the layout notice's OK (and its layoutOkFocused) is gone with the notice.
        for state in ["resumeFocused", "controlsFocused", "useLeftShiftFocused", "leftShiftToggleFocused"] {
            XCTAssertTrue(close.contains("\(state) = false"), state)
        }
        // The Controls sheet closing (by a controller Resume too) hands the keyboard back to play.
        let sheet = try body(hud, from: ".sheet(isPresented: $controlsOpen, onDismiss: {", length: 600)
        XCTAssertTrue(sheet.contains("keyboardFocus?.focusPlayfield()"))
    }

    func testTheIOSPlayfieldAsksTheRuleAndWaitsForALeavingSheet() throws {
        let view = try uikitViewport()
        XCTAssertTrue(view.contains("PlayfieldFocus.canOwn(focusFacts)"))
        XCTAssertTrue(view.contains("PlayfieldFocus.waitsForSheet("))
        XCTAssertTrue(view.contains("transitionCoordinator"), "asks again once the sheet has gone")
        XCTAssertTrue(view.contains("func focusPlayfield() { playfield?.syncKeyboardFocus() }"))
        let touch = try body(view, from: "public override func touchesBegan(", length: 1400)
        XCTAssertTrue(touch.contains("syncKeyboardFocus()"), "a touch on the playfield takes the keyboard, as a click does on the Mac")
    }
}
