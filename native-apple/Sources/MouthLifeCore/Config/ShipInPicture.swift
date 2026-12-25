import Foundation
import simd

/// The ship stays whole in the picture on the flight that opens a city's finale. On an upright screen the
/// picture is narrow and the ship, leading round the landmarks, flew half out of its side.
/// Web twin: models/shipInPicture.ts (the same numbers).
public enum ShipInPicture {
    /// Never nearer the camera than about this (world units), and how softly it gets there.
    public static let near = 2.4
    public static let soft = 3.0
    /// The share of the half picture the ship's middle keeps to.
    public static let side = 0.42
    /// Full below the first aspect (width over height), gone at the second.
    public static let aspects = (1.0, 1.3)
    /// Let go between these show times, before the camera hands over to the hero shot.
    public static let letGo = (4.2, 5.2)

    /// `at` (world) moved sideways, and away from the lens, so that it stays in the picture of a camera at
    /// `camera` looking along `forward`, with `right` across and a vertical angle of `fovDegrees`.
    public static func keep(
        _ at: SIMD3<Double>, camera: SIMD3<Double>, forward: SIMD3<Double>, right: SIMD3<Double>,
        fovDegrees: Double, aspect: Double, t: Double
    ) -> SIMD3<Double> {
        let strength = (1 - CityFinale.smooth01((aspect - aspects.0) / (aspects.1 - aspects.0)))
            * (1 - CityFinale.smooth01((t - letGo.0) / (letGo.1 - letGo.0)))
        if strength <= 0 { return at }
        let moved = at - camera
        let z = simd_dot(moved, forward)
        let x = simd_dot(moved, right)
        let z2 = near + log1p(exp((z - near) * soft)) / soft
        let limit = side * z2 * tan(fovDegrees * Double.pi / 360) * aspect
        return at + forward * ((z2 - z) * strength) + right * ((limit * tanh(x / limit) - x) * strength)
    }
}
