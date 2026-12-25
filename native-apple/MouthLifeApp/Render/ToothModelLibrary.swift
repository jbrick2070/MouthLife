import Foundation
import ImageIO
import Metal
import MetalKit
import MouthLifeCore
import SceneKit

/// The sculpted teeth's files (AppleModels/teeth), the stage plaque's folds and the globe's map. Where a file is missing
/// or unreadable, the mouth and the stages keep their built-up crowns and plain plaque, the globe its painted continents.
enum ToothModelLibrary {
    /// The four shapes for Home and 2-Min Brush.
    static let mouth: [ToothModels.Name: ModelMesh]? = load("")
    /// Light copies: some sixty stand round a board at once.
    static let stage: [ToothModels.Name: ModelMesh]? = load("_stage")

    private static func load(_ suffix: String) -> [ToothModels.Name: ModelMesh]? {
        var out: [ToothModels.Name: ModelMesh] = [:]
        for name in ToothModels.Name.allCases {
            guard let url = Bundle.main.url(forResource: name.rawValue + suffix, withExtension: "mlp", subdirectory: "AppleModels/teeth"),
                  let mesh = try? ModelFile.decodeMesh(Data(contentsOf: url, options: .mappedIfSafe))
            else {
                crumb("teeth: no readable file for \(name.rawValue)\(suffix); the built-up crowns are used")
                return nil
            }
            out[name] = mesh
        }
        return out
    }

    /// One tooth of the mouth in its own space, as `sculptCrownGeometry` makes it.
    static func crown(_ name: ToothModels.Name, half: SIMD3<Float>, quadrant: Int, index: Int, flipped: Bool) -> SCNGeometry? {
        guard let mesh = mouth?[name] else { return nil }
        var out = ToothModels.Buffers()
        ToothModels.append(mesh, at: ToothModels.Place(
            name: name, center: .zero, half: half,
            quadCode: (Float(quadrant) + 0.5) / 4, toothCode: (Float(index) + 1) * 0.05, flipped: flipped
        ), to: &out)
        return ProceduralMeshBuilder.geometry(out)
    }

    /// A stage's walls and the arch round its board, in one mesh.
    static func stageCrowns(_ cartridge: WorldCartridge) -> SCNGeometry? {
        guard let meshes = stage else { return nil }
        var out = ToothModels.Buffers()
        for place in ToothModels.stagePlaces(cartridge) {
            guard let mesh = meshes[place.name] else { return nil }
            ToothModels.append(mesh, at: place, to: &out)
        }
        return ProceduralMeshBuilder.geometry(out)
    }

    /// The stage plaque's folds as data (not colour), with mipmaps; one plain pixel where the picture is missing.
    static func stageFilm() -> SCNMaterialProperty { repeating(film) }

    /// Cleared enamel's dents and tone, as data in the same way.
    static func stagePolish() -> SCNMaterialProperty { repeating(polish) }

    private static func repeating(_ picture: MTLTexture?) -> SCNMaterialProperty {
        let property = SCNMaterialProperty()
        property.wrapS = .repeat
        property.wrapT = .repeat
        property.mipFilter = .linear
        property.contents = picture ?? plainPixel
        return property
    }

    /// The globe's world map as data: red the coast, green ice, blue dry land; one plain pixel where it is missing.
    static func earthMap() -> SCNMaterialProperty {
        let property = SCNMaterialProperty()
        property.wrapS = .repeat
        property.contents = map ?? plainPixel
        return property
    }

    /// Home's painted globe (colour, and clouds, town lights and land); nil where a file is missing.
    static func paintedEarth() -> (color: SCNMaterialProperty, mask: SCNMaterialProperty)? {
        guard let color = data("home_earth", in: "AppleModels/globe", mipmaps: true),
              let mask = data("home_earth_mask", in: "AppleModels/globe", mipmaps: true)
        else { return nil }
        return (SCNMaterialProperty(contents: color), SCNMaterialProperty(contents: mask))
    }

    private static let device = MTLCreateSystemDefaultDevice()
    private static let film = data("plaque_film", in: "AppleModels/stage", mipmaps: true)
    private static let polish = data("enamel_polish", in: "AppleModels/stage", mipmaps: true)
    private static let map = data("earth_map", in: "AppleModels", mipmaps: false)

    private static func data(_ name: String, in folder: String, mipmaps: Bool) -> MTLTexture? {
        guard let device,
              let url = Bundle.main.url(forResource: name, withExtension: "webp", subdirectory: folder),
              let source = CGImageSourceCreateWithURL(url as CFURL, nil),
              let image = CGImageSourceCreateImageAtIndex(source, 0, nil)
        else {
            crumb("pictures: no readable \(name); the plain look is used")
            return nil
        }
        return try? MTKTextureLoader(device: device).newTexture(
            cgImage: image, options: [.SRGB: false, .generateMipmaps: mipmaps, .textureStorageMode: MTLStorageMode.private.rawValue]
        )
    }

    private static let plainPixel: MTLTexture? = {
        let what = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm, width: 1, height: 1, mipmapped: false)
        let texture = device?.makeTexture(descriptor: what)
        texture?.replace(region: MTLRegionMake2D(0, 0, 1, 1), mipmapLevel: 0, withBytes: [128, 128, 71, 255] as [UInt8], bytesPerRow: 4)
        return texture
    }()
}
