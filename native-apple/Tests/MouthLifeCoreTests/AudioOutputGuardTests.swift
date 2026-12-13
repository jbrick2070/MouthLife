import XCTest
import MouthLifeCore

final class AudioOutputGuardTests: XCTestCase {
    func testUnavailableOutputIsSkippedUntilAValidRouteAppears() {
        for rate in [0, -1, .infinity, -.infinity, Double.nan] {
            XCTAssertNil(AudioOutputGuard.sourceRate(sampleRate: rate, channels: 2))
        }
        XCTAssertNil(AudioOutputGuard.sourceRate(sampleRate: 48_000, channels: 0))
        XCTAssertEqual(AudioOutputGuard.sourceRate(sampleRate: 44_100, channels: 1), 44_100)
        XCTAssertEqual(AudioOutputGuard.sourceRate(sampleRate: 48_000, channels: 2), 48_000)
    }

    func testSourceRateMatchesKernelEvenOnUnusualRoutes() {
        XCTAssertEqual(AudioOutputGuard.sourceRate(sampleRate: 8_000, channels: 1), 22_050)
        XCTAssertEqual(AudioOutputGuard.sourceRate(sampleRate: 192_000, channels: 6), 96_000)
    }

    func testFloatBufferBounds() {
        for channels: UInt32 in [1, 2] {
            let bytes = 256 * channels * UInt32(MemoryLayout<Float>.stride)
            XCTAssertTrue(AudioOutputGuard.canWrite(frames: 256, channels: channels, byteCount: bytes))
            XCTAssertFalse(AudioOutputGuard.canWrite(frames: 256, channels: channels, byteCount: bytes - 1))
            XCTAssertFalse(AudioOutputGuard.canWrite(frames: 256, channels: channels, byteCount: 0))
            XCTAssertFalse(AudioOutputGuard.canWrite(frames: 0, channels: channels, byteCount: bytes))
            XCTAssertFalse(AudioOutputGuard.canWrite(frames: .max, channels: channels, byteCount: .max))
        }
        XCTAssertFalse(AudioOutputGuard.canWrite(frames: 1, channels: 0, byteCount: 16))
        XCTAssertFalse(AudioOutputGuard.canWrite(frames: 1, channels: 3, byteCount: 16))
    }
}
