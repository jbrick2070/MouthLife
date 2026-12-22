import Foundation
import Metal
import MouthLifeCore
import SceneKit
import simd

/// One city's 3D models and the picture they share, read from the same files the VR edition ships
/// (`ride/<city>.mlk` and `.webp` in the app bundle; see docs/apple-models-plan.md).
/// Web twin of the look: src/quest/finale/rideShaders.ts (CITY_FRAG).
final class CityModelLibrary: @unchecked Sendable {
    let city: String
    let kit: ModelKit
    /// The city's picture as a texture. Its alpha is the window light, so it is handed to the shader
    /// as its own texture and never as a material's diffuse (SceneKit would see through the walls).
    let picture: SCNMaterialProperty

    private init(city: String, kit: ModelKit, picture: SCNMaterialProperty) {
        self.city = city
        self.kit = kit
        self.picture = picture
    }

    // MARK: - Loading (one city at a time)

    /// Held for a whole load, so two loads never decode at once. The main thread leaves a stage through
    /// `unload`, which must not wait for one: it takes only `lock`, held for a moment.
    private static let loadLock = NSLock()
    /// Guards `current` and `unloads`.
    private static let lock = NSLock()
    nonisolated(unsafe) private static var current: CityModelLibrary?
    /// Counts `unload` calls: a load that one overtook hands its models to its caller but keeps nothing.
    nonisolated(unsafe) private static var unloads = 0

    private static func loaded(city: String) -> CityModelLibrary? {
        lock.withLock { current?.city == city ? current : nil }
    }

    /// The city's models, from memory when it is the city loaded last. Nil when the files are missing
    /// or unreadable (the flat drawing is used instead). Reads files: never call on the render thread.
    static func load(city: String) -> CityModelLibrary? {
        if let ready = loaded(city: city) { return ready }
        loadLock.lock()
        defer { loadLock.unlock() }
        if let ready = loaded(city: city) { return ready }
        let unloadsBefore = lock.withLock {
            current = nil
            return unloads
        }
        guard let library = read(city: city) else { return nil }
        lock.withLock { if unloads == unloadsBefore { current = library } }
        return library
    }

    /// Reads the city's files and keeps nothing: the grand ending's credits stand one city after another.
    static func read(city: String) -> CityModelLibrary? {
        guard let kitURL = Bundle.main.url(forResource: city, withExtension: "mlk", subdirectory: "ride"),
              let pictureURL = Bundle.main.url(forResource: city, withExtension: "webp", subdirectory: "ride")
        else {
            crumb("city models: no files for \(city)")
            return nil
        }
        do {
            let kit = try ModelFile.decodeKit(Data(contentsOf: kitURL, options: .mappedIfSafe))
            let image = try ModelPictureFile.load(pictureURL)
            guard let texture = makeTexture(image) else {
                crumb("city models: no texture for \(city)")
                return nil
            }
            let property = SCNMaterialProperty(contents: texture)
            return CityModelLibrary(city: city, kit: kit, picture: property)
        } catch {
            crumb("city models: \(city) unreadable: \(error)")
            return nil
        }
    }

    /// Frees the loaded city (on leaving the stage).
    static func unload() {
        lock.withLock {
            current = nil
            unloads += 1
        }
    }

    private static func makeTexture(_ image: ModelPicture) -> MTLTexture? {
        guard let device = MTLCreateSystemDefaultDevice() else { return nil }
        // sRGB, so the shader reads linear colours; the alpha (the window light) stays as stored.
        let descriptor = MTLTextureDescriptor.texture2DDescriptor(
            pixelFormat: .rgba8Unorm_srgb, width: image.width, height: image.height, mipmapped: true
        )
        descriptor.usage = [.shaderRead, .renderTarget]
        guard let texture = device.makeTexture(descriptor: descriptor) else { return nil }
        image.rgba.withUnsafeBytes { raw in
            guard let base = raw.baseAddress else { return }
            texture.replace(
                region: MTLRegionMake2D(0, 0, image.width, image.height),
                mipmapLevel: 0, withBytes: base, bytesPerRow: image.width * 4
            )
        }
        if let queue = device.makeCommandQueue(), let buffer = queue.makeCommandBuffer(), let blit = buffer.makeBlitCommandEncoder() {
            blit.generateMipmaps(for: texture)
            blit.endEncoding()
            buffer.commit()
            buffer.waitUntilCompleted()
        }
        return texture
    }

    // MARK: - Geometry

    /// One model placed in the world.
    struct Instance {
        let mesh: ModelMesh
        let transform: simd_float4x4
    }

