@testable import MouthLifeCore
import XCTest

/// The finale's show time and song choice (FinaleShowTime) and the Mac's pointer point
/// (ScenePoint), both used by the app target, which `swift test` does not build.
final class FinaleShowTimeTests: XCTestCase {
    let t0 = Date(timeIntervalSince1970: 1_800_000_000)

    func testTimeIsZeroBeforeTheShowAndHoldsStillWhilePaused() {
        var show = FinaleShowTime(cityLength: 30, total: 102)
        XCTAssertEqual(show.time(at: t0), 0)
        XCTAssertFalse(show.pause(at: t0), "nothing to pause before the show begins")
        show.begin(at: t0)
        XCTAssertEqual(show.time(at: t0 + 5), 5, accuracy: 1e-9)
        XCTAssertTrue(show.pause(at: t0 + 5))
        XCTAssertFalse(show.pause(at: t0 + 6), "a second pause changes nothing")
        XCTAssertEqual(show.time(at: t0 + 30), 5, accuracy: 1e-9)
        XCTAssertTrue(show.resume(at: t0 + 30))
        XCTAssertFalse(show.resume(at: t0 + 31), "resuming twice changes nothing")
        XCTAssertEqual(show.time(at: t0 + 31), 6, accuracy: 1e-9)
    }

    func testAShowIsNeverDrawnPastItsEnd() {
        // a city alone: its last picture is still the city's, however long its screen takes to fade out
        var city = FinaleShowTime(cityLength: 30, total: 30)
        city.begin(at: t0)
        XCTAssertEqual(city.drawnTime(at: t0 + 12), 12, accuracy: 1e-9)
        XCTAssertLessThan(city.drawnTime(at: t0 + 30), city.cityLength)
        XCTAssertLessThan(city.drawnTime(at: t0 + 30.35), city.cityLength)
        XCTAssertGreaterThan(city.drawnTime(at: t0 + 30.35), 29.9)
        XCTAssertGreaterThanOrEqual(city.time(at: t0 + 30), city.total, "the show itself still ends on time")
        // with the grand ending after it, the hand-over is as before
        var both = FinaleShowTime(cityLength: 30, total: 102)
        both.begin(at: t0)
        XCTAssertEqual(both.drawnTime(at: t0 + 30.2), 30.2, accuracy: 1e-6)
        XCTAssertLessThan(both.drawnTime(at: t0 + 200), 102)
    }

    func testRepeatedPausesAddUp() {
        var show = FinaleShowTime(cityLength: 30, total: 30)
        show.begin(at: t0)
        show.pause(at: t0 + 2); show.resume(at: t0 + 12)
        show.pause(at: t0 + 15); show.resume(at: t0 + 45)
        XCTAssertEqual(show.time(at: t0 + 50), 10, accuracy: 1e-9)
    }

    func testTheSongDueEitherSideOfTheHandOverToTheEnding() {
        let show = FinaleShowTime(cityLength: 30, total: 102)
        XCTAssertEqual(show.dueTrack(at: 29.5, worldIndex: 3)?.part, 3)
        XCTAssertEqual(show.dueTrack(at: 29.5, worldIndex: 3)?.offset ?? -1, 29.5, accuracy: 1e-9)
        // just past the hand-over: the ending's song, a moment in (the case a review caught)
        XCTAssertEqual(show.dueTrack(at: 30.2, worldIndex: 3)?.part, -1)
        XCTAssertEqual(show.dueTrack(at: 30.2, worldIndex: 3)?.offset ?? -1, 0.2, accuracy: 1e-9)
        // a city with no ending: no song once it is over
        XCTAssertNil(FinaleShowTime(cityLength: 30, total: 30).dueTrack(at: 31, worldIndex: 0))
        // the ending alone: its song from the start
        XCTAssertEqual(FinaleShowTime(cityLength: 0, total: 72).dueTrack(at: 4, worldIndex: 0)?.part, -1)
    }

