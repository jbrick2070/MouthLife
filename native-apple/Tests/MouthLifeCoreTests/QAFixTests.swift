import XCTest
@testable import MouthLifeCore

/// Fixes from the November 2026 web QA pass, kept identical in both editions.
final class QAFixTests: XCTestCase {

    // The brushing sound belongs to a stage being played (web twin: tests/scrubGate.test.ts).
    func testScrubGatePlaysOnlyDuringALiveStage() {
        XCTAssertTrue(ScrubGate.mayPlay(mode: .arcade, finale: false, paused: false, stageLive: true))
        XCTAssertTrue(ScrubGate.mayPlay(mode: .pulpRescue, finale: false, paused: false, stageLive: true))
        // The city just ended: the last snapshot may still say "scrubbing".
        XCTAssertFalse(ScrubGate.mayPlay(mode: .arcade, finale: false, paused: false, stageLive: false))
        XCTAssertFalse(ScrubGate.mayPlay(mode: .arcade, finale: true, paused: false, stageLive: true))
        XCTAssertFalse(ScrubGate.mayPlay(mode: .arcade, finale: false, paused: true, stageLive: true))
        for mode in [AppMode.report, .hub, .cosmicIntro, .brushAlong] {
            XCTAssertFalse(ScrubGate.mayPlay(mode: mode, finale: false, paused: false, stageLive: true))
        }
    }

    // Tooth seams and the start heading (web twin: tests/cartridgeNative.test.ts).
    func testToothSeamsComeOnlyFromZoneBoundariesAndNarrowDividers() {
        // Written out, not worked out: a change to the rule or to a city must be made on purpose.
        XCTAssertEqual(ToothSeams.seamsX(WorldRegistry.world1), [22, 32, 42])
        // City 2's two dividers stand on its zone boundaries; its ridge stands free, so it is no seam.
        XCTAssertEqual(ToothSeams.seamsX(WorldRegistry.world2), [22, 42])
        // Cities 3 to 5 have sideways walls, a jetty on a zone boundary and a walled core: no extra seams.
        XCTAssertEqual(ToothSeams.seamsX(WorldRegistry.world3), [20, 44])
        XCTAssertEqual(ToothSeams.seamsX(WorldRegistry.world4), [24, 42])
        XCTAssertEqual(ToothSeams.seamsX(WorldRegistry.world5), [19, 45])
        XCTAssertEqual(ToothSeams.seamsX(WorldRegistry.pulpRescue), [])
        // A wall up to 3.5 wide that reaches the gum is a divider; a wider or free-standing one is not.
        XCTAssertEqual(ToothSeams.maxWallWidth, 3.5)
        XCTAssertEqual(ToothSeams.gumReach, 1)
        var edge = WorldRegistry.pulpRescue
        edge.districts = []
        edge.playableMaskBoxes = [AABB2D(minX: 3, minZ: 5, maxX: 61, maxZ: 27)]
        func wall(_ maxX: Double, _ minZ: Double, _ maxZ: Double) -> [Double] {
            edge.wallBoxes = [AABB2D(minX: 10, minZ: minZ, maxX: maxX, maxZ: maxZ)]
            return ToothSeams.seamsX(edge)
        }
        XCTAssertEqual(wall(13.5, 5, 15), [11.8])
        XCTAssertEqual(wall(13.6, 5, 15), [])
        XCTAssertEqual(wall(13, 20, 27), [11.5])
        XCTAssertEqual(wall(13, 6, 15), [11.5])
        XCTAssertEqual(wall(13, 6.1, 25.9), [])
        var cart = WorldRegistry.world1
        cart.wallBoxes = [
            AABB2D(minX: 8, minZ: 13, maxX: 50, maxZ: 15.5),    // a sideways wall
            AABB2D(minX: 21, minZ: 10, maxX: 43, maxZ: 22),     // an island
            AABB2D(minX: 30.6, minZ: 11, maxX: 33.4, maxZ: 21)  // a spur standing free of the gum
        ]
        XCTAssertEqual(ToothSeams.seamsX(cart), [22, 42])
        cart.wallBoxes = [AABB2D(minX: 10.6, minZ: 5, maxX: 13.4, maxZ: 15)]
        XCTAssertEqual(ToothSeams.seamsX(cart), [12, 22, 42])
        cart.districts = []
        cart.wallBoxes = []
        XCTAssertEqual(ToothSeams.seamsX(cart), [])
    }

