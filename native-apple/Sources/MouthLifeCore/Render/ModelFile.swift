import Foundation
import simd

/// One 3D model read from the VR edition's compact files, so the Apple app and the VR edition draw
/// the very same shapes from one copy of each file (see docs/apple-models-plan.md).
///
/// The formats are written, and documented, by scripts/quest/convertProps.mjs (MLP1, one model) and
/// scripts/quest/convertRide.mjs (MLK1, a city's models in one file). Web twins of these readers:
/// src/quest/stage/propAssets.ts and src/quest/finale/rideKit.ts.
public struct ModelMesh: Equatable, Sendable {
    /// x, y, z per vertex, in metres, y up.
    public let positions: [Float]
    /// Unit normals, x, y, z per vertex.
    public let normals: [Float]
    /// Linear red, green, blue per vertex (white on a model that has a picture).
    public let colors: [Float]
    /// u, v per vertex. v runs down the picture from its top row (glTF's way), so the picture is
    /// uploaded unflipped. Nil on a model coloured by its vertices alone.
    public let uvs: [Float]?
    /// One byte per vertex on the few models that carry one (the gate's banner).
    public let mask: [UInt8]?
    public let indices: [UInt16]
    public let boundsMin: SIMD3<Float>
    public let boundsMax: SIMD3<Float>

    public var vertexCount: Int { positions.count / 3 }
    public var triangleCount: Int { indices.count / 3 }
    public var size: SIMD3<Float> { boundsMax - boundsMin }
}

/// A city's models: each with its light far copy.
public struct ModelKit: Equatable, Sendable {
    public struct Model: Equatable, Sendable {
        public let near: ModelMesh
        public let far: ModelMesh
    }

    public let models: [String: Model]
    /// Model names in the file's own order.
    public let names: [String]
}

public enum ModelFileError: Error, Equatable {
    case notAModel
    case notAKit
    case truncated
    case badIndex
    case badTable
    case missingFarCopy(String)
}

public enum ModelFile {
    public static let headerBytes = 48

    /// Reads one MLP1 model. Throws unless every byte is accounted for and every index is in range.
    public static func decodeMesh(_ data: Data) throws -> ModelMesh {
        try data.withUnsafeBytes { raw -> ModelMesh in
            guard raw.count >= headerBytes, tag(raw, 0) == "MLP1" else { throw ModelFileError.notAModel }
            let n = Int(u32(raw, 8))
            let indexCount = Int(u32(raw, 12))
            let flags = u32(raw, 20)
            let hasMask = flags & 1 != 0
            let hasUVs = flags & 2 != 0

            // Check the whole length first, so nothing below reads past the end.
            var need = headerBytes + n * 6 + n * 3 + n * 3
            if hasUVs { need += n * 4 }
            if hasMask { need += n }
            need += need % 2
            need += indexCount * 2
            guard n > 0, indexCount % 3 == 0, need == raw.count else { throw ModelFileError.truncated }

            let lo = SIMD3<Float>(f32(raw, 24), f32(raw, 28), f32(raw, 32))
            let hi = SIMD3<Float>(f32(raw, 36), f32(raw, 40), f32(raw, 44))
            let span = hi - lo

            var o = headerBytes
            var positions = [Float](repeating: 0, count: n * 3)
            for i in 0..<(n * 3) {
                let axis = i % 3
                positions[i] = lo[axis] + Float(u16(raw, o)) / 65535 * span[axis]
                o += 2
            }
            var normals = [Float](repeating: 0, count: n * 3)
            for i in 0..<(n * 3) {
                normals[i] = Float(Int8(bitPattern: raw[o])) / 127
                o += 1
            }
            var colors = [Float](repeating: 0, count: n * 3)
            for i in 0..<(n * 3) {
                colors[i] = toLinear(Float(raw[o]) / 255)
                o += 1
            }
            var uvs: [Float]?
            if hasUVs {
                var out = [Float](repeating: 0, count: n * 2)
                for i in 0..<(n * 2) {
                    out[i] = Float(u16(raw, o)) / 65535
                    o += 2
                }
                uvs = out
            }
            var mask: [UInt8]?
            if hasMask {
                mask = Array(raw[o..<(o + n)])
                o += n
            }
            o += o % 2
            var indices = [UInt16](repeating: 0, count: indexCount)
            for i in 0..<indexCount {
                let v = u16(raw, o)
                guard Int(v) < n else { throw ModelFileError.badIndex }
                indices[i] = v
                o += 2
            }
            return ModelMesh(
                positions: positions, normals: normals, colors: colors, uvs: uvs, mask: mask,
                indices: indices, boundsMin: lo, boundsMax: hi
            )
        }
    }

    /// Reads an MLK1 kit: every model must come with its `_far` copy.
    public static func decodeKit(_ data: Data) throws -> ModelKit {
        struct Entry: Decodable {
            let name: String
            let offset: Int
            let bytes: Int
        }
        guard data.count >= 8, data.prefix(4).elementsEqual("MLK1".utf8) else { throw ModelFileError.notAKit }
        let start = data.startIndex
        let jsonLength = data.withUnsafeBytes { Int(u32($0, 4)) }
        guard jsonLength > 0, 8 + jsonLength <= data.count else { throw ModelFileError.truncated }
        guard let list = try? JSONDecoder().decode([Entry].self, from: data.subdata(in: (start + 8)..<(start + 8 + jsonLength)))
        else { throw ModelFileError.badTable }
        // The models start at the next multiple of four after the table.
        let base = (8 + jsonLength + 3) / 4 * 4

        var meshes: [String: ModelMesh] = [:]
        var order: [String] = []
        for entry in list {
            // Each number is checked alone first: a table entry near Int.max would overflow the sums
            // below, and an overflow stops the app instead of throwing.
            guard entry.offset >= 0, entry.bytes > 0, entry.offset <= data.count, entry.bytes <= data.count,
                  meshes[entry.name] == nil
            else { throw ModelFileError.badTable }
            let from = base + entry.offset
            guard from + entry.bytes <= data.count else { throw ModelFileError.badTable }
            meshes[entry.name] = try decodeMesh(data.subdata(in: (start + from)..<(start + from + entry.bytes)))
            order.append(entry.name)
        }
        var models: [String: ModelKit.Model] = [:]
        var names: [String] = []
        for name in order where !name.hasSuffix("_far") {
            guard let near = meshes[name], let far = meshes[name + "_far"] else { throw ModelFileError.missingFarCopy(name) }
            models[name] = ModelKit.Model(near: near, far: far)
            names.append(name)
        }
        return ModelKit(models: models, names: names)
    }

    /// The files keep colours sRGB-encoded; the renderer works in linear light.
    static func toLinear(_ c: Float) -> Float {
        c <= 0.04045 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4)
    }

    private static func tag(_ raw: UnsafeRawBufferPointer, _ at: Int) -> String {
        String(decoding: raw[at..<(at + 4)], as: UTF8.self)
    }

    private static func u16(_ raw: UnsafeRawBufferPointer, _ at: Int) -> UInt16 {
        UInt16(littleEndian: raw.loadUnaligned(fromByteOffset: at, as: UInt16.self))
    }

    private static func u32(_ raw: UnsafeRawBufferPointer, _ at: Int) -> UInt32 {
        UInt32(littleEndian: raw.loadUnaligned(fromByteOffset: at, as: UInt32.self))
    }

    private static func f32(_ raw: UnsafeRawBufferPointer, _ at: Int) -> Float {
        Float(bitPattern: u32(raw, at))
    }
}
