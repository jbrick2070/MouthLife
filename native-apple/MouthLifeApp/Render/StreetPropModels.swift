import Foundation
import ImageIO
import MouthLifeCore
import SceneKit
import simd

/// The 3D street props down both sides of a stage (see CityStreetProps in MouthLifeCore): kerb lamps
/// whose bulbs light as their district gets clean, and each city's own landmark piece. The models are
/// the VR edition's (`props/*.mlp` in the app bundle, from src/quest/assets/props).
enum StreetPropModels {
    /// One bulb's material and the light it follows.
    struct Bulb {
        let material: SCNMaterial
        let district: Int
        let step: Int
    }

    /// Reads files: never call on the render thread. Nil when a file is missing (the drawing is used).
    static func build(cartridge: WorldCartridge, landmarks: Bool) -> (node: SCNNode, bulbs: [Bulb])? {
        guard let lamp = mesh(CityStreetProps.lampModel), let bulbMesh = mesh(CityStreetProps.bulbModel) else { return nil }
        let root = SCNNode()
        root.name = "street_props"
        let lampGeometry = geometry(lamp)
        lampGeometry.materials = [lampMaterial()]
        let bulbGeometryTemplate = geometry(bulbMesh)
        // The bulb is the glass head on top of the post, in the post's own frame: both share one
        // scale and foot, and the lamp's height runs to the top of the bulb.
        let lampScale = Float(CityStreetProps.lampHeight) / max(bulbMesh.boundsMax.y - lamp.boundsMin.y, 1e-3)
        var bulbs: [Bulb] = []
        var landmarkGeometry: SCNGeometry?

        let anchors = CitySkyline.propAnchors(worldWidth: cartridge.worldWidth, worldDepth: cartridge.worldDepth)
        for (index, anchor) in anchors.enumerated() {
            let district = cartridge.districts.isEmpty ? 0 : CitySkyline.districtIndex(districts: cartridge.districts, worldX: anchor.x)
            let turn = Float(CityStreetProps.turnDeg(mirrored: anchor.mirrored) * .pi / 180)
            let holder = SCNNode()
            holder.simdPosition = SIMD3<Float>(Float(anchor.x), Float(CitySkyline.propBaseY), Float(anchor.z))
            holder.simdOrientation = simd_quatf(angle: turn, axis: SIMD3<Float>(0, 1, 0))
            switch CityStreetProps.kind(anchorIndex: index, hostId: cartridge.hostId, landmarks: landmarks) {
            case .lamp:
                let body = SCNNode(geometry: lampGeometry)
                body.simdScale = SIMD3<Float>(repeating: lampScale)
                body.simdPosition = SIMD3<Float>(-lamp.center.x, -lamp.boundsMin.y, -lamp.center.z) * lampScale
                let bulbGeometry = bulbGeometryTemplate.copy() as! SCNGeometry
                let step = CitySkyline.propStep(anchorIndex: index)
                let material = bulbMaterial()
                bulbGeometry.materials = [material]
                bulbs.append(Bulb(material: material, district: district, step: step))
                let glow = SCNNode(geometry: bulbGeometry)
                body.addChildNode(glow)
                holder.addChildNode(body)
            case .landmark(let name):
                if landmarkGeometry == nil, let model = mesh(name), let picture = picture(name) {
                    let made = geometry(model)
                    made.materials = [landmarkMaterial(picture)]
                    landmarkGeometry = made
                    landmarkSize = model.size
                    landmarkFoot = SIMD3<Float>(model.center.x, model.boundsMin.y, model.center.z)
                }
                guard let made = landmarkGeometry else { continue }
                let scale = Float(CityStreetProps.landmarkSize) / max(simd_reduce_max(landmarkSize), 1e-3)
                let body = SCNNode(geometry: made)
                body.simdScale = SIMD3<Float>(repeating: scale)
                body.simdPosition = -landmarkFoot * scale
                holder.addChildNode(body)
            }
            root.addChildNode(holder)
        }
        root.enumerateHierarchy { node, _ in node.castsShadow = false }
        return (root, bulbs)
    }

    // The landmark's measures, kept from its one load per build.
    nonisolated(unsafe) private static var landmarkSize = SIMD3<Float>(repeating: 1)
    nonisolated(unsafe) private static var landmarkFoot = SIMD3<Float>(repeating: 0)

    // MARK: - Files

    private static func url(_ name: String, _ ext: String) -> URL? {
        Bundle.main.url(forResource: name, withExtension: ext, subdirectory: "props")
    }

    private static func mesh(_ name: String) -> ModelMesh? {
        guard let url = url(name, "mlp") else {
            crumb("street props: no file for \(name)")
            return nil
        }
        do {
            return try ModelFile.decodeMesh(Data(contentsOf: url, options: .mappedIfSafe))
        } catch {
            crumb("street props: \(name) unreadable: \(error)")
            return nil
        }
    }