    /// Twin of "smart-aim floss" in tests/worldSession.test.ts (agy review BUG-13: the web lacked it).
    func testSmartFlossAimsAtAnIntactBridge() {
        let save = SaveSystem.createDefaultSave(nowEpochMs: 1_700_000_000_000)
        var cart = WorldRegistry.world1
        cart.interdentalAlleys = []
        cart.epsDomes = nil
        let session = WorldSession(cartridge: cart, save: save, mode: .arcade, events: EventBus())
        session.sucroseCrystals = []
        session.bridges = [BridgeDef(id: "twin", a: Vec2(x: 20, z: 16), b: Vec2(x: 20, z: 18))]
        session.probePos = Vec2(x: 17, z: 17)
        session.probeFacingRad = Double.pi
        session.flossCooldown = 0
        session.step(dt: 1.0 / 60.0, input: SessionInputCommand(fireFlossRequested: true))
        XCTAssertEqual(session.probeFacingRad, 0, accuracy: 1e-6)
    }

    // Twin of Prism Vault smart Floss in tests/multiCityCartridges.test.ts.
    func testVaultTapsCutTheCenterThenEachFlank() throws {
        let cart = try XCTUnwrap(WorldRegistry.cartridge(forId: "world_8"))
        let tap = SessionInputCommand(fireFlossRequested: true)
        for dome in try XCTUnwrap(cart.epsDomes) {
            let s = WorldSession(cartridge: cart, save: SaveSystem.createDefaultSave(), mode: .arcade, events: EventBus())
            s.probePos = Vec2(x: dome.cx, z: dome.cz + 3.55)
            s.probeFacingRad = -.pi / 2
            s.step(dt: 1.0 / 60, input: tap)
            XCTAssertFalse(s.grid.isEpsArmoredAt(x: dome.cx, z: dome.cz))
            XCTAssertEqual(s.probeFacingRad, -.pi / 2, accuracy: 1e-7)
            let left = s.grid.epsArmorCount
            s.step(dt: 1.0 / 60, input: tap)
            XCTAssertEqual(s.grid.epsArmorCount, left)
            for side in [-1.0, 1.0] {
                for _ in 0..<20 { s.step(dt: 1.0 / 60) }
                let before = s.grid.epsArmorCount
                s.step(dt: 1.0 / 60, input: tap)
                XCTAssertLessThan(s.grid.epsArmorCount, before)
                XCTAssertGreaterThan(side * cos(s.probeFacingRad), 0)
            }
        }
    }

    func testVaultOnlyRedirectsToReachableArmor() throws {
        let cart = try XCTUnwrap(WorldRegistry.cartridge(forId: "world_8"))
        let dome = try XCTUnwrap(cart.epsDomes?.first)
        let grid = WorldSession(cartridge: cart, save: SaveSystem.createDefaultSave(), mode: .arcade, events: EventBus()).grid
        let north = Vec2(x: 0, z: -1)
        func aim(_ x: Double, _ z: Double) -> Vec2? {
            grid.aimAtDomeEdge(dome, from: Vec2(x: x, z: z), forward: north)
        }
        XCTAssertEqual(aim(10.125, 20.125), north)
        XCTAssertEqual(aim(10, 25), north)
        _ = grid.applyFlossSegment(x0: 10, z0: 23.55, x1: 10, z1: 19.55, halfWidth: 0.16)
        XCTAssertLessThan(try XCTUnwrap(aim(10, 25)).x, 0)
        XCTAssertNil(aim(10, 28))
        XCTAssertEqual(aim(7.5, 23), north)
        _ = grid.applyFlossSegment(x0: 10, z0: 20, x1: 10, z1: 20, halfWidth: 3)
        XCTAssertNil(aim(10, 23))
    }

