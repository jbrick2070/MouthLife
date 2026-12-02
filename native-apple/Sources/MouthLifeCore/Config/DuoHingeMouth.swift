import Foundation

/// iPhone Duo: on Home, MouthLife's mouth opens with the phone (the owner, 1 December: "all Duo
/// features"). While the hinge is partly open the upper jaw shows above the lower one, and the gap
/// follows the hinge angle: just opened, teeth together; opened further, wide open; nearly flat, the
/// upper jaw fades away and Home is as it always was. The hinge reports "partly open" only while the
/// inner display is lit, from about 86° to 175° in the Xcode 27.2 simulator ("closed" below, with
/// the cover display lit; "fully open" flat), so the mapping spans that range. A pure mapping, kept apart from
/// SwiftUI's `DeviceHinge` so it can be tested; the scene eases toward it each frame.
public enum DuoHingeMouth {
    /// The hinge as `DeviceHinge.Status` reports it.
    public enum Status: Equatable, Sendable {
        case closed
        case partiallyOpen
        case fullyOpen
    }

    /// How the mouth should look: `open01` from teeth together (0) to wide open (1), and the upper
    /// jaw's opacity (1 shown, 0 gone).
    public struct Pose: Equatable, Sendable {
        public var open01: Double
        public var upperOpacity: Double

        public init(open01: Double, upperOpacity: Double) {
            self.open01 = open01
            self.upperOpacity = upperOpacity
        }

        /// Home as it always was: the lower jaw alone.
        public static let away = Pose(open01: 1, upperOpacity: 0)
    }

    /// The hinge angle (degrees) where the teeth meet, and where the mouth is wide open.
    public static let shutAngle: Double = 86
    public static let wideAngle: Double = 125
    /// Opened past this, the upper jaw starts to fade; at `goneAngle` it is gone.
    public static let fadeAngle: Double = 150
    public static let goneAngle: Double = 174
    /// Wide open, the upper jaw swings up this far about a hinge behind the back teeth, as a real
    /// jaw does (a straight lift only hides the lower teeth from Home's camera, which looks down).
    public static let pitchAtWide: Double = 26
    /// The jaw's hinge in the arch's own space (scene units): behind the last molars (the arch runs
    /// from z = 6.8 at the front teeth to about -4.7 at the back) and a little above the bite.
    public static let hingeY: Double = 0.6
    public static let hingeZ: Double = -5.8
    /// A small lift as well, so the back teeth part too.
    public static let liftAtWide: Double = 0.5

    /// The pose for a hinge, or `.away` when there is no partly open hinge (any other iPhone, iPad,
    /// Mac, the Duo closed or opened flat) or the player asked for less motion.
    public static func pose(status: Status?, angleDegrees: Double, reducedMotion: Bool) -> Pose {
        guard !reducedMotion, status == .partiallyOpen, angleDegrees.isFinite else { return .away }
        let angle = min(180, max(0, angleDegrees))
        return Pose(
            open01: smoothstep(shutAngle, wideAngle, angle),
            upperOpacity: 1 - smoothstep(fadeAngle, goneAngle, angle)
        )
    }

    /// The upper jaw's lift and swing (degrees, front teeth up) for a pose; the lower jaw stays
    /// where Home's camera frames it.
    public static func upperLift(_ pose: Pose) -> Double {
        liftAtWide * min(1, max(0, pose.open01))
    }

    public static func upperPitchDegrees(_ pose: Pose) -> Double {
        pitchAtWide * min(1, max(0, pose.open01))
    }

    /// One frame's step from `current` toward `target`: quick enough to follow a hand opening the
    /// phone, smooth enough to hide the hinge's reading steps. A jaw that is not showing yet takes
    /// the target's gap at once and only fades in, so it never appears wide open and then closes;
    /// one going away keeps its gap and only fades out, so closing the phone never swings it open.
    public static func eased(_ current: Pose, toward target: Pose, dt: Double) -> Pose {
        let k = 1 - exp(-12 * max(0, min(0.1, dt)))
        let from = current.upperOpacity < 0.01 ? target.open01 : current.open01
        let to = target.upperOpacity < 0.01 ? from : target.open01
        return Pose(
            open01: from + (to - from) * k,
            upperOpacity: current.upperOpacity + (target.upperOpacity - current.upperOpacity) * k
        )
    }

    private static func smoothstep(_ edge0: Double, _ edge1: Double, _ x: Double) -> Double {
        let t = min(1, max(0, (x - edge0) / (edge1 - edge0)))
        return t * t * (3 - 2 * t)
    }
}
