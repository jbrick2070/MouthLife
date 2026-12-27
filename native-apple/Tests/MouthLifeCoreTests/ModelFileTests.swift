#if canImport(ImageIO)
import CoreGraphics
#endif
import CryptoKit
import Foundation
import simd
import XCTest
@testable import MouthLifeCore

/// The Apple app reads the VR edition's own model files (docs/apple-models-plan.md). These tests read
/// every shipped file straight from src/quest/assets, so a file the converter changes is caught here.
final class ModelFileTests: XCTestCase {
    /// The repository's root, found from this file's own path.
    static let repo: URL = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
    static let assets = repo.appendingPathComponent("src/quest/assets")

    private func files(_ folder: String, _ ext: String) throws -> [URL] {
        try FileManager.default.contentsOfDirectory(at: Self.assets.appendingPathComponent(folder), includingPropertiesForKeys: nil)
            .filter { $0.pathExtension == ext }
            .sorted { $0.lastPathComponent < $1.lastPathComponent }
    }

    private func check(_ mesh: ModelMesh, _ name: String, file: StaticString = #filePath, line: UInt = #line) {
        XCTAssertGreaterThan(mesh.triangleCount, 0, name, file: file, line: line)
        XCTAssertEqual(mesh.normals.count, mesh.positions.count, name, file: file, line: line)
        XCTAssertEqual(mesh.colors.count, mesh.positions.count, name, file: file, line: line)
        if let uvs = mesh.uvs {
            XCTAssertEqual(uvs.count, mesh.vertexCount * 2, name, file: file, line: line)
            XCTAssertTrue(uvs.allSatisfy { $0 >= 0 && $0 <= 1 }, "\(name): a UV outside the picture", file: file, line: line)
        }
        if let mask = mesh.mask { XCTAssertEqual(mask.count, mesh.vertexCount, name, file: file, line: line) }
        // Every vertex inside the stated bounds, and the bounds actually reached on each axis.
        var lo = SIMD3<Float>(repeating: .infinity), hi = SIMD3<Float>(repeating: -.infinity)
        for i in 0..<mesh.vertexCount {
            let p = SIMD3<Float>(mesh.positions[i * 3], mesh.positions[i * 3 + 1], mesh.positions[i * 3 + 2])
            lo = simd_min(lo, p)
            hi = simd_max(hi, p)
        }
        for axis in 0..<3 {
            XCTAssertEqual(lo[axis], mesh.boundsMin[axis], accuracy: 1e-4, "\(name) min \(axis)", file: file, line: line)
            XCTAssertEqual(hi[axis], mesh.boundsMax[axis], accuracy: 1e-4, "\(name) max \(axis)", file: file, line: line)
        }
        // Normals are unit length to within the file's one-byte steps.
        for i in 0..<mesh.vertexCount {
            let n = SIMD3<Float>(mesh.normals[i * 3], mesh.normals[i * 3 + 1], mesh.normals[i * 3 + 2])
            XCTAssertEqual(simd_length(n), 1, accuracy: 0.03, "\(name) normal \(i)", file: file, line: line)
        }
    }

    func testLightColonySharesTheGroundedFlowersPaintCoordinates() throws {
        let url = Self.assets.appendingPathComponent("vr/vr_colony_light.mlp")
        let mesh = try ModelFile.decodeMesh(Data(contentsOf: url))
        check(mesh, url.lastPathComponent)
        XCTAssertNotNil(mesh.uvs)
        XCTAssertEqual(mesh.triangleCount, 500)
        XCTAssertEqual(mesh.boundsMin.y, 0, accuracy: 0.005)
        XCTAssertEqual(mesh.size.y, 0.52, accuracy: 0.01)
        for axis in [0, 2] {
            XCTAssertEqual(mesh.boundsMin[axis], -1.05, accuracy: 0.03)
            XCTAssertEqual(mesh.boundsMax[axis], 1.05, accuracy: 0.03)
        }
        #if canImport(ImageIO)
        for name in ["vr_colony_light.webp", "vr_colony_light_normal.webp"] {
            let map = try ModelPictureFile.load(Self.assets.appendingPathComponent("vr/" + name))
            XCTAssertEqual(map.width, 512)
            XCTAssertEqual(map.height, 512)
        }
        #endif
    }

