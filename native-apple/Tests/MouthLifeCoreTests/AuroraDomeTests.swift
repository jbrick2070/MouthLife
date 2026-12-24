import XCTest
@testable import MouthLifeCore

final class AuroraDomeTests: XCTestCase {
    private func auroraSession(overdriveActive: Bool = true) -> WorldSession {
        WorldSession(
            cartridge: WorldRegistry.world5,
            mode: .arcade,
            equippedUpgrades: EquippedUpgrades(),
            supplyBeaconsCount: 0,
            overdriveActive: overdriveActive
        )
    }

    /// Reproduces the Sprint 11 defect in WorldRegistry.world5:
    /// start boosted at (15.5, 16), rinse, rotate while scrubbing for 360 ticks at 60 Hz,
    /// move to (15.5, 20), and fire Scan. Local armor on dome_cupola_d0 is gone while the
    /// global armor count is still positive — Scan must NOT point back at dome_cupola_d0.
    func testClearedDomeScan() {
        let session = auroraSession(overdriveActive: true)
        session.probePos = Vec2(x: 15.5, z: 16.0)
        // Fire rinse to crack dome 0's armor, then scrub 360 ticks rotating.
        session.step(dt: 1.0 / 60.0, input: SessionInputCommand(fireRinseRequested: true))
        for tick in 0..<360 {
            let angle = Double(tick) * 0.1
            session.probeFacingRad = angle
            session.step(dt: 1.0 / 60.0, input: SessionInputCommand(scrubHeld: true))
        }
        // Move to (15.5, 20) (distance 4.0 from cleared dome 0) and fire Scan.
        session.probePos = Vec2(x: 15.5, z: 20.0)
        session.step(dt: 1.0 / 60.0, input: SessionInputCommand(fireDiscloseRequested: true))

        XCTAssertGreaterThan(session.grid.epsArmorCount, 0, "Other Aurora domes must still have armor")
        XCTAssertGreaterThan(session.discloseActiveRemaining, 0, "Scan must be active")

        let clearedDome = WorldRegistry.world5.epsDomes![0]
        let sessionArrow = computeWayfinder(for: session)
        let snapArrow = computeWayfinder(snapshot: session.makeSnapshot(), cartridge: WorldRegistry.world5)

        if let a = sessionArrow {
            let isClearedDome = a.target.kind == .dome &&
                hypot(a.target.x - clearedDome.cx, a.target.z - clearedDome.cz) < 0.01
            XCTAssertFalse(isClearedDome, "computeWayfinder(for:) pointed at cleared dome \(clearedDome.id)")
        }
        if let s = snapArrow {
            let isClearedDome = s.target.kind == .dome &&
                hypot(s.target.x - clearedDome.cx, s.target.z - clearedDome.cz) < 0.01
            XCTAssertFalse(isClearedDome, "computeWayfinder(snapshot:) pointed at cleared dome \(clearedDome.id)")
        }
        // Intact neighbor stays eligible in both paths.
        XCTAssertEqual(session.grid.activeEpsDomeMask & 1, 0)
        XCTAssertNotEqual(session.grid.activeEpsDomeMask & (1 << 1), 0)
        let neighbor = WorldRegistry.world5.epsDomes![1]
        let inp = WayfinderInput(
            sites: [],
            sealedDistricts: session.sealedDistricts,
            crystals: [],
            domes: WorldRegistry.world5.epsDomes!,
            domesRemaining: true,
            activeDomeMask: session.grid.activeEpsDomeMask,
            scanActive: true,
            probe: Vec2(x: 15.5, z: 20.0)
        )
        let targets = selectWayfinderTargets(inp, maxSlots: 4)
        XCTAssertEqual(targets.count, 3)
        XCTAssertEqual(targets[0].x, neighbor.cx, accuracy: 0.01)
        XCTAssertEqual(targets[0].z, neighbor.cz, accuracy: 0.01)
    }

