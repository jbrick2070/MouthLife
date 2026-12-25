import XCTest

/// AGENTS.md section 2: no per-frame allocations, and the render thread only tries the locks it shares.
final class RenderThreadReadsTests: XCTestCase {
    private func render(_ name: String) throws -> String {
        let file = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
            .appendingPathComponent("MouthLifeApp/Render/\(name).swift")
        return try String(contentsOf: file, encoding: .utf8)
    }

    func testTheBeaconsStonesAreKeptNotAskedForEachFrame() throws {
        let scene = try render("MouthLifeSceneController")
        let beacons = try XCTUnwrap(scene.components(separatedBy: "for beacon in snap.beacons {").last?
            .components(separatedBy: "if let zipHint").first)
        XCTAssertFalse(beacons.contains("childNodes"))
        XCTAssertTrue(beacons.contains("stage.relayBeaconStones[beacon.index]"))
        let builder = try render("ProceduralMeshBuilder")
        XCTAssertTrue(builder.contains("relayBeaconStones.append(stone)"))
        XCTAssertTrue(builder.contains("nodes.relayBeaconStones = relayBeaconStones"))
    }

    func testHomesSkyIsOnlyTried() throws {
        let scene = try render("MouthLifeSceneController")
        XCTAssertFalse(scene.contains("homeSky.withLock {"))
        XCTAssertEqual(scene.components(separatedBy: "homeSky.withLockIfAvailable").count, 2)
    }
}