    func testLightGermCentersTheWheelOnTheAxle() throws {
        let url = Self.assets.appendingPathComponent("vr/vr_germ_light.mlp")
        let mesh = try ModelFile.decodeMesh(Data(contentsOf: url))
        check(mesh, url.lastPathComponent)
        XCTAssertNotNil(mesh.uvs)
        XCTAssertEqual(mesh.triangleCount, 900)
        for axis in 0..<3 {
            XCTAssertEqual(mesh.boundsMin[axis] + mesh.boundsMax[axis], 0, accuracy: 0.005)
        }
        XCTAssertEqual(mesh.boundsMax.x, 0.55, accuracy: 0.005)
        XCTAssertLessThan(mesh.size.z, 0.6)
        #if canImport(ImageIO)
        for name in ["vr_germ_light.webp", "vr_germ_light_normal.webp"] {
            let map = try ModelPictureFile.load(Self.assets.appendingPathComponent("vr/" + name))
            XCTAssertEqual(map.width, 512)
            XCTAssertEqual(map.height, 512)
        }
        #endif
    }

    func testLightSugarKeepsTheFullClustersFootprintAndFitsItsRing() throws {
        let url = Self.assets.appendingPathComponent("vr/vr_sugar_light.mlp")
        let mesh = try ModelFile.decodeMesh(Data(contentsOf: url))
        check(mesh, url.lastPathComponent)
        XCTAssertNotNil(mesh.uvs)
        XCTAssertLessThanOrEqual(mesh.triangleCount, 600)
        XCTAssertEqual(mesh.boundsMin.y, 0, accuracy: 0.005)
        XCTAssertEqual(mesh.size.y, 1.75, accuracy: 0.005)
        for axis in [0, 2] {
            XCTAssertEqual((mesh.boundsMin[axis] + mesh.boundsMax[axis]) * 0.5, 0, accuracy: 0.005)
            XCTAssertLessThan(mesh.size[axis], 2.1)
        }
        #if canImport(ImageIO)
        for name in ["vr_sugar_light.webp", "vr_sugar_light_normal.webp"] {
            let map = try ModelPictureFile.load(Self.assets.appendingPathComponent("vr/" + name))
            XCTAssertEqual(map.width, 512)
            XCTAssertEqual(map.height, 512)
        }
        #endif
    }

    func testEveryCityKitDecodes() throws {
        let kits = try files("ride", "mlk")
        XCTAssertEqual(kits.map { $0.deletingPathExtension().lastPathComponent },
                       ["accra", "grand", "new_orleans", "orbit_aurora", "tokyo", "toronto"])
        for url in kits {
            let kit = try ModelFile.decodeKit(Data(contentsOf: url))
            XCTAssertFalse(kit.names.isEmpty, url.lastPathComponent)
            for name in kit.names {
                let model = try XCTUnwrap(kit.models[name])
                check(model.near, "\(url.lastPathComponent) \(name)")
                check(model.far, "\(url.lastPathComponent) \(name)_far")
                XCTAssertNotNil(model.near.uvs, "\(name): a city model draws from the city's picture")
                XCTAssertLessThanOrEqual(model.near.triangleCount, 8000, "\(name): over the ride's triangle cap")
                XCTAssertLessThanOrEqual(model.far.triangleCount, model.near.triangleCount, "\(name): far copy heavier than near")
            }
        }
    }

    #if os(macOS)
    /// The app's "City models" build phase, run here: the five cities, every model the app reads as it was, and
    /// nothing that only the VR edition reads.
    func testTheAppCarriesTheCitiesWithoutWhatOnlyVRReads() throws {
        let app = Self.repo.appendingPathComponent("native-apple")
        let out = FileManager.default.temporaryDirectory.appendingPathComponent("ride-\(UUID().uuidString)")
        defer { try? FileManager.default.removeItem(at: out) }
        let run = Process()
        run.executableURL = URL(fileURLWithPath: "/usr/bin/xcrun")
        run.arguments = ["python3", app.appendingPathComponent("Scripts/city_kits.py").path, Self.assets.appendingPathComponent("ride").path, out.path]
        try run.run()
        run.waitUntilExit()
        XCTAssertEqual(run.terminationStatus, 0)

        let names = CityFinale.hostIds.flatMap { ["\($0).mlk", "\($0).webp"] }.sorted()
        XCTAssertEqual(try FileManager.default.contentsOfDirectory(atPath: out.path).sorted(), names)
        for name in names {
            let whole = try Data(contentsOf: Self.assets.appendingPathComponent("ride/\(name)"))
            let kept = try Data(contentsOf: out.appendingPathComponent(name))
            if name.hasSuffix(".webp") {
                XCTAssertEqual(kept, whole, name)
            } else {
                XCTAssertNotNil(whole.range(of: Data("_mid_far".utf8)), name)
                XCTAssertNil(kept.range(of: Data("_mid_far".utf8)), name)
                XCTAssertEqual(try ModelFile.decodeKit(kept), try ModelFile.decodeKit(whole), name)
            }
        }

        // the folder itself is not copied any more, and Xcode knows every file the phase reads and writes
        let project = try String(contentsOf: app.appendingPathComponent("MouthLife.xcodeproj/project.pbxproj"), encoding: .utf8)
        XCTAssertFalse(project.contains("ride in Resources"))
        for name in names {
            XCTAssertTrue(project.contains("\"$(SRCROOT)/../src/quest/assets/ride/\(name)\""), name)
            XCTAssertTrue(project.contains("\"$(TARGET_BUILD_DIR)/$(UNLOCALIZED_RESOURCES_FOLDER_PATH)/ride/\(name)\""), name)
        }
    }
    #endif

