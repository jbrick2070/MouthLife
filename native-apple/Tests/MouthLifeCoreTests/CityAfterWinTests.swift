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

    func testJourneyHasItsOwnOrderEvenWithManyStamps() {
        var worlds = cleaned("world_1", "world_2", "world_3", "world_4")
        func open(_ id: String) -> Bool {
            isCampaignWorldUnlocked(worldId: id, worlds: worlds, totalBrushStamps: 999, unlockStampsRequired: 0)
        }
        XCTAssertFalse(open("world_6"))
        worlds["world_5"] = cleaned("world_5")["world_5"]
        for (i, id) in WorldRegistry.bonusWorldIds.enumerated() {
            XCTAssertTrue(open(id))
            for locked in WorldRegistry.bonusWorldIds.dropFirst(i + 1) { XCTAssertFalse(open(locked)) }
            worlds[id] = cleaned(id)[id]
        }
        worlds = cleaned("world_7")
        XCTAssertTrue(open("world_7"))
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

// Real exports from synthetic profiles. c493f136 made the five-city legacy codes and relayed
// the other edition's eight-city original from 08de8db5. The relay has already lost three records.
extension CityAfterWinTests {
    private struct Transfers: Decodable {
        let legacy, original, relay: String

        // A web backup has the ML2 payload as plain JSON. Unwrap independently of the game decoder.
        func backups() throws -> Transfers {
            func json(_ code: String) throws -> String {
                var body = code.dropFirst(4).replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
                while !body.count.isMultiple(of: 4) { body.append("=") }
                return String(decoding: try XCTUnwrap(Data(base64Encoded: body)), as: UTF8.self)
            }
            return try Transfers(legacy: json(legacy), original: json(original), relay: json(relay))
        }
    }

    func testFiveCityTransfersAndEightCityRecovery() throws {
        let root = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        let data = try Data(contentsOf: root.appendingPathComponent("tests/fixtures/cityTransfers.json"))
        let codes = try JSONDecoder().decode([String: Transfers].self, from: data)
        let web = try XCTUnwrap(codes["ts"])
        let native = try XCTUnwrap(codes["swift"])
        let backups = try web.backups()
        let now: Int64 = 1_798_466_410_000
        func reopen(_ storage: InMemorySaveStorage) -> SaveSystem {
            let system = SaveSystem(storage: storage, nowEpochMs: now)
            system.load(nowEpochMs: now)
            XCTAssertFalse(system.isPersistenceSuspended)
            return system
        }

        // The original payload is the reference for all scores, grades, clear counts and notes.
        let reference = try JSONDecoder().decode(MouthLifeSaveV2.self, from: Data(backups.original.utf8))
        XCTAssertEqual(reference.worlds.count, 8)
        XCTAssertEqual(reference.unlockedHistoryNotes.count, 9)
        func check(_ saved: MouthLifeSaveV2, cities: Int, quality: QualityPreference = .low, spent: Bool = false) {
            let route = WorldRegistry.campaignWorldIds + WorldRegistry.bonusWorldIds
            XCTAssertEqual(saved.worlds, reference.worlds.filter { route.prefix(cities).contains($0.key) })
            XCTAssertEqual(saved.unlockedHistoryNotes.sorted(), reference.unlockedHistoryNotes.prefix(cities + 1).sorted())
            XCTAssertEqual(saved.dailySlotsByDate, reference.dailySlotsByDate)
            XCTAssertEqual(saved.totalBrushStamps, 17)
            XCTAssertEqual(saved.pendingSupplyBeacons, spent ? 2 : 3)
            XCTAssertEqual(saved.fluorideIons, spent ? 143 : 168)
            XCTAssertEqual(saved.remineralizedOverdriveRuns, spent ? 1 : 2)
            XCTAssertEqual(saved.qualityPreference, quality)
            let open = WorldRegistry.bonusWorldIds.filter { isCampaignWorldUnlocked(worldId: $0, worlds: saved.worlds) }
            XCTAssertEqual(open, cities == 5 ? ["world_6"] : ["world_6", "world_8", "world_7"])
            XCTAssertEqual(reportNextCity(worldId: route[cities - 1], worlds: saved.worlds), cities == 5 ? "world_6" : nil)
        }

        let upgrade = InMemorySaveStorage(initialValues: [SaveSystem.storageKey: backups.legacy])
        check(reopen(upgrade).getSave(), cities: 5, quality: .ultra)
        for copy in [native, web, backups] {
            let device = InMemorySaveStorage()
            let fresh = reopen(device)
            fresh.setQualityPreference(.low, nowEpochMs: now)
            try fresh.importSyncCode(copy.legacy, preferImported: true, nowEpochMs: now)
            check(reopen(device).getSave(), cities: 5)

            // Both a direct restore and recovery from the reduced copy must yield all eight.
            for recover in [false, true] {
                let storage = InMemorySaveStorage()
                let target = reopen(storage)
                target.setQualityPreference(.low, nowEpochMs: now)
                if recover {
                    try target.importSyncCode(copy.relay, preferImported: true, nowEpochMs: now)
                    check(reopen(storage).getSave(), cities: 5)
                }
                try target.importSyncCode(copy.original, preferImported: !recover, nowEpochMs: now)
                let complete = reopen(storage)
                check(complete.getSave(), cities: 8)
                try complete.importSyncCode(copy.relay, nowEpochMs: now)
                check(reopen(storage).getSave(), cities: 8)
                XCTAssertTrue(complete.consumeSingleSupplyBeacon(nowEpochMs: now))
                var spent = complete.getSave()
                spent.fluorideIons -= 25
                spent.remineralizedOverdriveRuns -= 1
                complete.save(spent, nowEpochMs: now)
                for stale in [copy.original, copy.original, copy.relay] {
                    try reopen(storage).importSyncCode(stale, nowEpochMs: now)
                    check(reopen(storage).getSave(), cities: 8, spent: true)
                }
            }
        }
    }
}
