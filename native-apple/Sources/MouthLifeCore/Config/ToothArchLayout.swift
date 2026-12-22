import Foundation

/// Where each of the 32 drawn teeth stands on the Tooth Atlas's chart: two arches, the crowns' centres on a half
/// ellipse with even gaps between neighbours, the roots outward. In the chart's own units, `width` by `height`.
public enum ToothArchLayout {
    public struct Place: Equatable, Sendable {
        public let universal: Int
        /// The crown's centre; y runs down.
        public let x: Double
        public let y: Double
        /// Clockwise turn of a picture drawn roots up, in radians.
        public let turn: Double
    }

    public static let width = 360.0
    public static let height = 366.0
    /// A drawing is 32 by 44 (src/ui/drawnArt.ts), shown this much larger.
    public static let toothScale = 1.05
    /// From the drawing's middle down to the middle of its crown.
    public static let crownDrop = 8.0 * toothScale
    public static let upperCenterY = 155.0
    public static let lowerCenterY = 211.0
    static let radiusX = 144.0
    static let radiusY = 120.0

    /// How wide each kind of tooth is drawn.
    public static func crownWidth(_ category: ToothCategory) -> Double {
        switch category {
        case .incisor: return 17 * toothScale
        case .canine: return 17.5 * toothScale
        case .premolar: return 20 * toothScale
        case .molar: return 28.5 * toothScale
        }
    }

    /// The room between neighbours: a tooth's tap area reaches half of it to either side.
    public static let gap = gap(widths(Array(1...16)))

    /// #1...#16 along the top and #32...#17 along the bottom, both from the patient's right (the chart's left).
    public static let places: [Place] = row(Array(1...16), upper: true) + row(Array((17...32).reversed()), upper: false)

    private static let steps = 720
    /// The length along the arch at each step, from its left end.
    private static let lengths: [Double] = {
        var lengths = [0.0]
        for i in 1...steps {
            let a = point(Double(i - 1) / Double(steps)), b = point(Double(i) / Double(steps))
            lengths.append(lengths[i - 1] + hypot(b.x - a.x, b.y - a.y))
        }
        return lengths
    }()

    private static func widths(_ teeth: [Int]) -> [Double] {
        teeth.map { crownWidth(DentalChart.tooth(byUniversal: $0).category) }
    }

    private static func gap(_ widths: [Double]) -> Double {
        let ends = (widths[0] + widths[widths.count - 1]) / 2
        return (lengths[steps] - widths.reduce(0, +) + ends) / Double(widths.count - 1)
    }

    private static func row(_ teeth: [Int], upper: Bool) -> [Place] {
        let widths = widths(teeth)
        let gap = gap(widths)
        var along = 0.0
        return teeth.indices.map { i in
            if i > 0 { along += (widths[i - 1] + widths[i]) / 2 + gap }
            let k = min(steps - 1, max(0, (lengths.firstIndex { $0 >= along } ?? steps) - 1))
            let t = (Double(k) + (along - lengths[k]) / (lengths[k + 1] - lengths[k])) / Double(steps)
            let p = point(min(1, max(0, t)))
            // straight out of the arch, where the roots point
            let turn = atan2(p.x / (radiusX * radiusX), p.y / (radiusY * radiusY))
            return Place(
                universal: teeth[i],
                x: width / 2 + p.x,
                y: upper ? upperCenterY - p.y : lowerCenterY + p.y,
                turn: upper ? turn : .pi - turn
            )
        }
    }

    /// A point of the arch round its own centre, y up: 0 is its left end, 1 its right.
    private static func point(_ t: Double) -> (x: Double, y: Double) {
        (-cos(.pi * t) * radiusX, sin(.pi * t) * radiusY)
    }
}