    func testTorontoHasItsLandmarks() throws {
        let kit = try ModelFile.decodeKit(Data(contentsOf: Self.assets.appendingPathComponent("ride/toronto.mlk")))
        for name in ["cn_tower", "city_hall", "stadium", "bank_tower", "brick_tower", "glass_tower", "row_house", "streetcar", "sailboat", "maple_tree"] {
            XCTAssertNotNil(kit.models[name], name)
        }
        let tower = try XCTUnwrap(kit.models["cn_tower"]).near
        XCTAssertEqual(tower.triangleCount, 6000)
        // Models stand upright, y up, and each is sized to fit a box one unit across: the CN Tower is
        // one unit tall and much narrower (its flared legs are what give it any width).
        XCTAssertEqual(tower.size.y, 1, accuracy: 0.01)
        XCTAssertGreaterThan(tower.size.y, tower.size.x * 2)
        XCTAssertGreaterThan(tower.size.y, tower.size.z * 2)
    }

    func testEveryPropAndTheTeethDecode() throws {
        for url in try files("props", "mlp") {
            check(try ModelFile.decodeMesh(Data(contentsOf: url)), url.lastPathComponent)
        }
        let teeth = try ModelFile.decodeKit(Data(contentsOf: Self.assets.appendingPathComponent("mouth/teeth.mlk")))
        XCTAssertFalse(teeth.names.isEmpty)
    }

    func testBadFilesAreRefused() throws {
        let good = try Data(contentsOf: Self.assets.appendingPathComponent("props/kerb_lamp.mlp"))
        XCTAssertThrowsError(try ModelFile.decodeMesh(Data("nope".utf8))) { XCTAssertEqual($0 as? ModelFileError, .notAModel) }
        XCTAssertThrowsError(try ModelFile.decodeMesh(good.dropLast(2))) { XCTAssertEqual($0 as? ModelFileError, .truncated) }
        XCTAssertThrowsError(try ModelFile.decodeMesh(good + Data([0, 0]))) { XCTAssertEqual($0 as? ModelFileError, .truncated) }
        var wild = good
        wild[wild.count - 1] = 0xFF
        wild[wild.count - 2] = 0xFF
        XCTAssertThrowsError(try ModelFile.decodeMesh(wild)) { XCTAssertEqual($0 as? ModelFileError, .badIndex) }
        XCTAssertThrowsError(try ModelFile.decodeKit(good)) { XCTAssertEqual($0 as? ModelFileError, .notAKit) }
        // A slice of a larger buffer reads the same as a copy of it.
        let padded = Data([1, 2, 3]) + good
        XCTAssertEqual(try ModelFile.decodeMesh(padded.dropFirst(3)), try ModelFile.decodeMesh(good))
    }

    /// A kit whose table points far outside the file is refused, not added up until the sum overflows.
    func testKitTableOutsideTheFileIsRefused() throws {
        func kit(_ table: String) -> Data {
            let json = Data(table.utf8)
            var data = Data("MLK1".utf8)
            withUnsafeBytes(of: UInt32(json.count).littleEndian) { data.append(contentsOf: $0) }
            data.append(json)
            data.append(Data(count: (4 - data.count % 4) % 4 + 64))
            return data
        }
        for table in [
            #"[{"name":"x","offset":9223372036854775800,"bytes":8}]"#,
            #"[{"name":"x","offset":0,"bytes":9223372036854775800}]"#,
            #"[{"name":"x","offset":60,"bytes":8}]"#,
            #"[{"name":"x","offset":-4,"bytes":8}]"#,
        ] {
            XCTAssertThrowsError(try ModelFile.decodeKit(kit(table)), table) {
                XCTAssertEqual($0 as? ModelFileError, .badTable, table)
            }
        }
    }

