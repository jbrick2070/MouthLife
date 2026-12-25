@testable import MouthLifeCore
import XCTest

/// An acidic spot costs care points at the pace tender gums do. Twin of `tests/careWarningPace.test.ts`.
final class CareWarningPaceTests: XCTestCase {
    private final class Heard: @unchecked Sendable {
        var acidScrubs = 0
        var gumWarnings = 0
    }

    private let save = SaveSystem.createDefaultSave(nowEpochMs: 1_700_000_000_000)

    /// HYDRA-1 parked at `z`, facing the south gum, in city 2 (the one with tender gums).
    private func parked(_ z: Double) -> (WorldSession, Heard, (Double, Bool) -> Void) {
        let events = EventBus()
        let session = WorldSession(cartridge: WorldRegistry.world2, save: save, mode: .arcade, events: events)
        session.probeFacingRad = Double.pi / 2
        let heard = Heard()
        _ = events.subscribe { event in
            if case .actuatorScrub(_, _, _, let acid) = event, acid { heard.acidScrubs += 1 }
            if case .gumTender = event { heard.gumWarnings += 1 }
        }
        let scrub: (Double, Bool) -> Void = { seconds, acid in
            for _ in 0..<Int((seconds * 60).rounded()) {
                session.probePos = Vec2(x: 10, z: z)
                if acid { session.chemistry.applyAcidZone(cx: 10, cz: z, radius: 5, targetPh: 4.2) }
                session.step(dt: 1.0 / 60.0, input: SessionInputCommand(scrubHeld: true, aimWorldPos: Vec2(x: 10, z: 27)))
            }
        }
        return (session, heard, scrub)
    }

    private func bonus(_ s: WorldSession) -> Int {
        max(0, 250 - (s.scoring.acidWarnings + s.scoring.gumWarnings) * 25)
    }

    func testAcidCostsTwentyFiveThenTwentyFiveForEachFurtherSixTenths() {
        let (session, heard, scrub) = parked(16)
        scrub(0.5, true)
        XCTAssertEqual(bonus(session), 225)
        scrub(0.8, true)
        XCTAssertEqual(bonus(session), 175)
        scrub(4.7, true)
        XCTAssertEqual(bonus(session), 0)
        // the sound and the HUD still hear of every acidic frame
        XCTAssertEqual(heard.acidScrubs, 360)
        XCTAssertEqual(heard.gumWarnings, 0)
    }

    func testGumAndAcidCountApartAndStartAfreshWithTheStage() {
        let (session, heard, scrub) = parked(25.4)
        scrub(1.5, false)
        XCTAssertGreaterThan(heard.gumWarnings, 0)
        XCTAssertEqual(session.scoring.gumWarnings, heard.gumWarnings)
        XCTAssertEqual(session.scoring.acidWarnings, 0)
        // the gum has just warned; the acid's first touch still counts, once, in its own 0.6 s
        scrub(0.5, true)
        XCTAssertEqual(session.scoring.acidWarnings, 1)

        session.loadCartridge(WorldRegistry.world2, save: save, mode: .arcade)
        session.probeFacingRad = Double.pi / 2
        scrub(1.0 / 60.0, true)
        XCTAssertEqual(session.scoring.acidWarnings, 1)
    }
}
