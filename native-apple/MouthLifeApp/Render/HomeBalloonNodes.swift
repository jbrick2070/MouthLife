import Foundation
import MouthLifeCore
import SceneKit

/// Home's balloon in SceneKit: one node to place, with the hat as its child. Two draw calls.
final class HomeBalloonNodes {
    /// Test builds only (`--balloon-at=0.5`, `--balloon-hat=on|off`): holds the balloon there, and settles the hat.
    nonisolated(unsafe) static var testAt: Double?
    nonisolated(unsafe) static var testHat: Bool?

    /// The web edition's light for it: from the player's side, so the face reads however Home's view is turned, with
    /// the Earth's blue at the edges as round the globe; never bright enough to glow.
    private static let light = """
    #pragma body
    float3 balloonN = normalize(_surface.normal);
    float balloonDay = max(dot(balloonN, normalize(float3(0.45, 0.5, 0.74))), 0.0);
    float balloonEdge = 1.0 - clamp(dot(balloonN, normalize(_surface.view)), 0.0, 1.0);
    _output.color.rgb = _output.color.rgb * (0.24 + 0.66 * balloonDay) + float3(0.02, 0.07, 0.18) * balloonEdge * balloonEdge * balloonEdge;
    """

    let node: SCNNode
    let hat: SCNNode
    /// The balloon's width, where its height is 1.
    let width: Double

    /// Whether the tooth wears its hat today, by the device's own date.
    static func hatToday() -> Bool {
        if let testHat { return testHat }
        let today = Calendar(identifier: .gregorian).dateComponents([.month, .day], from: Date())
        return HomeBalloon.hat(month: today.month ?? 0, day: today.day ?? 0)
    }

    /// Nil where the tooth's file is missing or unreadable: then there is no balloon.
    init?() {
        guard let tooth = ToothModelLibrary.stage?[.molar], let parts = HomeBalloonMesh.build(tooth: tooth) else { return nil }
        let material = SCNMaterial()
        material.lightingModel = .constant
        material.diffuse.contents = PlatformColor.white
        material.shaderModifiers = [.fragment: Self.light]
        func part(_ mesh: HomeBalloonMesh.Mesh) -> SCNNode {
            let geometry = ProceduralMeshBuilder.makeSCNGeometry(
                positions: mesh.positions, normals: mesh.normals, uvs: [Float](repeating: 0, count: mesh.positions.count / 3 * 2),
                colors: mesh.colors, indices: mesh.indices
            )
            geometry.materials = [material]
            let node = SCNNode(geometry: geometry)
            node.castsShadow = false
            return node
        }
        node = part(parts.body)
        node.name = "home_balloon"
        node.isHidden = true
        hat = part(parts.hat)
        node.addChildNode(hat)
        width = parts.width
    }
}
