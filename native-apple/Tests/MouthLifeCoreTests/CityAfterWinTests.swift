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

    func testExtraJourneysKeepTheOriginalEndingAndFinishInBaltimore() throws {
        var save = SaveSystem.createDefaultSave()
        XCTAssertEqual(Set(save.worlds.keys), Set(WorldRegistry.campaignWorldIds))
        save.worlds = cleaned("world_1", "world_2", "world_3", "world_4", "world_5")
        XCTAssertEqual(HostsAndHistory.bonusCities.map(\.worldId), ["world_6", "world_8", "world_7"])
        XCTAssertEqual(WorldRegistry.bonusWorldIds, HostsAndHistory.bonusCities.map(\.worldId))
        var previous = "world_3" // a player cleared the others with Habit Stamps first
        for host in HostsAndHistory.bonusCities {
            XCTAssertEqual(reportNextCity(worldId: previous, worlds: save.worlds), host.worldId)
            let note = try XCTUnwrap(HostsAndHistory.note(byId: host.historyNoteId))
            let cart = try XCTUnwrap(WorldRegistry.cartridge(forId: host.worldId))
            XCTAssertEqual(cart.historyNoteIds, [note.id])
            XCTAssertEqual(DentalChart.worldLesson(forWorldId: host.worldId).lesson, note.summary)
            var record = SaveSystem.createDefaultWorldRecord(unlocked: true)
            record.completed = true
            record.bestScore = 9642
            record.timesCleared = 2
            save.worlds[host.worldId] = record
            save.unlockedHistoryNotes.append(note.id)
            previous = host.worldId
        }
        XCTAssertNil(reportNextCity(worldId: previous, worlds: save.worlds))
        XCTAssertEqual(HostsAndHistory.host(forWorldId: previous)?.city, "Baltimore")
        let code = SaveSystem.encodeSaveToSyncCode(save)
        XCTAssertTrue(code.hasPrefix("ML2:"))
        let restored = try SaveSystem.decodeSaveFromSyncCode(code)
        XCTAssertEqual(restored.worlds, save.worlds)
        XCTAssertEqual(restored.unlockedHistoryNotes, save.unlockedHistoryNotes)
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
