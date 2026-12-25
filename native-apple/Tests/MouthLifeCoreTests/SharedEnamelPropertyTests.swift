import XCTest

/// SceneKit remembers the last material a property was given to as its owner, without keeping it alive.
final class SharedEnamelPropertyTests: XCTestCase {
    func testTheEnamelOwnsItsSurfaceMapAgainAfterTheDomesHaveShared() throws {
        let file = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
            .appendingPathComponent("MouthLifeApp/Render/MouthLifeSceneController.swift")
        let source = try String(contentsOf: file, encoding: .utf8)
        let shared = #"setValue(arcadeEnamelController.uploader.materialProperty, forKey: "surfaceMap")"#
        let lent = try XCTUnwrap(source.range(of: "shell.geometry?.firstMaterial?." + shared))
        let takenBack = try XCTUnwrap(source.range(of: "arcadeEnamelController.material." + shared))
        XCTAssertLessThan(lent.lowerBound, takenBack.lowerBound)
        // no later hand-out to a material that lives only as long as the stage
        XCTAssertEqual(source.components(separatedBy: shared).count, 3)
    }
}