    private static func picture(_ name: String) -> CGImage? {
        guard let url = url(name, "webp"), let source = CGImageSourceCreateWithURL(url as CFURL, nil) else { return nil }
        return CGImageSourceCreateImageAtIndex(source, 0, nil)
    }

    // MARK: - Geometry and looks

    /// Shared with the compact sugar model, which has the same MLP vertex layout.
    static func geometry(_ mesh: ModelMesh) -> SCNGeometry {
        let n = mesh.vertexCount
        var sources = [
            SCNGeometrySource(
                data: mesh.positions.withUnsafeBufferPointer { Data(buffer: $0) }, semantic: .vertex, vectorCount: n,
                usesFloatComponents: true, componentsPerVector: 3, bytesPerComponent: 4, dataOffset: 0, dataStride: 12
            ),
            SCNGeometrySource(
                data: mesh.normals.withUnsafeBufferPointer { Data(buffer: $0) }, semantic: .normal, vectorCount: n,
                usesFloatComponents: true, componentsPerVector: 3, bytesPerComponent: 4, dataOffset: 0, dataStride: 12
            )
        ]
        if let uvs = mesh.uvs {
            sources.append(SCNGeometrySource(
                data: uvs.withUnsafeBufferPointer { Data(buffer: $0) }, semantic: .texcoord, vectorCount: n,
                usesFloatComponents: true, componentsPerVector: 2, bytesPerComponent: 4, dataOffset: 0, dataStride: 8
            ))
        } else {
            // Vertex colours, which SceneKit multiplies into the diffuse. The file's colours are linear.
            var rgba = [Float]()
            rgba.reserveCapacity(n * 4)
            for i in 0..<n { rgba += [mesh.colors[i * 3], mesh.colors[i * 3 + 1], mesh.colors[i * 3 + 2], 1] }
            sources.append(SCNGeometrySource(
                data: rgba.withUnsafeBufferPointer { Data(buffer: $0) }, semantic: .color, vectorCount: n,
                usesFloatComponents: true, componentsPerVector: 4, bytesPerComponent: 4, dataOffset: 0, dataStride: 16
            ))
        }
        let element = SCNGeometryElement(
            data: mesh.indices.withUnsafeBufferPointer { Data(buffer: $0) },
            primitiveType: .triangles, primitiveCount: mesh.triangleCount, bytesPerIndex: 2
        )
        return SCNGeometry(sources: sources, elements: [element])
    }

    private static func lampMaterial() -> SCNMaterial {
        let material = SCNMaterial()
        material.lightingModel = .physicallyBased
        material.diffuse.contents = RenderBridge.color(hex: 0xFFFFFF)
        material.metalness.contents = NSNumber(value: 0.35)
        material.roughness.contents = NSNumber(value: 0.45)
        return material
    }

    private static func bulbMaterial() -> SCNMaterial {
        let material = SCNMaterial()
        material.lightingModel = .constant
        material.diffuse.contents = RenderBridge.color(hex: 0x3A3326)
        material.emission.contents = RenderBridge.color(hex: 0xFFD27A)
        material.emission.intensity = 0
        // Unlit, the bulb is frosted glass (it was a flat brown disc); it warms into its glow (web: LAMP_FRAG).
        material.shaderModifiers = [.fragment: """
        #pragma arguments
        float bulbCold;
        #pragma body
        float3 n = normalize(_surface.normal);
        float edge = pow(1.0 - min(abs(dot(n, normalize(_surface.view))), 1.0), 2.0);
        float shine = pow(max(dot(n, normalize(float3(-0.35, 0.55, 0.76))), 0.0), 24.0);
        float3 glass = float3(0.22, 0.29, 0.36) + float3(0.85, 0.93, 1.0) * shine * 0.35 + float3(0.30, 0.45, 0.60) * edge * 0.35;
        _output.color.rgb = mix(_output.color.rgb, glass, bulbCold);
        """]
        material.setValue(NSNumber(value: Float(1)), forKey: "bulbCold")
        return material
    }

    private static func landmarkMaterial(_ picture: CGImage) -> SCNMaterial {
        let material = SCNMaterial()
        material.lightingModel = .physicallyBased
        material.diffuse.contents = picture
        material.diffuse.mipFilter = .linear
        material.roughness.contents = NSNumber(value: 0.55)
        material.metalness.contents = NSNumber(value: 0.1)
        // A little of its own colour, so it reads in the dim corners of the stage.
        material.emission.contents = picture
        material.emission.intensity = 0.18
        return material
    }
}

private extension ModelMesh {
    var center: SIMD3<Float> { (boundsMin + boundsMax) * 0.5 }
}