    func testPartialOverlapRepeatStrikesAllClearedNoScanAndRebake() {
        let base = WorldRegistry.world5
        XCTAssertLessThanOrEqual(base.epsDomes?.count ?? 0, 64)
        // Overlapping pair of domes on open Aurora floor to verify shared cells count once globally and twice by dome.
        let overlapA = EpsDomeDef(id: "ov_a", cx: 15.0, cz: 16.0, radius: 2.0, initialDensity: 0.85)
        let overlapB = EpsDomeDef(id: "ov_b", cx: 16.5, cz: 16.0, radius: 2.0, initialDensity: 0.85)
        let cart = WorldCartridge(
            id: "ov_test",
            title: "Overlap",
            subtitle: "",
            hostId: base.hostId,
            historyNoteIds: [],
            worldWidth: base.worldWidth,
            worldDepth: base.worldDepth,
            bChannelMode: base.bChannelMode,
            parTimeSec: base.parTimeSec,
            basePellicleDensity: base.basePellicleDensity,
            baselinePh: base.baselinePh,
            probeSpawn: base.probeSpawn,
            districts: base.districts,
            playableMaskBoxes: [AABB2D(minX: 4, minZ: 4, maxX: 60, maxZ: 28)],
            wallBoxes: [],
            interdentalAlleys: [],
            marginBands: [],
            heightCuspHills: [],
            commensalSiteSpawns: [],
            sucroseSpawns: [],
            biofilmBridges: [],
            salivaSprings: [],
            beaconDropSlots: [],
            palette: base.palette,
            epsDomes: [overlapA, overlapB]
        )

        let grid = OralSurfaceGrid(cartridge: cart)
        let initialGlobal = grid.initialEpsCells
        let initialA = grid.initialEpsCellsByDome[0]
        let initialB = grid.initialEpsCellsByDome[1]
        XCTAssertGreaterThan(initialA, 0)
        XCTAssertGreaterThan(initialB, 0)
        XCTAssertLessThan(initialGlobal, initialA + initialB, "Overlapping cells must be counted once globally")
        XCTAssertEqual(grid.activeEpsDomeMask, 0b11)

        // Repeat strike on the same overlapping area must decrement each cell only once.
        _ = grid.applyFlossSegment(x0: 15.75, z0: 16.0, x1: 15.75, z1: 16.0, halfWidth: 0.4)
        let afterFirst = grid.activeEpsCells
        let afterFirstA = grid.activeEpsCellsByDome[0]
        let afterFirstB = grid.activeEpsCellsByDome[1]
        XCTAssertLessThan(afterFirstA, initialA)
        XCTAssertLessThan(afterFirstB, initialB)
        _ = grid.applyFlossSegment(x0: 15.75, z0: 16.0, x1: 15.75, z1: 16.0, halfWidth: 0.4)
        XCTAssertEqual(grid.activeEpsCells, afterFirst)
        XCTAssertEqual(grid.activeEpsCellsByDome[0], afterFirstA)
        XCTAssertEqual(grid.activeEpsCellsByDome[1], afterFirstB)

        // Clearing all except dome A leaves dome A eligible; clearing both yields 0 targets.
        _ = grid.applyIonRinse(cx: 16.5, cz: 16.0, radius: 2.2)
        // At least check mask cleared for dome B when all its cells are cracked.
        XCTAssertEqual(grid.activeEpsCellsByDome[1], 0)
        XCTAssertEqual(grid.activeEpsDomeMask & 0b10, 0)
        // No Scan -> 0 dome targets even with armor remaining.
        let noScanTargets = selectWayfinderTargets(
            WayfinderInput(
                sites: [], sealedDistricts: [false], crystals: [],
                domes: [overlapA, overlapB], domesRemaining: grid.activeEpsCells > 0,
                activeDomeMask: grid.activeEpsDomeMask, scanActive: false, probe: Vec2(x: 15, z: 16)
            ),
            maxSlots: 4
        )
        XCTAssertTrue(noScanTargets.isEmpty)

        // Clear remaining dome A -> 0 dome targets even with Scan active.
        _ = grid.applyIonRinse(cx: 15.0, cz: 16.0, radius: 2.2)
        XCTAssertEqual(grid.activeEpsCells, 0)
        XCTAssertEqual(grid.activeEpsDomeMask, 0)
        let clearedTargets = selectWayfinderTargets(
            WayfinderInput(
                sites: [], sealedDistricts: [false], crystals: [],
                domes: [overlapA, overlapB], domesRemaining: true,
                activeDomeMask: grid.activeEpsDomeMask, scanActive: true, probe: Vec2(x: 15, z: 16)
            ),
            maxSlots: 4
        )
        XCTAssertTrue(clearedTargets.isEmpty)

        // Rebake restores exact initial counts and mask.
        grid.bake(from: cart)
        XCTAssertEqual(grid.activeEpsCells, initialGlobal)
        XCTAssertEqual(grid.activeEpsCellsByDome, [initialA, initialB])
        XCTAssertEqual(grid.activeEpsDomeMask, 0b11)
    }
}
