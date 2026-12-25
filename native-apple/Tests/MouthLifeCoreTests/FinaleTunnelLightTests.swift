import XCTest

/// The tunnel's teeth are dimmed by `enamel()` with the giant tooth, so they need the web's own light: their full
/// colour at 0.16 (the web edition: `emissiveIntensity` in FinaleStage3D.ts). Mixed toward black in screen colours, the same 0.16 was about a tenth as much.
final class FinaleTunnelLightTests: XCTestCase {
    func testTheTunnelsTeethGlowAsTheWebsDo() throws {
        let file = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
            .appendingPathComponent("MouthLifeApp/Render/CityFinaleScene.swift")
        let app = try String(contentsOf: file, encoding: .utf8)
        let tunnel = try XCTUnwrap(app.components(separatedBy: "private func buildWormhole()").last?
            .components(separatedBy: "private func placeWormhole(").first)
        XCTAssertEqual(tunnel.components(separatedBy: ".emission.intensity = 0.16").count, 3)
        XCTAssertTrue(tunnel.contains("accent.emission.contents = RenderBridge.color(hex: CityFinale.finishEnamel(.polished).base)"))
        XCTAssertTrue(tunnel.contains("mat.emission.contents = RenderBridge.color(hex: shade)"))
    }
}
