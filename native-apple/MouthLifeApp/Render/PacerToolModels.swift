import CoreGraphics
import Foundation
import ImageIO
import MouthLifeCore
import SceneKit

/// 2-Min Brush's sculpted toothbrush (AppleModels/tools), the web's own model turned into this brush's space:
/// bristle tips at z = 0, bristles toward -z, handle up +y. The bristles are a piece of their own, so they still
/// shake. With a file missing the built-up brush stays. Web twin: PacerPropRig.ts.
enum PacerToolModels {
    /// The model's size in the brush's space, as on the web.
    private static let scale: Float = 1.3
    /// Below this height, and this near the head, the model is bristles (its own units).
    private static let bristleTop: Float = 0.505
    private static let headEnd: Float = 0.8

    static func toothbrush() -> (body: SCNGeometry, bristles: SCNGeometry)? {
        guard let url = file("toothbrush", "mlp"),
              let mesh = try? ModelFile.decodeMesh(Data(contentsOf: url, options: .mappedIfSafe)),
              let uvs = mesh.uvs, let picture = picture("toothbrush")
        else {
            crumb("brush: no readable toothbrush model; the built-up brush is used")
            return nil
        }
        let n = mesh.vertexCount
        var positions = [Float](repeating: 0, count: n * 3)
        var normals = [Float](repeating: 0, count: n * 3)
        for i in 0..<n {
            // (x, y, z) -> (-x, z, y): a turn, so the faces keep their outside
            positions[i * 3] = -mesh.positions[i * 3] * scale
            positions[i * 3 + 1] = mesh.positions[i * 3 + 2] * scale
            positions[i * 3 + 2] = (mesh.positions[i * 3 + 1] - mesh.boundsMin.y) * scale
            normals[i * 3] = -mesh.normals[i * 3]
            normals[i * 3 + 1] = mesh.normals[i * 3 + 2]
            normals[i * 3 + 2] = mesh.normals[i * 3 + 1]
        }
        var body: [UInt16] = []
        var bristles: [UInt16] = []
        for t in stride(from: 0, to: mesh.indices.count, by: 3) {
            let corners = mesh.indices[t..<(t + 3)]
            let isBristle = corners.allSatisfy {
                mesh.positions[Int($0) * 3 + 1] < bristleTop && mesh.positions[Int($0) * 3 + 2] < headEnd
            }
            if isBristle { bristles += corners } else { body += corners }
        }
        let sources = [
            source(positions, .vertex, 3, n), source(normals, .normal, 3, n), source(uvs, .texcoord, 2, n)
        ]
        let look = material(picture)
        func geometry(_ indices: [UInt16]) -> SCNGeometry {
            let g = SCNGeometry(sources: sources, elements: [SCNGeometryElement(
                data: indices.withUnsafeBufferPointer { Data(buffer: $0) }, primitiveType: .triangles,
                primitiveCount: indices.count / 3, bytesPerIndex: 2
            )])
            g.materials = [look]
            return g
        }
        return (geometry(body), geometry(bristles))
    }

    private static func source(_ v: [Float], _ semantic: SCNGeometrySource.Semantic, _ parts: Int, _ count: Int) -> SCNGeometrySource {
        SCNGeometrySource(
            data: v.withUnsafeBufferPointer { Data(buffer: $0) }, semantic: semantic, vectorCount: count,
            usesFloatComponents: true, componentsPerVector: parts, bytesPerComponent: 4, dataOffset: 0, dataStride: parts * 4
        )
    }

    private static func material(_ picture: CGImage) -> SCNMaterial {
        let m = SCNMaterial()
        m.lightingModel = .physicallyBased
        m.diffuse.contents = picture
        m.diffuse.mipFilter = .linear
        if let relief = self.picture("toothbrush_normal") {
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
