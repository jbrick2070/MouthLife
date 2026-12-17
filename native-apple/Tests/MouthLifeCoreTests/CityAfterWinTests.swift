import XCTest
@testable import MouthLifeCore

/// After a win the score screen and Home point at the next city, never at the one just finished
/// (a player finished Toronto and Home offered Toronto again, December 2026). Web twin: tests/cityAfterWin.test.ts.
final class CityAfterWinTests: XCTestCase {
    private func cleaned(_ ids: String...) -> [String: WorldRecord] {
        Dictionary(uniqueKeysWithValues: ids.map { id in
            var rec = SaveSystem.createDefaultWorldRecord(unlocked: true)
            rec.completed = true
            return (id, rec)
        })
    }

    func testEachWinLeadsToTheNextCity() {
        XCTAssertEqual(cityAfterWin(worldId: "world_1", worlds: cleaned("world_1")), "world_2")
        XCTAssertEqual(cityAfterWin(worldId: "world_4", worlds: cleaned("world_1", "world_2", "world_3", "world_4")), "world_5")
    }

    func testReplayingAFinishedCitySkipsTheOthersAlreadyFinished() {
        XCTAssertEqual(cityAfterWin(worldId: "world_1", worlds: cleaned("world_1", "world_2")), "world_3")
    }

    func testOnceAllFiveAreCleanItGoesOnInOrderAndStopsAtTheLast() {
        let all = cleaned("world_1", "world_2", "world_3", "world_4", "world_5")
        XCTAssertEqual(cityAfterWin(worldId: "world_1", worlds: all), "world_2")
        XCTAssertNil(cityAfterWin(worldId: "world_5", worlds: all))
    }

    func testARescueLeadsNowhere() {
        XCTAssertNil(cityAfterWin(worldId: "pulp_rescue", worlds: [:]))
    }

    func testTheCityOfferedIsUnlockedByTheWin() {
        var save = SaveSystem.createDefaultSave()
        var rec = save.worlds["world_1"] ?? SaveSystem.createDefaultWorldRecord(unlocked: true)
        rec.completed = true
        save.worlds["world_1"] = rec
        SaveSystem.reconcileWorldUnlocks(&save)
        let next = cityAfterWin(worldId: "world_1", worlds: save.worlds)
        XCTAssertEqual(next.flatMap { save.worlds[$0]?.unlocked }, true)
    }
}
