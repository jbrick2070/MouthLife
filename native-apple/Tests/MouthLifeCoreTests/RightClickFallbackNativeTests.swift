import Foundation
import XCTest
@testable import MouthLifeCore

/// The Mac's right-click Floss fallback (the "m:2 gap") from the tables, like the web's
/// src/engine/rightClickFloss.ts (lane W): right-click Flosses by itself only while the table in force
/// leaves it unbound and the defaults in force give it no slot at all, so the 2.12 flip ends the
/// fallback with no adapter edit, and a player who removed right-click under the new defaults keeps
/// it removed.
final class RightClickFallbackNativeTests: XCTestCase {
    private let legacy = ControlBindings.defaults(.legacy, .mac)
    private let lsemi = ControlBindings.defaults(.lsemi, .mac)

    func testLegacyDefaultsWithRightClickUnboundFallBackToFloss() {
        XCTAssertTrue(ControlBindings.rightClickFallsBackToFloss(table: StageControls.table(stored: nil, platform: .mac, version: .legacy), defaults: legacy))
        XCTAssertTrue(StageControls(stored: nil, platform: .mac, version: .legacy).rightClickFallsBackToFloss)
    }

    func testLegacyDefaultsWithRightClickBoundLeaveItToTheTable() {
        let table = StageControls.table(stored: #"{"v":1,"kbm":{"scan":["m:2"]}}"#, platform: .mac, version: .legacy)
        XCTAssertFalse(ControlBindings.rightClickFallsBackToFloss(table: table, defaults: legacy))
    }

    func testNewDefaultsListRightClickAndRemovingItLeavesNoFallback() {
        let table = StageControls.table(stored: nil, platform: .mac, version: .v2)
        XCTAssertTrue(table[.kbm, .floss].contains("m:2"))
        XCTAssertFalse(ControlBindings.rightClickFallsBackToFloss(table: table, defaults: lsemi))
        let removed = #"{"v":1,"kbm":{"floss":["k:15","k:8"]}}"#
        let removedTable = StageControls.table(stored: removed, platform: .mac, version: .v2)
        XCTAssertFalse(removedTable[.kbm, .floss].contains("m:2"))
        XCTAssertFalse(ControlBindings.rightClickFallsBackToFloss(table: removedTable, defaults: lsemi))
        let runtime = StageControls(stored: removed, platform: .mac, version: .v2)
        XCTAssertFalse(runtime.rightClickFallsBackToFloss)
        XCTAssertEqual(runtime.defaultsTable, lsemi, "the defaults in force follow the stored preset under v2")
        XCTAssertEqual(StageControls(stored: #"{"v":1,"preset":"jkl"}"#, platform: .mac, version: .v2).defaultsTable, ControlBindings.defaults(.jkl, .mac))
        XCTAssertEqual(StageControls(stored: #"{"v":1,"preset":"jkl"}"#, platform: .mac, version: .legacy).defaultsTable, legacy)
    }

    func testTheLegendsReadTheSameRule() {
        let legacyCtx = StageLegend.Context(table: StageControls.table(stored: nil, platform: .mac, version: .legacy), scheme: .wasdMouse, defaults: legacy)
        XCTAssertTrue(legacyCtx.rightClickFlosses)
        let removed = StageControls.table(stored: #"{"v":1,"kbm":{"floss":["k:15","k:8"]}}"#, platform: .mac, version: .v2)
        XCTAssertFalse(StageLegend.Context(table: removed, scheme: .wasdMouse, defaults: lsemi).rightClickFlosses)
        XCTAssertTrue(StageLegend.Context(table: StageControls.table(stored: nil, platform: .mac, version: .v2), scheme: .wasdMouse, defaults: lsemi).rightClickFlosses,
                      "bound by the new defaults")
    }

    func testTheViewportAndTheLegendsNameNoDefaultsVersion() throws {
        let view = try String(contentsOf: ControlMergeTests.root.appendingPathComponent("native-apple/MouthLifeApp/Render/MouthLife3DViewport.swift"), encoding: .utf8)
        XCTAssertFalse(view.contains("defaultsVersion == .legacy"))
        XCTAssertTrue(view.contains("rightClickFallsBackToFloss"))
        let legend = try String(contentsOf: ControlMergeTests.root.appendingPathComponent("native-apple/Sources/MouthLifeCore/Controls/StageLegend.swift"), encoding: .utf8)
        XCTAssertFalse(legend.contains("defaultsVersion == .legacy"))
        XCTAssertTrue(legend.contains("rightClickFallsBackToFloss("))
    }
}