    /// The transform that stands a unit model at `position`, `size` across, turned about the upright
    /// axis and then leaned back (its top toward the north) about its foot. `outerTurnDeg` turns the
    /// whole leaned model once more about the upright axis (a city ending's facing along the relief).
    static func transform(
        position: SIMD3<Float>, size: Float, turnDeg: Float, leanDeg: Float = 0, outerTurnDeg: Float = 0
    ) -> simd_float4x4 {
        let lean = simd_float4x4(simd_quatf(angle: -leanDeg * .pi / 180, axis: SIMD3<Float>(1, 0, 0)))
        let outer = simd_float4x4(simd_quatf(angle: outerTurnDeg * .pi / 180, axis: SIMD3<Float>(0, 1, 0)))
        let turn = outer * lean * simd_float4x4(simd_quatf(angle: turnDeg * .pi / 180, axis: SIMD3<Float>(0, 1, 0)))
        var scale = matrix_identity_float4x4
        scale.columns.0.x = size
        scale.columns.1.y = size
        scale.columns.2.z = size
        var move = matrix_identity_float4x4
        move.columns.3 = SIMD4<Float>(position, 1)
        return move * turn * scale
    }

    /// Bakes every instance into one mesh, so models that never move cost one draw between them.
    static func mergedGeometry(_ instances: [Instance]) -> SCNGeometry? {
        let vertexCount = instances.reduce(0) { $0 + $1.mesh.vertexCount }
        let indexCount = instances.reduce(0) { $0 + $1.mesh.indices.count }
        guard vertexCount > 0, indexCount > 0 else { return nil }
        var positions = [Float]()
        var normals = [Float]()
        var uvs = [Float]()
        var indices = [UInt32]()
        positions.reserveCapacity(vertexCount * 3)
        normals.reserveCapacity(vertexCount * 3)
        uvs.reserveCapacity(vertexCount * 2)
        indices.reserveCapacity(indexCount)
        var base: UInt32 = 0
        for instance in instances {
            let mesh = instance.mesh
            let m = instance.transform
            // Sizes are the same on every axis, so the turn alone carries the normals.
            let turn = simd_float3x3(
                simd_normalize(SIMD3<Float>(m.columns.0.x, m.columns.0.y, m.columns.0.z)),
                simd_normalize(SIMD3<Float>(m.columns.1.x, m.columns.1.y, m.columns.1.z)),
                simd_normalize(SIMD3<Float>(m.columns.2.x, m.columns.2.y, m.columns.2.z))
            )
            for i in 0..<mesh.vertexCount {
                let p = m * SIMD4<Float>(mesh.positions[i * 3], mesh.positions[i * 3 + 1], mesh.positions[i * 3 + 2], 1)
                positions.append(p.x); positions.append(p.y); positions.append(p.z)
                let n = simd_normalize(turn * SIMD3<Float>(mesh.normals[i * 3], mesh.normals[i * 3 + 1], mesh.normals[i * 3 + 2]))
                normals.append(n.x); normals.append(n.y); normals.append(n.z)
                if let source = mesh.uvs {
                    uvs.append(source[i * 2]); uvs.append(source[i * 2 + 1])
                } else {
                    uvs.append(0); uvs.append(0)
                }
            }
            for index in mesh.indices { indices.append(base + UInt32(index)) }
            base += UInt32(mesh.vertexCount)
        }
        let positionSource = SCNGeometrySource(
            data: positions.withUnsafeBufferPointer { Data(buffer: $0) }, semantic: .vertex, vectorCount: vertexCount,
            usesFloatComponents: true, componentsPerVector: 3, bytesPerComponent: 4, dataOffset: 0, dataStride: 12
        )
        let normalSource = SCNGeometrySource(
            data: normals.withUnsafeBufferPointer { Data(buffer: $0) }, semantic: .normal, vectorCount: vertexCount,
            usesFloatComponents: true, componentsPerVector: 3, bytesPerComponent: 4, dataOffset: 0, dataStride: 12
        )
        let uvSource = SCNGeometrySource(
            data: uvs.withUnsafeBufferPointer { Data(buffer: $0) }, semantic: .texcoord, vectorCount: vertexCount,
            usesFloatComponents: true, componentsPerVector: 2, bytesPerComponent: 4, dataOffset: 0, dataStride: 8
        )
        let element = SCNGeometryElement(
            data: indices.withUnsafeBufferPointer { Data(buffer: $0) },
            primitiveType: .triangles, primitiveCount: indexCount / 3, bytesPerIndex: 4
        )
        return SCNGeometry(sources: [positionSource, normalSource, uvSource], elements: [element])
    }

    // MARK: - The look

    static let windowStepsKey = "windowSteps"
    static let pictureKey = "cityPicture"
    private static let lookKey = "cityLook"

    /// A material for this city's models. `windowSteps` holds a district's four light levels (see
    /// `CitySkyline.stepLevel`); each window picks one of the four from where it stands.
    /// `haze`: the evening haze a far row stands in, its linear colour and how much of it.
    func material(windowSteps: SIMD4<Float>, glowBoost: Float = 1, haze: SIMD4<Float> = .zero) -> SCNMaterial {
        let material = SCNMaterial()
        material.lightingModel = .constant
        // A plain white diffuse: the shader below works out the whole colour. Constant lighting still
        // adds ambient light times the ambient colour; keep that at zero.
        material.diffuse.contents = RenderBridge.color(hex: 0xFFFFFF)
        material.locksAmbientWithDiffuse = false
        material.ambient.contents = RenderBridge.color(hex: 0x000000)
        material.isDoubleSided = false
        material.shaderModifiers = [.geometry: Self.geometryModifier, .surface: Self.surfaceModifier]
        material.setValue(picture, forKey: Self.pictureKey)
        material.setValue(NSValue(scnVector4: SCNVector4(windowSteps.x, windowSteps.y, windowSteps.z, windowSteps.w)), forKey: Self.windowStepsKey)
        material.setValue(NSValue(scnVector4: SCNVector4(glowBoost, 0, 0, 0)), forKey: Self.lookKey)
        material.setValue(NSValue(scnVector4: SCNVector4(haze.x, haze.y, haze.z, haze.w)), forKey: "cityHaze")
        return material
    }

