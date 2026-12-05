import Foundation

// iPad and iPhone keyboard (slice 3.3; DESIGN §2.11 "iPad and iPhone keyboard", §5.6, §5.7, F20, F21;
// pre-code nav §5). The pure part of the UIKit playfield's `pressesBegan`/`pressesEnded`: which token a
// `UIKey` is, which presses the playfield takes and which go on up the responder chain, the labels it
// learns, when iOS shows key legends, and the size-change let-go gate. The adapter itself is the UIKit
// branch of `MouthLife3DViewport.swift` (lane `uipress`). There is no iOS GCKeyboard input lane (Q12):
// `GCKeyboard` is read only to know whether a keyboard is attached.

extension HID {
    /// The key at a UIKit `UIKey.keyCode`. Its raw value (`UIKeyboardHIDUsage`) is the USB HID usage
    /// itself, a physical position: W A S D, L, `;`, `'` and P give the same tokens under French,
    /// Russian or Japanese input (`bindings.iosKeys`). Keys outside the shared table give nil.
    public init?(uiKeyCode: Int) {
        let hid = HID(rawValue: uiKeyCode)
        guard ControlBindings.rowByHID[hid] != nil else { return nil }
        self = hid
    }
}

public enum IOSKeyboard {
    // `UIKeyModifierFlags` raw values (UIKit's, which are AppKit's device-independent flags).
    public static let alphaShiftMask = 1 << 16
    public static let shiftMask = 1 << 17
    public static let controlMask = 1 << 18
    public static let alternateMask = 1 << 19
    public static let commandMask = 1 << 20
    public static let numericPadMask = 1 << 21
    /// Cmd, Ctrl and Option keep their shortcuts (Cmd-., Cmd-Tab, Ctrl+key do nothing in play). Shift
    /// never blocks a key (§2.11, the Mac rule), and Caps Lock or a keypad key is still the key.
    public static let shortcutMask = commandMask | controlMask | alternateMask

    /// Tab moves the system's focus and can never be bound (Q14).
    private static let tabHID = 43

    public enum Decision: Equatable, Sendable {
        /// The playfield takes the press: this token goes to the live table on lane `uipress`.
        case take(String)
        /// The press goes on up the responder chain (`super.pressesBegan`), so system shortcuts and
        /// focus keys keep working.
        case pass
    }

    /// What the playfield does with a key press. `bound` asks the live table (the scene controller's
    /// `controlAction(_:) != nil`).
    public static func press(keyCode: Int, modifierFlags: Int, bound: (String) -> Bool) -> Decision {
        guard modifierFlags & shortcutMask == 0, keyCode != tabHID,
              let hid = HID(uiKeyCode: keyCode), bound(hid.token) else { return .pass }
        return .take(hid.token)
    }

    /// The printed label to learn from `UIKey.charactersIgnoringModifiers` (§2.9, F17): only with no
    /// modifiers held (on iOS, empty `modifierFlags` apart from Caps Lock and the keypad bit), then the
    /// shared learning rule (`ControlLegend.learnKeyLabel`), so "ù" shows "Ù" and "ß" stays.
    public static func learnedLabel(characters: String, modifierFlags: Int) -> String? {
        guard modifierFlags & (shortcutMask | shiftMask) == 0 else { return nil }
        return ControlLegend.learnKeyLabel(characters)
    }

    /// Key legends (the goal line's keys, the pause card's key lines, the Zip prompt) show on iOS only
    /// while a keyboard is attached (`GCKeyboard.coalesced != nil`) or the controller was the last
    /// gameplay input; otherwise the touch hints show (§2.11).
    public static func showsLegends(keyboardAttached: Bool, padLastUsed: Bool) -> Bool {
        keyboardAttached || padLastUsed
    }
}

/// The let-go on resize (F20, X7): `layoutSubviews` runs on every layout pass, so only a real change of
/// the playfield's size (rotation, Stage Manager, split view, an iPhone Duo split change) lets go of
/// the key and controller lanes. The owning finger is not this gate's: it keeps steering.
public struct SizeChangeGate: Equatable, Sendable {
    /// Changes smaller than this are layout rounding, not a resize.
    public static let tolerance = 0.5
    public private(set) var last: (width: Double, height: Double)?

