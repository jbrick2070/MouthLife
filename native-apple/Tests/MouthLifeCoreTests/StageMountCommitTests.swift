import XCTest

/// A stage is built on the main thread and drawn on the render thread. SceneKit keeps the main
/// thread's changes in a transaction until its run loop turns, so a frame drawn before that sees a
/// morpher without its targets, and setting a weight on it crashes (iPhone 16 Pro, 1.3.0 build 27,
/// 2026-12-29: `PopBursts.warmUp` in the first frame of a dive).
final class StageMountCommitTests: XCTestCase {
    func testAStageIsCommittedBeforeTheRenderThreadMayDrawIt() throws {
        let root = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        let source = try String(
            contentsOf: root.appendingPathComponent("MouthLifeApp/Render/MouthLifeSceneController.swift"), encoding: .utf8)
        let start = try XCTUnwrap(source.range(of: "@MainActor public func mountStage("))
        let end = try XCTUnwrap(source.range(of: "\n    }\n", range: start.upperBound..<source.endIndex))
        let body = source[start.lowerBound..<end.lowerBound]

        // The lock is held to the end of the mount, and the commit is the last thing done under it.
        let lock = try XCTUnwrap(body.range(of: "stageLock.lock()"))
        let release = try XCTUnwrap(body.range(of: "defer { stageLock.unlock() }"))
        let flush = try XCTUnwrap(body.range(of: "SCNTransaction.flush()"), "mountStage must commit the stage it built")
        XCTAssertLessThan(lock.lowerBound, release.lowerBound)
        XCTAssertLessThan(release.lowerBound, flush.lowerBound)
        XCTAssertEqual(body.components(separatedBy: "stageLock.unlock()").count, 2, "the lock must not open early")
        XCTAssertTrue(body[flush.upperBound...].allSatisfy(\.isWhitespace), "nothing may change the scene after the commit")

        // The commit waits for a frame in progress, so that frame must never wait for the lock.
        let render = try XCTUnwrap(source.range(of: "updateArcadeFrame(rawDt: rawDt"))
        let before = source[..<render.lowerBound]
        let gate = try XCTUnwrap(before.range(of: "stageLock.", options: .backwards))
        XCTAssertTrue(source[gate.lowerBound...].hasPrefix("stageLock.try()"))
    }
}