    private static let geometryModifier = """
    #pragma varyings
    float3 cityLocalPos;
    float2 cityUV;

    #pragma body
    out.cityLocalPos = _geometry.position.xyz;
    out.cityUV = _geometry.texcoords[0];
    """

    // The look is written in pieces, so the city ending's shader (FinaleCityModels.swift) lights its
    // models exactly as the stage does and only changes how the windows and the walls follow the show.

    /// The picture's colour, the sky and low sun on the surface, and the cool edge's inputs.
    static let lookSample = """
    constexpr sampler citySampler(coord::normalized, address::clamp_to_edge, filter::linear, mip_filter::linear, max_anisotropy(4), lod_clamp(0.0, 7.0));
    float4 cityTex = cityPicture.sample(citySampler, in.cityUV);
    float cityGlow = max(0.0, cityTex.a * 2.0 - 1.0);
    float3 cityN = normalize((scn_frame.inverseViewTransform * float4(_surface.normal, 0.0)).xyz);
    float3 cityP = (scn_frame.inverseViewTransform * float4(_surface.position, 1.0)).xyz;
    float3 cityV = normalize(scn_frame.inverseViewTransform[3].xyz - cityP);

    float3 citySun = normalize(float3(0.55, 0.42, 0.72));
    float3 cityLight = mix(float3(0.30, 0.33, 0.46), float3(0.60, 0.66, 0.84), cityN.y * 0.5 + 0.5);
    cityLight += float3(1.0, 0.80, 0.58) * max(0.0, dot(cityN, citySun)) * 0.78;
    float3 cityCol = cityTex.rgb * cityLight;

    float3 cityCell = floor(in.cityLocalPos * float3(3.6, 4.2, 3.6));
    float cityOwn = fract(sin(dot(cityCell, float3(12.9898, 78.233, 37.719))) * 43758.5453);
    """

    /// The stage's windows: each picks one of the district's four switches from where it stands.
    private static let lookStageWindows = """
    float cityStep = windowSteps[int(min(3.0, floor(cityOwn * 4.0)))];
    float cityOn = clamp((cityStep - 0.14) / 0.68, 0.0, 1.12) * cityLook.x;
    """

    /// Lamplight for windows, a sign's own colour for signs.
    static let lookShine = """
    float3 cityLamp = mix(float3(1.0, 0.70, 0.30), float3(0.46, 0.86, 1.0), smoothstep(0.0, 0.08, cityTex.b - cityTex.r));
    float cityVivid = max(cityTex.r, max(cityTex.g, cityTex.b)) - min(cityTex.r, min(cityTex.g, cityTex.b));
    float citySign = smoothstep(0.28, 0.5, cityVivid);
    float3 cityShine = mix(cityLamp * (1.0 + 0.45 * cityTex.g), cityTex.rgb * 1.25 + 0.04, citySign);
    """

    private static let lookStageMix = """
    // An unlit window is dark glass, not a painted square.
    cityCol = mix(cityCol, cityCol * 0.55, cityGlow * (1.0 - min(1.0, cityOn)));
    cityCol = mix(cityCol, cityShine, cityGlow * min(1.0, cityOn));
    cityCol += cityShine * cityGlow * max(0.0, cityOn - 1.0);
    """

    /// A glossy highlight and a cool edge, scaled by `strength` (an expression).
    static func lookGloss(strength: String) -> String {
        """
        float3 cityHalf = normalize(cityV + citySun);
        cityCol += float3(1.0, 0.95, 0.86) * pow(max(0.0, dot(cityN, cityHalf)), 42.0) * 0.35 * \(strength);
        cityCol += float3(0.55, 0.72, 1.0) * pow(1.0 - max(0.0, dot(cityN, cityV)), 3.2) * 0.14 * \(strength);
        """
    }

    /// Sky light from above, a warm low sun from the east, a glossy highlight and a cool edge: a toy
    /// city at sunrise. Windows shine in lamplight, signs in their own colour, each on one of the
    /// district's four switches.
    private static let surfaceModifier = """
    #pragma arguments
    texture2d<float> cityPicture;
    float4 windowSteps;
    float4 cityLook;
    float4 cityHaze;

    #pragma body
    \(lookSample)
    \(lookStageWindows)
    \(lookShine)
    \(lookStageMix)

    \(lookGloss(strength: "1.0"))
    cityCol = mix(cityCol, cityHaze.rgb, cityHaze.w);

    _surface.diffuse = float4(cityCol, 1.0);
    _surface.emission = float4(0.0);
    _surface.specular = float4(0.0);
    """
}
