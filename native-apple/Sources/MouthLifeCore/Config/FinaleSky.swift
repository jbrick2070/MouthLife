/// The city stage's painted evening (StageSky), seen again in the finale's sky. Only a part of each strip is
/// used: the part without its painted sun, moon or mountain, since the finale has its own sun and repeats the
/// picture round the sky. Station Aurora keeps its sky: its strip is all aurora, and the finale draws its own.
/// Web twin: models/finaleSkyStrip.ts (the same numbers).
public enum FinaleSky {
    /// `from` and `wide`: the part of the strip used (shares of its width). `repeats`: how often round the circle (even).
    public struct Lay: Sendable {
        public let from: Double
        public let wide: Double
        public let repeats: Int
    }

    public static let lays: [String: Lay] = [
        "toronto": Lay(from: 0, wide: 0.75, repeats: 4),
        "new_orleans": Lay(from: 0, wide: 0.72, repeats: 4),
        "tokyo": Lay(from: 0, wide: 0.34, repeats: 6),
        "accra": Lay(from: 0.32, wide: 0.68, repeats: 4),
    ]
}
