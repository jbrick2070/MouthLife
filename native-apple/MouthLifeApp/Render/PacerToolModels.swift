import CoreGraphics
import Foundation
import ImageIO
import MouthLifeCore
import SceneKit

/// 2-Min Brush's sculpted toothbrush and floss pick (AppleModels/tools), the web's own models turned into this rig's
/// space. With a file missing the built-up tool stays. Web twin: PacerPropRig.ts.
enum PacerToolModels {
    /// The model's size in the brush's space, as on the web.
    private static let scale: Float = 1.3
    /// The floss pick's: with the rig's own 1.16, the web's 1.22.
    private static let flossScale: Float = 1.05
    /// Below this height, and this near the head, the model is bristles (its own units).
    private static let bristleTop: Float = 0.505
    private static let headEnd: Float = 0.8

    /// Bristle tips at z = 0, bristles toward -z, handle up +y. The bristles are a piece of their own, so they still
    /// shake.
    static func toothbrush() -> (body: SCNGeometry, bristles: SCNGeometry)? {
        guard let (mesh, look) = load("toothbrush") else { return nil }
        var body: [UInt16] = []
        var bristles: [UInt16] = []
        for t in stride(from: 0, to: mesh.indices.count, by: 3) {
            let corners = mesh.indices[t..<(t + 3)]
            let isBristle = corners.allSatisfy {
                mesh.positions[Int($0) * 3 + 1] < bristleTop && mesh.positions[Int($0) * 3 + 2] < headEnd
            }
            if isBristle { bristles += corners } else { body += corners }
        }
        // (x, y, z) -> (-x, z, y): a turn, so the faces keep their outside
        let sources = sources(mesh, base: SIMD3(0, mesh.boundsMin.y, 0), scale: scale) { SIMD3(-$0.x, $0.z, $0.y) }
        return (geometry(sources, body, look), geometry(sources, bristles, look))
    }

    /// The strand through the origin along z, across the gap; the handle up +y, away from the gum.
    static func flossPick() -> SCNGeometry? {
        guard let (mesh, look) = load("floss_pick") else { return nil }
        // (x, y, z) -> (-z, y, x): a turn, so the faces keep their outside
        let sources = sources(mesh, base: .zero, scale: flossScale) { SIMD3(-$0.z, $0.y, $0.x) }
        return geometry(sources, mesh.indices, look)
    }

    private static func load(_ name: String) -> (mesh: ModelMesh, look: SCNMaterial)? {
        guard let url = file(name, "mlp"),
              let mesh = try? ModelFile.decodeMesh(Data(contentsOf: url, options: .mappedIfSafe)),
              mesh.uvs != nil, let picture = picture(name)
        else {
            crumb("brush: no readable \(name) model; the built-up one is used")
            return nil
        }
        return (mesh, material(name, picture))
    }

    private static func sources(
        _ mesh: ModelMesh, base: SIMD3<Float>, scale: Float, turned: (SIMD3<Float>) -> SIMD3<Float>
    ) -> [SCNGeometrySource] {
        let n = mesh.vertexCount
        var positions: [Float] = []
        var normals: [Float] = []
        positions.reserveCapacity(n * 3)
        normals.reserveCapacity(n * 3)
        for i in stride(from: 0, to: n * 3, by: 3) {
            let p = turned(SIMD3(mesh.positions[i], mesh.positions[i + 1], mesh.positions[i + 2]) - base) * scale
            let d = turned(SIMD3(mesh.normals[i], mesh.normals[i + 1], mesh.normals[i + 2]))
            positions += [p.x, p.y, p.z]
            normals += [d.x, d.y, d.z]
        }
        return [source(positions, .vertex, 3, n), source(normals, .normal, 3, n), source(mesh.uvs ?? [], .texcoord, 2, n)]
    }

    private static func geometry(_ sources: [SCNGeometrySource], _ indices: [UInt16], _ look: SCNMaterial) -> SCNGeometry {
        let g = SCNGeometry(sources: sources, elements: [SCNGeometryElement(
            data: indices.withUnsafeBufferPointer { Data(buffer: $0) }, primitiveType: .triangles,
            primitiveCount: indices.count / 3, bytesPerIndex: 2
        )])
        g.materials = [look]
        return g
    }

    private static func source(_ v: [Float], _ semantic: SCNGeometrySource.Semantic, _ parts: Int, _ count: Int) -> SCNGeometrySource {
        SCNGeometrySource(
            data: v.withUnsafeBufferPointer { Data(buffer: $0) }, semantic: semantic, vectorCount: count,
            usesFloatComponents: true, componentsPerVector: parts, bytesPerComponent: 4, dataOffset: 0, dataStride: parts * 4
        )
    }

    private static func material(_ name: String, _ picture: CGImage) -> SCNMaterial {
        let m = SCNMaterial()
        m.lightingModel = .physicallyBased
        m.diffuse.contents = picture
        m.diffuse.mipFilter = .linear
        if let relief = self.picture("\(name)_normal") {
            m.normal.contents = relief
            m.normal.mipFilter = .linear
        }
        m.roughness.contents = NSNumber(value: 0.42)
        m.metalness.contents = NSNumber(value: 0.0)
        // a little of its own colour, so it reads against the dark mouth
        m.emission.contents = picture
        m.emission.intensity = 0.22
        return m
    }

    private static func file(_ name: String, _ ext: String) -> URL? {
        Bundle.main.url(forResource: name, withExtension: ext, subdirectory: "AppleModels/tools")
    }

    private static func picture(_ name: String) -> CGImage? {
        guard let url = file(name, "webp"), let source = CGImageSourceCreateWithURL(url as CFURL, nil) else { return nil }
        return CGImageSourceCreateImageAtIndex(source, 0, nil)
    }
}