    func testThreeFlossTapsFromStarDockReachTheCenterAndBothSides() throws {
        let vault = try XCTUnwrap(WorldRegistry.cartridge(forId: "world_8"))
        let s = WorldSession(cartridge: vault, save: SaveSystem.createDefaultSave(), mode: .arcade, events: EventBus())
        for side in [0.0, -1.0, 1.0] {
            for _ in 0..<20 { s.step(dt: 1.0 / 60) }
            let before = s.grid.epsArmorCount
            s.step(dt: 1.0 / 60, input: SessionInputCommand(fireFlossRequested: true))
            XCTAssertLessThan(s.grid.epsArmorCount, before)
            if side == 0 {
                XCTAssertFalse(s.grid.isEpsArmoredAt(x: 10, z: 20))
            } else {
                XCTAssertGreaterThan(side * cos(s.probeFacingRad), 0)
            }
        }
    }

    func testVaultKeepsExplicitAimAndDoesNotTurnBackwards() throws {
        let vault = try XCTUnwrap(WorldRegistry.cartridge(forId: "world_8"))
        for (cart, x, z) in [(vault, 10.0, 20.0), (WorldRegistry.world5, 15.5, 16.0)] {
            let s = WorldSession(cartridge: cart, save: SaveSystem.createDefaultSave(), mode: .arcade, events: EventBus())
            s.probePos = Vec2(x: x, z: z + 3.55)
            s.step(dt: 1.0 / 60, input: SessionInputCommand(fireFlossRequested: true))
            let left = s.grid.epsArmorCount
            s.flossCooldown = 0
            s.step(dt: 1.0 / 60, input: SessionInputCommand(aimWorldPos: Vec2(x: x, z: z), fireFlossRequested: true))
            XCTAssertEqual(s.grid.epsArmorCount, left)
            s.flossCooldown = 0
            s.probeFacingRad = cart.id == vault.id ? .pi / 2 : -.pi / 2
            s.step(dt: 1.0 / 60, input: SessionInputCommand(fireFlossRequested: true))
            XCTAssertEqual(s.grid.epsArmorCount, left)
        }
    }

    /// Twin of "the Spit Buffer upgrade" in tests/worldSession.test.ts (owner's pick, 29 November).
    func testSpitBufferWidensTheRinseWave() {
        func run(_ equipped: Bool) -> (radius: Double, pools: Int) {
            var save = SaveSystem.createDefaultSave(nowEpochMs: 1_700_000_000_000)
            if equipped {
                save.unlockedUpgrades.append("bicarb_buffer_jet")
                save.equippedUpgrades.rinse = "bicarb_buffer_jet"
            }
            let session = WorldSession(cartridge: WorldRegistry.world1, save: save, mode: .arcade, events: EventBus())
            session.probePos = Vec2(x: 20, z: 16)
            session.acidPools = [AcidPoolEntity(id: 1, pos: Vec2(x: 30.5, z: 16), radius: 1, remainingSec: 30)]
            session.surgeMeter = GameConfig.surgeMax
            session.step(dt: 1.0 / 60.0, input: SessionInputCommand(fireRinseRequested: true))
            return (session.rinseWaveRadius, session.acidPools.count)
        }
        let plain = run(false)
        XCTAssertEqual(plain.radius, 9.2, accuracy: 1e-9)
        XCTAssertEqual(plain.pools, 1)
        let boosted = run(true)
        XCTAssertEqual(boosted.radius, 11.5, accuracy: 1e-9)
        XCTAssertEqual(boosted.pools, 0)
    }

