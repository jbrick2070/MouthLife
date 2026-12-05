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
}
