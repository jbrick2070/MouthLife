@testable import MouthLifeCore
import XCTest

final class WatchSongGateTests: XCTestCase {
    func testAPressTriesAgainWhenTheSystemNeverSaidTheInterruptionEnded() {
        var gate = WatchSongGate()
        XCTAssertTrue(gate.mayTry(at: 100))
        gate.interruption(began: true)
        XCTAssertFalse(gate.mayTry(at: 10_000))
        gate.playerAsked()
        XCTAssertTrue(gate.mayTry(at: 10_000))
    }

    func testAFailedTryWaitsFiveSecondsAndKeepsBeingRetried() {
        var gate = WatchSongGate()
        gate.failed(at: 100)
        XCTAssertFalse(gate.mayTry(at: 104.9))
        XCTAssertTrue(gate.mayTry(at: 105))
        gate.failed(at: 105)
        XCTAssertFalse(gate.mayTry(at: 109.9))
        XCTAssertTrue(gate.mayTry(at: 110))
        gate.failed(at: 110)
        gate.playerAsked()
        XCTAssertTrue(gate.mayTry(at: 111))
    }

    func testANewInterruptionBlocksAgainAndItsEndClearsTheWait() {
        var gate = WatchSongGate()
        gate.playerAsked()
        gate.interruption(began: true)
        XCTAssertFalse(gate.mayTry(at: 1))
        gate.failed(at: 1)
        gate.interruption(began: false)
        XCTAssertTrue(gate.mayTry(at: 1))
    }
}