    func testHydraFacesEastUnlessTheStageSaysOtherwise() {
        let save = SaveSystem.createDefaultSave(nowEpochMs: 1_700_000_000_000)
        let east = WorldSession(cartridge: WorldRegistry.world1, save: save, mode: .arcade, events: EventBus())
        XCTAssertEqual(east.probeFacingRad, 0)
        var cart = WorldRegistry.world1
        cart.probeSpawnFacingRad = Double.pi
        let west = WorldSession(cartridge: cart, save: save, mode: .arcade, events: EventBus())
        XCTAssertEqual(west.probeFacingRad, Double.pi)
    }

    // Sound effects start a quarter quieter (web twin: tests/musicAudio.test.ts).
    func testSoundEffectsStartAQuarterQuieterAndASavedOldDefaultMoves() {
        XCTAssertEqual(AudioDefaults.sfxVolume, 0.64)
        XCTAssertEqual(AudioDefaults.oldSfxVolume, 0.85)
        XCTAssertEqual(AudioDefaults.sfxVolume / AudioDefaults.oldSfxVolume, 0.75, accuracy: 0.01)
        XCTAssertEqual(AudioDefaults.musicVolume, 0.70)
        // saved before the change and never touched: the old default moves
        XCTAssertEqual(AudioDefaults.migratedSfxVolume(stored: 0.85, savedVersion: 0), 0.64)
        XCTAssertEqual(AudioDefaults.migratedSfxVolume(stored: 0.85, savedVersion: 1), 0.64)
        // any other saved level is a choice
        XCTAssertEqual(AudioDefaults.migratedSfxVolume(stored: 0.5, savedVersion: 0), 0.5)
        XCTAssertEqual(AudioDefaults.migratedSfxVolume(stored: 1, savedVersion: 0), 1)
        XCTAssertEqual(AudioDefaults.migratedSfxVolume(stored: 0, savedVersion: 0), 0)
        // 0.85 saved since the change is a choice too
        XCTAssertEqual(AudioDefaults.migratedSfxVolume(stored: 0.85, savedVersion: AudioDefaults.version), 0.85)
    }

    // The gum is solid (web twin: tests/multiCityCartridges.test.ts).
    func testHydraCannotDriveAlongTheGumRoundADivider() {
        let cart = WorldRegistry.world1
        let walls = cart.wallBoxes + buildAlleyWalls(cart) + buildGumWalls(cart)
        let b = playableBounds(cart)
        var pos = Vec2(x: 28.5, z: 6)
        for _ in 0..<400 {
            pos = moveCircleWithSlide(
                pos: pos,
                delta: Vec2(x: 0.08, z: -0.04),
                radius: GameConfig.probeRadius,
                worldWidth: cart.worldWidth,
                worldDepth: cart.worldDepth,
                walls: walls
            )
            XCTAssertGreaterThanOrEqual(pos.z - GameConfig.probeRadius, b.minZ - 1e-6)
        }
        XCTAssertLessThan(pos.x, 30.59)
    }

    func testFlossGapsLandOnTheToothSurface() {
        for cart in [WorldRegistry.world1, WorldRegistry.world2, WorldRegistry.world3, WorldRegistry.world4, WorldRegistry.world5] {
            let b = playableBounds(cart)
            XCTAssertEqual(b.minX, 3); XCTAssertEqual(b.maxX, 61); XCTAssertEqual(b.minZ, 5); XCTAssertEqual(b.maxZ, 27)
            for alley in cart.interdentalAlleys {
                for end in [alley.endpointA, alley.endpointB] {
                    XCTAssertTrue(end.x - GameConfig.probeRadius >= b.minX && end.x + GameConfig.probeRadius <= b.maxX, alley.id)
                    XCTAssertTrue(end.z - GameConfig.probeRadius >= b.minZ && end.z + GameConfig.probeRadius <= b.maxZ, alley.id)
                }
            }
        }
    }