    /// docs/vr-assets.md lists every shipped file with its SHA-256; the Apple app bundles those same files.
    func testShippedFilesMatchTheAssetList() throws {
        let doc = try String(contentsOf: Self.repo.appendingPathComponent("docs/vr-assets.md"), encoding: .utf8)
        var checked = 0
        for line in doc.split(separator: "\n") {
            let cells = line.split(separator: "|").map { $0.trimmingCharacters(in: CharacterSet(charactersIn: " `")) }
            guard cells.count == 3, cells[2].count == 64, let bytes = Int(cells[1].replacingOccurrences(of: ",", with: "")) else { continue }
            let data = try Data(contentsOf: Self.assets.appendingPathComponent(cells[0]))
            XCTAssertEqual(data.count, bytes, cells[0])
            XCTAssertEqual(SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined(), cells[2], cells[0])
            checked += 1
        }
        XCTAssertGreaterThanOrEqual(checked, 13, "the asset list's table of shipped files was not found")
    }

    #if canImport(ImageIO)
    func testCityPictureKeepsItsColoursUnderTheWindowLight() throws {
        let picture = try ModelPictureFile.load(Self.assets.appendingPathComponent("ride/toronto.webp"))
        XCTAssertEqual(picture.width, 2048)
        XCTAssertEqual(picture.height, 2048)
        XCTAssertEqual(picture.rgba.count, 2048 * 2048 * 4)
        // The alpha is the window light, and the shader reads it as alpha * 2 - 1: a wall is one half
        // (128), a window is above it. Mostly walls, some windows; the little below one half is the shade on the
        // teeth of the VR flight's portal, which `max(0, …)` leaves out here.
        var windows = 0, walls = 0, brighterThanAlpha = 0, below = 0
        var i = 0
        while i < picture.rgba.count {
            let a = picture.rgba[i + 3]
            if a < 128 { below += 1 }
            if a > 191 { windows += 1 } else if a <= 130 { walls += 1 }
            // A colour brighter than its alpha cannot come out of a decoder that multiplied by alpha.
            if max(picture.rgba[i], picture.rgba[i + 1], picture.rgba[i + 2]) > a { brighterThanAlpha += 1 }
            i += 4
        }
        XCTAssertLessThan(below, 2048 * 2048 / 100)
        XCTAssertGreaterThan(windows, 1000)
        XCTAssertGreaterThan(walls, windows)
        XCTAssertGreaterThan(brighterThanAlpha, walls / 4, "the colours look multiplied by the alpha")
    }

    /// A picture with no padding after each row is copied in one go; one with padding is read pixel by
    /// pixel. Both must give the same bytes.
    func testPictureReadsTheSameWithAndWithoutRowPadding() throws {
        let w = 5, h = 3
        var pixels = [UInt8]()
        for i in 0..<(w * h) { pixels += [UInt8(i * 7 % 256), UInt8(200 - i), UInt8(i * 13 % 256), UInt8(128 + i)] }
        func image(rowBytes: Int) throws -> CGImage {
            var bytes = [UInt8]()
            for y in 0..<h {
                bytes += pixels[(y * w * 4)..<((y + 1) * w * 4)]
                bytes += [UInt8](repeating: 0xEE, count: rowBytes - w * 4)
            }
            let provider = try XCTUnwrap(CGDataProvider(data: Data(bytes) as CFData))
            return try XCTUnwrap(CGImage(
                width: w, height: h, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: rowBytes,
                space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.last.rawValue),
                provider: provider, decode: nil, shouldInterpolate: false, intent: .defaultIntent
            ))
        }
        let tight = try ModelPictureFile.straightRGBA(image(rowBytes: w * 4))
        let padded = try ModelPictureFile.straightRGBA(image(rowBytes: w * 4 + 12))
        XCTAssertEqual(tight.rgba, pixels)
        XCTAssertEqual(padded, tight)
    }
    #endif
}
