import Foundation
import simd

/// A small surprise on the Home screen: now and then a tooth drifts past the Earth in a hot-air balloon, and around
/// the holidays it wears a red hat. For show only: no words, no sound, nothing to tap, nothing saved.
/// The same numbers as the web edition's `homeBalloon.ts` (compared by tests/homeBalloon.test.ts).
public enum HomeBalloon {
    /// Seconds after Home opens until the first one sets off, from one to the next, and how long one takes to pass.
    public static let firstSec: Double = 6
    public static let everySec: Double = 60
    public static let crossSec: Double = 26
    /// The balloon's two colours.
    public static let colors: [UInt32] = [0xf0675c, 0xffd9a0]
    /// From the bottom of the basket to the top of the balloon, in Earth radii.
    public static let height: Double = 0.8
    /// The way past the Earth, in Earth radii from its middle: to the right, up, and towards the player.
    public static let from: SIMD3<Double> = [2.1, -0.28, 1.15]
    public static let to: SIMD3<Double> = [-2.1, 0.3, 1.15]
    /// How far it rises and sinks on the way (Earth radii), how far it leans (radians), and the seconds of one such sway.
    public static let bob: Double = 0.035
    public static let sway: Double = 0.06
    public static let swaySec: Double = 7
    /// Where on its way (0 to 1) it stands still under Reduce Motion: beside the Earth, not over it.
    public static let stillAt: Double = 0.16
    /// Where the ends of the way are in view (a wide screen), it grows and shrinks over this share of the way.
    public static let growShare: Double = 0.08
    /// The tallest it is drawn, as a share of the picture's height (as on the web).
    public static let mostOfPicture: Double = 0.18
    /// Under Reduce Motion its right side comes no further than this across the picture (-1 to 1).
    public static let stillRightLimit: Double = 0.94

    /// How far along its way the balloon is, 0 to 1, or -1 while none is out. `sec`: since Home opened.
    public static func at(sec: Double, reducedMotion: Bool) -> Double {
        if reducedMotion { return stillAt }
        if sec < firstSec { return -1 }
        let since = (sec - firstSec).truncatingRemainder(dividingBy: everySec)
        return since < crossSec ? since / crossSec : -1
    }

    /// Whether the tooth wears its red hat: 1 December to 6 January. `month` 1 to 12.
    public static func hat(month: Int, day: Int) -> Bool {
        month == 12 || (month == 1 && day <= 6)
    }

    /// Where it is (Earth radii from the Earth's middle: right, up, towards the player) and how far it leans.
    public static func pose(progress: Double, sec: Double, reducedMotion: Bool) -> (offset: SIMD3<Double>, lean: Double) {
        var offset = from + (to - from) * progress
        if reducedMotion { return (offset, 0) }
        let turn = sec / swaySec * 2 * Double.pi
        offset.y += bob * sin(turn)
        return (offset, sway * cos(turn))
    }

    /// Its share of full size, `along` of the way from an end that is in view.
    public static func grown(along: Double) -> Double {
        let t = max(0, min(1, along / growShare))
        return t * t * (3 - 2 * t)
    }

    /// The height it is drawn at, in Earth radii: `height`, or less where that would be more than `mostOfPicture`.
    /// `radius` is the Earth's and `ahead` the balloon's distance along the camera's sight, in the same units.
    public static func drawnHeight(radius: Double, ahead: Double, verticalFovDeg: Double) -> Double {
        let tall = height * radius / (2 * max(1e-6, ahead) * tan(verticalFovDeg * .pi / 360))
        return height * min(1, mostOfPicture / max(1e-9, tall))
    }

    /// Where a place seen by the camera lands across the picture (-1 the left edge, 1 the right). `right` and `ahead`
    /// are measured in the camera's own axes; `shift` is the lens's (`BrushCamera.homeBesideShift`).
    public static func across(right: Double, ahead: Double, aspect: Double, verticalFovDeg: Double, shift: Double) -> Double {
        right / (max(1e-6, ahead) * tan(verticalFovDeg * .pi / 360) * aspect) + shift
    }

    /// Under Reduce Motion it stands still, and must be in the picture and beside the Earth: how far to move it across
    /// (0 where it already shows, negative to bring it in from the right), or nil where the globe leaves no room beside
    /// it: then there is none. All in picture half widths: `across` the balloon's middle and `halfWidth` half of it,
    /// `earthAcross` the Earth's middle and `earthHalf` its radius.
    public static func stillShift(across: Double, halfWidth: Double, earthAcross: Double, earthHalf: Double) -> Double? {
        let shift = min(0, stillRightLimit - (across + halfWidth))
        return across + shift - halfWidth < earthAcross + earthHalf ? nil : shift
    }
}