    func testGermsBounceOffTheGumEdge() {
        let save = SaveSystem.createDefaultSave(nowEpochMs: 1_700_000_000_000)
        let session = WorldSession(cartridge: WorldRegistry.world1, save: save, mode: .arcade, events: EventBus())
        let b = playableBounds(WorldRegistry.world1)
        session.mutans = [
            MutansEntity(
                id: 999,
                pos: Vec2(x: 12, z: b.maxZ - 0.6),
                vel: Vec2(x: 0, z: 1.5),
                hopPhase: 0,
                hp: 99,
                stunRemaining: 0,
                acidDropCooldown: 99,
                parentSucroseId: "none"
            )
        ]
        var maxZ = 0.0
        for _ in 0..<180 {
            session.step(dt: 1.0 / 60.0)
            if let germ = session.mutans.first(where: { $0.id == 999 }) { maxZ = max(maxZ, germ.pos.z) }
        }
        let germ = session.mutans.first(where: { $0.id == 999 })
        XCTAssertNotNil(germ)
        XCTAssertLessThanOrEqual(maxZ + 0.45, b.maxZ + 1e-6)
        XCTAssertLessThan(germ?.vel.z ?? 1, 0)
        XCTAssertLessThan(germ?.pos.z ?? b.maxZ, b.maxZ - 1)
    }

    func testBrushKnockbackCannotPushAGermOntoTheGum() {
        let save = SaveSystem.createDefaultSave(nowEpochMs: 1_700_000_000_000)
        let session = WorldSession(cartridge: WorldRegistry.world1, save: save, mode: .arcade, events: EventBus())
        let b = playableBounds(WorldRegistry.world1)
        // Stunned, so only the brush moves it: right between HYDRA-1 and the gum edge.
        session.mutans = [
            MutansEntity(
                id: 998,
                pos: Vec2(x: 12, z: b.maxZ - 0.6),
                vel: Vec2(x: 0, z: 0),
                hopPhase: 0,
                hp: 999,
                stunRemaining: 999,
                acidDropCooldown: 99,
                parentSucroseId: "none"
            )
        ]
        var maxZ = 0.0
        for _ in 0..<120 {
            session.probePos = Vec2(x: 12, z: b.maxZ - 1.5)
            session.step(dt: 1.0 / 60.0, input: SessionInputCommand(scrubHeld: true))
            if let germ = session.mutans.first(where: { $0.id == 998 }) { maxZ = max(maxZ, germ.pos.z) }
        }
        XCTAssertLessThan(session.mutans.first(where: { $0.id == 998 })?.hp ?? 999, 999) // the brush hit it
        XCTAssertLessThanOrEqual(maxZ + 0.45, b.maxZ + 1e-6)
    }

    // A damaged code reads the same plain message as on the web (shown on the Prologue's restore sheet).
    func testDamagedSyncCodesGetOnePlainMessage() {
        XCTAssertEqual(SyncCodeError.malformedPayload.errorDescription, "This code is damaged and can’t be read.")
        XCTAssertEqual(SyncCodeError.invalidUtf8.errorDescription, "This code is damaged and can’t be read.")
        XCTAssertThrowsError(try SaveSystem.decodeSaveFromSyncCode("ML2:abc$$"))
    }

    // Home's Dive names the city and its place in the campaign (web twin: tests/qaParity.test.ts).
    func testDiveLabelNamesTheCityAndItsPlace() {
        XCTAssertEqual(campaignStageNumber(worldId: "world_1"), 1)
        XCTAssertEqual(campaignStageNumber(worldId: "world_4"), 4)
        XCTAssertNil(campaignStageNumber(worldId: "pulp_rescue"))
        XCTAssertEqual(shortCityName("Accra & Colorado Springs"), "Accra")
        XCTAssertEqual(shortCityName("Station Aurora (408 km LEO)"), "Station Aurora")
        XCTAssertEqual(shortCityName("Tokyo & Chicago"), "Tokyo")
        XCTAssertEqual(shortCityName("New Orleans"), "New Orleans")
        for host in HostsAndHistory.hostCities {
            XCTAssertNotNil(campaignStageNumber(worldId: host.worldId), host.worldId)
        }
    }

