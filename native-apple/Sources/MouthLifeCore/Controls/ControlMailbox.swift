import Foundation

/// The controls mailbox (DESIGN §2.6, F1; twin: src/engine/controls/controlMailbox.ts), pinned by
/// tests/fixtures/controlBindings.json, mailbox.
///
/// Plain values only, so the render step can take it inside the stage-input lock. The main actor
/// publishes into it after any change; the fixed step takes a copy once per step. Levels are
/// overwritten by every publish; edges are OR-merged by publish and cleared only by `take()`, so two
/// edges published between steps both fire.
public struct ControlMailbox: Equatable, Sendable {
    // levels
    /// Digital move (keys and the D-pad).
    public var moveX = 0.0
    public var moveZ = 0.0
    /// The analog move stick after its dead zone.
    public var stickX = 0.0
    public var stickZ = 0.0
    /// Right-stick live aim, for the Floss-repeat re-aim.
    public var aimX = 0.0
    public var aimZ = 0.0
    public var aimLive = false
    public var scrubHeld = false
    /// "Scrub automatically while moving", as it applies to the move in use (DESIGN-212 §2.2a): each input
    /// class has its own mode (keys and mouse buttons, or the controller), and with nothing else moving the
    /// keyboard's mode drives the touch stick and pointer steering. The resolver writes it; `clear()` keeps it.
    public var scrubWhileMoving = false
    public var flossHeld = false
    /// Surge "Fire when full": a setting, kept by `clear()`.
    public var surgeAuto = false
    // edges
    public var flossFire = false
    public var flossAimSet = false
    public var flossAimX = 0.0
    public var flossAimZ = 0.0
    public var surgeFire = false
    public var scanFire = false

    public init() {}

    /// Levels from the update; edges OR-ed in; the first Floss keeps its aim.
    public mutating func merge(_ update: ControlMailbox) {
        moveX = update.moveX
        moveZ = update.moveZ
        stickX = update.stickX
        stickZ = update.stickZ
        aimX = update.aimX
        aimZ = update.aimZ
        aimLive = update.aimLive
        scrubHeld = update.scrubHeld
        scrubWhileMoving = update.scrubWhileMoving
        flossHeld = update.flossHeld
        surgeAuto = update.surgeAuto
        if update.flossFire, !flossFire {
            flossFire = true
            flossAimSet = update.flossAimSet
            flossAimX = update.flossAimX
            flossAimZ = update.flossAimZ
        }
        surgeFire = surgeFire || update.surgeFire
        scanFire = scanFire || update.scanFire
    }

    /// A copy for one step: edges are cleared here, levels stay.
    public mutating func take() -> ControlMailbox {
        let out = self
        clearEdges()
        return out
    }

    /// Let-go: every held level and edge to zero; the scrubWhileMoving and surgeAuto settings stay.
    public mutating func clear() {
        let (keepScrub, keepAuto) = (scrubWhileMoving, surgeAuto)
        self = ControlMailbox()
        scrubWhileMoving = keepScrub
        surgeAuto = keepAuto
    }

    mutating func clearEdges() {
        flossFire = false
        flossAimSet = false
        flossAimX = 0
        flossAimZ = 0
        surgeFire = false
        scanFire = false
    }
}