    public init() {}

    /// Records the size of this layout pass; true when it is a real change from the last real size.
    /// An empty size (the view out of its window) is not recorded.
    public mutating func observe(width: Double, height: Double) -> Bool {
        guard width > 0, height > 0 else { return false }
        defer { last = (width, height) }
        guard let last else { return false }
        return abs(last.width - width) > Self.tolerance || abs(last.height - height) > Self.tolerance
    }

    public static func == (a: SizeChangeGate, b: SizeChangeGate) -> Bool {
        a.last?.width == b.last?.width && a.last?.height == b.last?.height
    }
}

/// The connection toast (K5; twin of `connectionToast` in src/ui/controlsScreen.ts): at most once per
/// session, never over the Controls screen, a finale or capture. The controller toast names the button
/// that opens the Controls screen (`viewLabel`: View, Create, − or "left menu button" by family since
/// 2.12), and points to Pause when the table gives it none (DESIGN-212 §3.4). The keyboard toast is only
/// for touch-first devices (iPhone and iPad). Each line is translated whole, then filled (A38).
public enum ConnectionToast {
    public enum Kind: Sendable { case pad, keys }

    public struct Context: Equatable, Sendable {
        public var touchFirst: Bool
        /// This toast already showed this session.
        public var shown = false
        public var controlsOpen = false
        public var finale = false
        public var capture = false

        public init(touchFirst: Bool) { self.touchFirst = touchFirst }
    }

    /// The toast, translated with `translate` and then filled, or nil.
    public static func text(_ kind: Kind, _ c: Context, viewLabel: String?,
                            translate: (String) -> String = { $0 }) -> String? {
        if c.shown || c.controlsOpen || c.finale || c.capture { return nil }
        if kind == .pad {
            guard let viewLabel else { return translate("Controller connected. Controls are in Pause.") }
            return ControlLegend.fillLabels(translate("Controller connected. Press {0} to see the controls."), [viewLabel])
        }
        return c.touchFirst ? translate("Keyboard connected. Controls are in Pause.") : nil
    }

    /// The label of the first controller slot of the Controls action in the context's table (the
    /// context's family and translator), or nil when the controller has none.
    public static func viewLabel(_ ctx: StageLegend.Context) -> String? {
        StageLegend.actionLabel(.controlsOverlay, ctx.with(scheme: .pad))
    }
}

extension PadRouteFacts {
    /// What iPad and iPhone know when the pad owner asks (slice 3.4; pre-code nav §6 item 1). The app
    /// runs one scene with one window: a sheet over the stage plays the role of the Mac's attached
    /// sheet, and the Controls screen owns the pad whenever it is showing, from any entry.
    public struct IOS: Equatable, Sendable {
        /// The scene is `foregroundActive` (not background, locked, under Control Center, the
        /// notification shade or the app switcher).
        public var foregroundActive = false
        /// `willResignActive` came and `didBecomeActive` has not yet.
        public var resigning = false
        /// A Controls screen is showing (its cursor is the active one).
        public var controlsShowing = false
        /// A sheet is presented over the stage (the Controls screen, Settings, any other).
        public var sheetPresented = false
        /// The stage the viewport plays is the live one (not Home, a brush or a finished stage).
        public var stageLive = false
        public var finale = false
        public var pauseCardMounted = false
        public var paused = false
        public var stageSuspended = false

        public init() {}
    }

    public init(ios s: IOS) {
        self.init()
        appActive = s.foregroundActive && !s.resigning
        modalWindow = false
        controlsWindowKey = s.controlsShowing
        stageLive = s.stageLive
        stageWindowKey = !s.sheetPresented
        finale = s.finale
        pauseCardMounted = s.pauseCardMounted
        paused = s.paused
        stageSuspended = s.stageSuspended
    }
}
