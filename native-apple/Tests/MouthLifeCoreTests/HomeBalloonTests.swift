import Foundation
import XCTest
import simd
@testable import MouthLifeCore

/// Home's balloon (`HomeBalloon`, `HomeBalloonMesh`). The numbers' twin is checked by tests/homeBalloon.test.ts.
final class HomeBalloonTests: XCTestCase {
    private func molar() throws -> ModelMesh {
        let url = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
            .appendingPathComponent("MouthLifeApp/AppleModels/teeth/molar_stage.mlp")
        return try ModelFile.decodeMesh(Data(contentsOf: url))
    }

    func testItPassesOnceAMinuteAndIsAwayInBetween() {
        XCTAssertEqual(HomeBalloon.at(sec: 0, reducedMotion: false), -1)
        XCTAssertEqual(HomeBalloon.at(sec: 6, reducedMotion: false), 0)
        XCTAssertEqual(HomeBalloon.at(sec: 19, reducedMotion: false), 0.5, accuracy: 1e-9)
        XCTAssertEqual(HomeBalloon.at(sec: 32, reducedMotion: false), -1)
        XCTAssertEqual(HomeBalloon.at(sec: 66, reducedMotion: false), 0)
    }

    func testTheWayAlongItsPathAndStillUnderReduceMotion() {
        let start = HomeBalloon.pose(progress: 0, sec: 0, reducedMotion: false)
        XCTAssertEqual(start.offset.x, 2.1, accuracy: 1e-9)
        XCTAssertEqual(HomeBalloon.pose(progress: 1, sec: 0, reducedMotion: false).offset.x, -2.1, accuracy: 1e-9)
        XCTAssertNotEqual(HomeBalloon.pose(progress: 0.5, sec: 1, reducedMotion: false).offset.y,
                          HomeBalloon.pose(progress: 0.5, sec: 3, reducedMotion: false).offset.y)
        XCTAssertEqual(HomeBalloon.at(sec: 0, reducedMotion: true), HomeBalloon.stillAt)
        let still = HomeBalloon.pose(progress: HomeBalloon.stillAt, sec: 1, reducedMotion: true)
        let later = HomeBalloon.pose(progress: HomeBalloon.stillAt, sec: 4, reducedMotion: true)
        XCTAssertEqual(still.offset, later.offset)
        XCTAssertEqual(still.lean, 0)
        XCTAssertGreaterThan(still.offset.x, 1.3)
    }

    func testTheHatByDate() {
        let days = [(11, 30), (12, 1), (12, 31), (1, 6), (1, 7), (7, 4)]
        XCTAssertEqual(days.map { HomeBalloon.hat(month: $0.0, day: $0.1) }, [false, true, true, true, false, false])
    }

    func testItGrowsAndShrinksAtTheEnds() {
        XCTAssertEqual(HomeBalloon.grown(along: 0), 0)
        XCTAssertEqual(HomeBalloon.grown(along: 0.04), 0.5, accuracy: 1e-9)
        XCTAssertEqual(HomeBalloon.grown(along: 0.5), 1)
    }

    func testItIsNeverDrawnTallerThanItsShareOfThePicture() {
        // a picture two units tall at distance 1: the Earth's radius 0.1 leaves it as it is, radius 1 is too big
        XCTAssertEqual(HomeBalloon.drawnHeight(radius: 0.1, ahead: 1, verticalFovDeg: 90), 0.8, accuracy: 1e-9)
        let drawn = HomeBalloon.drawnHeight(radius: 1, ahead: 1, verticalFovDeg: 90)
        XCTAssertEqual(drawn * 1 / 2, HomeBalloon.mostOfPicture, accuracy: 1e-9)
    }

    func testStillItComesInFromTheEdgeBesideTheEarthOrNotAtAll() {
        XCTAssertEqual(HomeBalloon.stillShift(across: 0.6, halfWidth: 0.1, earthAcross: 0, earthHalf: 0.4), 0)
        XCTAssertEqual(HomeBalloon.stillShift(across: 1.3, halfWidth: 0.1, earthAcross: 0, earthHalf: 0.4)!, 0.84 - 1.3, accuracy: 1e-9)
        XCTAssertNil(HomeBalloon.stillShift(across: 1.3, halfWidth: 0.2, earthAcross: 0, earthHalf: 0.6))
    }

    func testTwoMeshesWithinTheBudgetOneUnitTall() throws {
        let parts = try XCTUnwrap(HomeBalloonMesh.build(tooth: molar()))
        let meshes = [parts.body, parts.hat] // two draw calls
        XCTAssertLessThanOrEqual(meshes.reduce(0) { $0 + $1.triangleCount }, 6000)
        var low: Float = .infinity, high: Float = -.infinity
        for mesh in meshes {
            let count = mesh.positions.count / 3
            XCTAssertEqual(mesh.normals.count, count * 3)
            XCTAssertEqual(mesh.colors.count, count * 4)
            XCTAssertLessThan(Int(mesh.indices.max() ?? 0), count)
            XCTAssertTrue(mesh.positions.allSatisfy(\.isFinite) && mesh.normals.allSatisfy(\.isFinite))
            // nothing near white: its light is 0.9 at most
            XCTAssertLessThan(0.9 * (mesh.colors.enumerated().filter { $0.offset % 4 == 1 }.map(\.element).max() ?? 1), 0.8)
            for i in 0..<count {
                low = min(low, mesh.positions[i * 3 + 1])
                high = max(high, mesh.positions[i * 3 + 1])
            }
        }
        XCTAssertEqual(low, -0.5, accuracy: 0.001)
        XCTAssertEqual(high, 0.5, accuracy: 0.001)
        XCTAssertGreaterThan(parts.width, 0.4)
        XCTAssertLessThan(parts.width, 0.65)
    }
}