    // "Have a Sync Code?" on a brand-new device: the code's tooth comes across, although the fresh
    // save was written later; counts still merge (web twin: tests/qaParity.test.ts).
    func testPrologueRestoreKeepsTheCodesToothOnABrandNewSave() {
        var fromOtherPhone = SaveSystem.createDefaultSave(nowEpochMs: 1_700_000_000_000)
        fromOtherPhone.companion.enamelShield = 41
        fromOtherPhone.fluorideIons = 300
        fromOtherPhone.hasSeenCosmicIntro = true
        var fresh = SaveSystem.createDefaultSave(nowEpochMs: 1_700_000_900_000)
        fresh.fluorideIons = 5
        let restored = SaveSystem.mergeSaves(current: fresh, imported: fromOtherPhone, preferImported: true)
        XCTAssertEqual(restored.companion.enamelShield, 41)
        XCTAssertEqual(restored.fluorideIons, 300)
        XCTAssertTrue(restored.hasSeenCosmicIntro)
        // An ordinary import still keeps this device's newer tooth.
        let merged = SaveSystem.mergeSaves(current: fresh, imported: fromOtherPhone)
        XCTAssertEqual(merged.companion.enamelShield, fresh.companion.enamelShield)
        XCTAssertEqual(merged.fluorideIons, 300)
    }

    // An older code does not put back an upgrade unequipped since, and still brings one never owned
    // here (web twin: tests/saveIntegrity.test.ts).
    func testAnOlderCodeLeavesAnUnequippedUpgradeOff() throws {
        let brush = try XCTUnwrap(UpgradeCatalog.upgrades(for: .brush).first).id
        let floss = try XCTUnwrap(UpgradeCatalog.upgrades(for: .floss).first).id
        var older = SaveSystem.createDefaultSave(nowEpochMs: 1_700_000_000_000)
        older.unlockedUpgrades = [brush, floss]
        older.equippedUpgrades = EquippedUpgrades(brush: brush, floss: floss, rinse: nil)
        var newer = SaveSystem.createDefaultSave(nowEpochMs: 1_700_000_060_000)
        newer.unlockedUpgrades = [brush]
        let kept = EquippedUpgrades(brush: nil, floss: floss, rinse: nil)
        XCTAssertEqual(SaveSystem.mergeSaves(current: newer, imported: older).equippedUpgrades, kept)
        XCTAssertEqual(SaveSystem.mergeSaves(current: older, imported: newer).equippedUpgrades, kept)
        let restored = SaveSystem.mergeSaves(current: newer, imported: older, preferImported: true)
        XCTAssertEqual(restored.equippedUpgrades, older.equippedUpgrades)
    }

    // The Prologue's hardness scale: the web's five specimens, softest first, enamel picked first.
    func testMohsSpecimensMatchTheWeb() {
        XCTAssertEqual(MohsSpecimens.all.map(\.name), ["Pure Gold", "Iron / Mild Steel", "Tooth Enamel", "Crystalline Quartz", "Diamond"])
        XCTAssertEqual(MohsSpecimens.all.map(\.hardness), ["2.5", "4.0", "5.0", "7.0", "10.0"])
        XCTAssertEqual(MohsSpecimens.all.map(\.shortName), ["Gold", "Iron", "Enamel", "Quartz", "Diamond"])
        XCTAssertTrue(MohsSpecimens.all[MohsSpecimens.enamelIndex].isEnamel)
        XCTAssertEqual(MohsSpecimens.all.filter(\.isEnamel).count, 1)
    }
}
