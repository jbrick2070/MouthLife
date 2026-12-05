import Foundation

// Who holds the keyboard during play (lane X, from the owner's playtest of 2026-12-04; DESIGN §5.7).
// The owner paused, used the pause card's auto-scrub toggle, resumed, went to System Settings and came
// back: Space did nothing until a click on the playfield. The playfield had lost first responder and
// only a click gave it back. The rule here: whenever play is live and no sheet or text field needs the
// keyboard, the playfield is first responder, and it takes the keyboard back at every moment play
// becomes live again (resume, the window becoming key, the app coming back, a sheet ending, the stage
// becoming live after an overlay). A key that still arrives elsewhere during live play (SwiftUI put
// its focus back on a button after the card went) is handed to the playfield, so Space never presses
// a focused button in play. The Mac's AppKit view and the iPad and iPhone UIKit view both ask here.

/// What the playfield knows when it asks. Every field starts false.
public struct PlayfieldFocusFacts: Equatable, Sendable {
    /// The playfield's window is the key window (iOS: the view is in a window).
    public var windowKey = false
    /// The app is active and not resigning.
    public var appActive = false
    /// A sheet is attached to the window or presented over it, or still on its way out.
    public var sheetUp = false
    /// The stage the playfield plays is the live one (no finished stage, overlay, tutorial or prompt).
    public var stageLive = false
    /// The playfield's keyboard was suspended (Escape or the HUD's pause on its way).
    public var suspended = false
    /// The game is paused (the pause card is up).
    public var paused = false
    /// A finale covers the stage.
    public var finale = false
    /// An editable text field or a field editor is first responder: it owns its text and composition.
    public var textInputFocused = false
    /// The playfield is first responder already.
    public var playfieldFocused = false

    public init() {}
}

public enum PlayfieldFocus {
    /// HID usages (`k:<hid>`, shared with the bindings table).
    public static let spaceToken = "k:44"
    public static let tabToken = "k:43"

    /// The playfield may hold the keyboard: a live stage at play, its window key, the app active, no
    /// sheet, no finale, not paused or suspended.
    public static func canOwn(_ f: PlayfieldFocusFacts) -> Bool {
        f.windowKey && f.appActive && !f.sheetUp && f.stageLive && !f.suspended && !f.paused && !f.finale
    }

    /// The playfield should take first responder now: it may hold the keyboard, does not hold it yet,
    /// and no text field is using it.
    public static func shouldReclaim(_ f: PlayfieldFocusFacts) -> Bool {
        canOwn(f) && !f.playfieldFocused && !f.textInputFocused
    }

    /// Everything but a sheet says the playfield may hold the keyboard, and the sheet is on its way out:
    /// ask again once it has gone (a sheet still animating away blocks the first try).
    public static func waitsForSheet(_ f: PlayfieldFocusFacts, sheetLeaving: Bool) -> Bool {
        guard f.sheetUp, sheetLeaving else { return false }
        var gone = f
        gone.sheetUp = false
        return shouldReclaim(gone)
    }

    /// A key press that reached the window while something else (a HUD button SwiftUI focused, the
    /// window itself) is first responder during live play: true when the playfield takes it instead.
    /// Space always does, so it can never press a focused button in play; any key the live table
    /// binds does too. Tab keeps moving focus, Cmd, Ctrl and Option keep their shortcuts, a text field
    /// keeps its typing, and an unbound key stays where it is.
    public static func takesStrayKey(
        _ f: PlayfieldFocusFacts,
        token: String?,
        shortcutModifiers: Bool,
        bound: (String) -> Bool
    ) -> Bool {
        guard shouldReclaim(f), !shortcutModifiers, let token, token != tabToken else { return false }
        return token == spaceToken || bound(token)
    }
}
