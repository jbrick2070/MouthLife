import Foundation

/// The 3D street props that stand at the skyline drawing's prop anchors, down both sides of the play
/// field (docs/apple-models-plan.md, sprint S3): a kerb lamp whose bulb lights as its district gets
/// clean, and, at one depth on each side, the city's own landmark piece. The models are the VR
/// edition's (`src/quest/assets/props/*.mlp`). Decoration only: hit areas, walls and scoring never move.
public enum CityStreetProps {
    public enum Kind: Equatable, Sendable {
        case lamp
        case landmark(String)
    }

    /// The kerb lamp and its bulb, drawn as two meshes so the bulb can glow on its own.
    public static let lampModel = "kerb_lamp"
    public static let bulbModel = "kerb_lamp_bulb"
    /// World height of a kerb lamp; the drawn roadside pieces are about this tall.
    public static let lampHeight: Double = 2.5
    /// World length of a landmark's largest side.
    public static let landmarkSize: Double = 2.4
    /// Which of `CitySkyline.propDepthFractions` gets the landmark (the others get lamps).
    public static let landmarkDepthIndex = 2

    /// Each city's own landmark piece, by host.
    public static func landmark(forHost hostId: String) -> String? {
        switch hostId {
        case "toronto": return "toronto_watertower"
        case "new_orleans": return "neworleans_riverboat"
        case "tokyo": return "tokyo_vending"
        case "accra": return "accra_canoe"
        case "orbit_aurora": return "aurora_satellite"
        default: return nil
        }
    }

    /// What stands at an anchor of `CitySkyline.propAnchors` (anchors come in pairs, west then east,
    /// one pair per depth). `landmarks` is false where the budget leaves them out (only lamps then).
    public static func kind(anchorIndex: Int, hostId: String, landmarks: Bool) -> Kind {
        if landmarks, anchorIndex / 2 == landmarkDepthIndex, let name = landmark(forHost: hostId) {
            return .landmark(name)
        }
        return .lamp
    }

    /// How far a prop turns to face the stage: the west row looks east, the east row west, each a
    /// little toward the camera in the south.
    public static func turnDeg(mirrored: Bool) -> Double {
        mirrored ? -60 : 60
    }
}
