import XCTest

/// The grand ending's painted skies, ready before the show.
final class FinaleSkyStripsTests: XCTestCase {
    private func render(_ name: String) throws -> String {
        let file = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
            .appendingPathComponent("MouthLifeApp/Render/\(name).swift")
        return try String(contentsOf: file, encoding: .utf8)
    }

    /// The credits' skies reach SceneKit as decoded, mipmapped textures with sRGB colours, never as the lazy
    /// picture it would decode in the first frame that shows it.
    func testTheCreditsSkiesAreDecodedBeforeTheShow() throws {
        let finale = try render("CityFinaleScene")
        let load = try XCTUnwrap(finale.components(separatedBy: "private func loadSkyStrips()").last?
            .components(separatedBy: "private func setSky(").first)
        XCTAssertTrue(load.contains("options: [.SRGB: true, .generateMipmaps: true,"))
        XCTAssertFalse(load.contains("SCNMaterialProperty(contents: image)"))
    }
}