    func testBonusRecordingsFollowTheRouteAndResumeInStep() throws {
        for (world, host, slot, index) in [
            ("world_6", "geyser_reef", 3, 5),
            ("world_8", "prism_vault", 4, 6),
            ("world_7", "lantern_canals", 1, 7)
        ] {
            XCTAssertEqual(CityRecordings.preferredDiveStems(mode: .arcade, worldId: world), [host, world])
            XCTAssertEqual(CitySkylineArt.finaleSlot(forHost: host), slot)
            let audio = try XCTUnwrap(CityRecordings.finaleIndex(slot: slot, bonusHostId: host))
            XCTAssertEqual(audio, index)
            XCTAssertEqual(CityFinale.trackCandidates(audio), ["finale_\(host)", "finale_\(world)"])
            var show = FinaleShowTime(cityLength: CityFinale.end, total: CityFinale.end)
            show.begin(at: t0)
            XCTAssertEqual(show.dueTrack(at: 0, worldIndex: audio)?.part, index)
            show.pause(at: t0 + 15)
            show.resume(at: t0 + 42)
            let due = try XCTUnwrap(show.dueTrack(at: show.time(at: t0 + 42), worldIndex: audio))
            XCTAssertEqual(due.part, index)
            XCTAssertEqual(due.offset, 15)
            XCTAssertNil(show.dueTrack(at: 30, worldIndex: audio))
        }
    }

    func testBonusRecordingsLeaveOtherModesAndCampaignAlone() {
        for mode in AppMode.allCases where mode != .arcade {
            for world in WorldRegistry.bonusWorldIds {
                XCTAssertTrue(CityRecordings.preferredDiveStems(mode: mode, worldId: world).isEmpty)
            }
        }
        for (index, world) in CityFinale.worldIds.enumerated() {
            XCTAssertTrue(CityRecordings.preferredDiveStems(mode: .arcade, worldId: world).isEmpty)
            XCTAssertEqual(CityRecordings.finaleIndex(slot: index, bonusHostId: nil), index)
        }
        XCTAssertNil(CityRecordings.finaleIndex(slot: 1, bonusHostId: "unknown"))
        XCTAssertTrue(CityFinale.trackCandidates(8).isEmpty)
        XCTAssertEqual(CityFinale.trackCandidates(-1).first, "finale_ending")
    }

    func testAnOpeningFlightComesBeforeTimeZeroAndTheSongWaitsForIt() {
        var show = FinaleShowTime(cityLength: 30, total: 102)
        show.lead = 12.5
        XCTAssertEqual(show.time(at: t0), -12.5, "it holds where the flight starts")
        show.begin(at: t0)
        XCTAssertEqual(show.time(at: t0), -12.5, accuracy: 1e-6)
        XCTAssertNil(show.dueTrack(at: -0.1, worldIndex: 2))
        XCTAssertEqual(show.dueTrack(at: 0.02, worldIndex: 2)?.part, 2)
        show.pause(at: t0 + 5); show.resume(at: t0 + 25)
        XCTAssertEqual(show.time(at: t0 + 32.5), 0, accuracy: 1e-6)
        // the first moment at time 0 starts it: none was tried in the flight
        XCTAssertTrue(FinaleShowTime.shouldRetry(playingPart: nil, at: 0.01, lastTryAt: -.infinity))
    }

    func testSkipJumpsTheClockToTheEnding() {
        var show = FinaleShowTime(cityLength: 30, total: 102)
        show.begin(at: t0)
        show.jump(toTime: 30, at: t0 + 3)
        XCTAssertEqual(show.time(at: t0 + 4), 31, accuracy: 1e-9)
    }

    func testASongThatWouldNotStartIsTriedAgainOnceASecond() {
        XCTAssertFalse(FinaleShowTime.shouldRetry(playingPart: nil, at: 5.5, lastTryAt: 5))
        XCTAssertTrue(FinaleShowTime.shouldRetry(playingPart: nil, at: 6, lastTryAt: 5))
        XCTAssertFalse(FinaleShowTime.shouldRetry(playingPart: 2, at: 9, lastTryAt: 5), "a song is playing")
    }

    func testMacPointsAreTurnedBackForSceneKit() {
        // an unflipped view of height 800 (the Mac's SCNView): 100 from the top is 700 from the bottom
        let p = ScenePoint.forSceneKit(x: 120, y: 100, viewHeight: 800, viewIsFlipped: false)
        XCTAssertEqual(p.x, 120)
        XCTAssertEqual(p.y, 700)
        // twice gives the point back
        let back = ScenePoint.forSceneKit(x: p.x, y: p.y, viewHeight: 800, viewIsFlipped: false)
        XCTAssertEqual(back.y, 100)
        // a flipped view (iOS) passes it through
        XCTAssertEqual(ScenePoint.forSceneKit(x: 120, y: 100, viewHeight: 800, viewIsFlipped: true).y, 100)
    }
}
