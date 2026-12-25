import XCTest

/// Guards the app's shader text and textures need, which only a device or a validation run would miss.
final class ShaderGuardTests: XCTestCase {
    private func render(_ name: String) throws -> String {
        let file = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
            .appendingPathComponent("MouthLifeApp/Render/\(name).swift")
        return try String(contentsOf: file, encoding: .utf8)
    }

    /// Two unit vectors' dot can come out a hair over 1, and `pow` of the negative rest is not a number.
    func testFacingStaysWithinNoneAndOneBeforeAPower() throws {
        let gems = try render("EnamelCrystalModel")
        XCTAssertEqual(gems.components(separatedBy: "float facing = clamp(dot(n, v), 0.0, 1.0);").count, 4)
        XCTAssertFalse(gems.contains("float facing = max("))
        let shaders = try render("EnamelShaders")
        let globe = try XCTUnwrap(shaders.components(separatedBy: "static let paintedEarthSurfaceModifierMSL").last?
            .components(separatedBy: "static let atmosphereFragmentModifierMSL").first)
        XCTAssertTrue(globe.contains("float NdotV = clamp(dot(N, V), 0.0, 1.0);"))
        XCTAssertTrue(try render("SpriteModels").contains("pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 2.5)"))
    }

    /// The hardness samples' shader declares `samplePaint`, so every sample sets it, with one white pixel where it
    /// has no picture.
    func testEveryHardnessSampleSetsItsPicture() throws {
        let gems = try render("EnamelCrystalModel")
        let sample = try XCTUnwrap(gems.components(separatedBy: "private static func sampleMaterial(").last)
        XCTAssertTrue(sample.contains("if let film = texture ?? Self.texture([255, 255, 255, 255], 1) {"))
        // still read only where there is a picture
        XCTAssertTrue(sample.contains("texture == nil ? 0 : 1"))
    }
}
