import Foundation

/// The one star shape: five points with rounded tips (a four-point sparkle reads as another
/// company's mark). Screen coordinates, y down, the first tip straight up.
public enum FiveStar {
    public struct Point: Equatable, Sendable {
        public var x: Double
        public var y: Double
    }

    /// One tip: the edge arrives at `enter`, curves through `tip` to `leave`, and runs to `valley`.
    public struct Tip: Equatable, Sendable {
        public var enter: Point
        public var tip: Point
        public var leave: Point
        public var valley: Point
    }

    /// How deep the valleys sit, as a share of the radius.
    public static let valleyShare = 0.45
    /// How much of each edge next to a tip is rounded off.
    public static let rounding = 0.22

    public static func tips(centerX: Double, centerY: Double, radius: Double) -> [Tip] {
        func at(_ degrees: Double, _ r: Double) -> Point {
            let a = (degrees - 90) * .pi / 180
            return Point(x: centerX + r * cos(a), y: centerY + r * sin(a))
        }
        func toward(_ a: Point, _ b: Point, _ t: Double) -> Point {
            Point(x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t)
        }
        return (0..<5).map { i in
            let angle = Double(i) * 72
            let tip = at(angle, radius)
            let before = at(angle - 36, radius * valleyShare)
            let after = at(angle + 36, radius * valleyShare)
            return Tip(enter: toward(tip, before, rounding), tip: tip, leave: toward(tip, after, rounding), valley: after)
        }
    }
}
