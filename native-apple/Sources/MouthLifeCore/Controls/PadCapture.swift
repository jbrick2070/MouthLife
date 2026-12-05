import Foundation

// Controller capture on the Controls screen (slice 2.8b; DESIGN §2.13 "Capture (F14)", A22; pre-code
// Mac 2.9 R1). Pure: the one pad owner (`MacStageGamepad`) reads the controller and hands each reading
// here while the screen's capture prompt is open for a controller row.

extension PadInputSource {
    /// The view a controller capture reads: the one play reads once the capture's override exists
    /// (a capture always makes or keeps a controller override), so a system remap and the in-game remap
    /// never disagree about which physical button was meant.
    public static func captureSource(unmappedAvailable: Bool) -> PadInputSource {
        choose(padOverrides: true, unmappedAvailable: unmappedAvailable)
    }
}

/// One capture: every button held when it starts is ignored until it is released (so the A that opened
/// it is never captured), the first fresh press is the choice (`p:<i>`, View and Menu included), and a
/// fresh press of the menus' B cancels. LT and RT go through the trigger hysteresis. One result per
/// capture; the screen starts a new one if it stays open (a refusal).
public struct PadCaptureReader: Sendable, Equatable {
    public enum Result: Equatable, Sendable {
        case none
        case cancel
        case choose(String)
    }

    /// The menus' back button in the mapped profile's standard order.
    private static let menuBack: UInt16 = 1 << PadButtons.Element.buttonB.rawValue

    private var held: UInt16 = 0
    private var ignored: UInt16 = 0
    private var menuHeld: UInt16 = 0
    private var menuIgnored: UInt16 = 0
    private var done = false

    public init() {}

    /// Starts a capture with what is held now. `capture` is the capture source's 16 standard values
    /// (`captureSource`); `menu` the mapped profile's, where the menus read B.
    public mutating func begin(capture: [Double], menu: [Double]) {
        held = PadButtons.nextHeld(0, values: capture)
        ignored = held
        menuHeld = PadButtons.nextHeld(0, values: menu)
        menuIgnored = menuHeld
        done = false
    }

    public mutating func read(capture: [Double], menu: [Double]) -> Result {
        let nextHeld = PadButtons.nextHeld(held, values: capture)
        let nextMenu = PadButtons.nextHeld(menuHeld, values: menu)
        ignored &= nextHeld
        menuIgnored &= nextMenu
        let pressed = nextHeld & ~held & ~ignored
        let back = nextMenu & ~menuHeld & ~menuIgnored & Self.menuBack
        held = nextHeld
        menuHeld = nextMenu
        guard !done else { return .none }
        if back != 0 {
            done = true
            return .cancel
        }
        guard pressed != 0 else { return .none }
        done = true
        return .choose("p:\(pressed.trailingZeroBitCount)")
    }
}
