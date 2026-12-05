import Foundation
import XCTest
@testable import MouthLifeCore

/// Slice 2.6b-native: the toggleAutoScrub action on the Mac stage (§2.7, F5, F6), the "Scrub on" pill
/// and the toasts that name the way back with the live label. The action has no default binding before
/// 2.12, so these use a stored table that binds it (`bases.autoOnJ`: J), and RB on the controller.
final class StageAutoScrubToggleTests: XCTestCase {
    private static let autoOnJ = (ControlModelTests.bindings["bases"] as! [String: [String: Any]])["autoOnJ"]!["raw"] as! String
    private static let padRB = #"{"v":1,"pad":{"floss":["p:2"],"toggleAutoScrub":["p:5"]}}"#

    private func take(_ c: inout StageControls, _ mb: inout ControlMailbox) -> ControlMailbox {
        c.publish(into: &mb)
        return mb.take()
    }

    /// The action in the app's order: the read-modify-write first, then `resetScrub` (never a let-go),
    /// then the stored value goes back in as the table (retable keeps every hold).
    private func toggle(_ c: inout StageControls, stored: inout String?) -> ScrubMode {
        let out = c.toggleAutoScrub(stored: stored)
        stored = out.raw
        c.retable(stored: stored)
        return out.scrubMode
    }

    func testTheActionFlipsScrubAndKeepsMovementGoing() {
        // DESIGN-212 F4: start from a chosen Hold (J still bound): under v2 an unchosen one reads auto.
        var stored: String? = ControlSettings.withScrubWhileMoving(Self.autoOnJ, false)
        var c = StageControls(stored: stored, platform: .mac)
        var mb = ControlMailbox()
        XCTAssertEqual(c.action("k:13"), .toggleAutoScrub)
        _ = c.press("k:26", lane: .appkit, fresh: true) // W
        _ = c.press("k:44", lane: .appkit, fresh: true) // Space
        XCTAssertEqual(c.press("k:13", lane: .appkit, fresh: true), [.toggleAutoScrub])
        XCTAssertEqual(toggle(&c, stored: &stored), .auto)
        var now = take(&c, &mb)
        XCTAssertTrue(now.scrubWhileMoving)
        XCTAssertEqual(now.moveZ, -1, "movement keeps going: a scrub-only reset, not a let-go")
        XCTAssertTrue(now.scrubHeld, "in auto a held scrub key still scrubs")
        XCTAssertEqual(ControlModel.parse(stored).scrubModeBeforeAuto, .hold)
        c.release("k:13", lane: .appkit)
        _ = c.press("k:13", lane: .appkit, fresh: true)
        XCTAssertEqual(toggle(&c, stored: &stored), .hold, "back to the mode before auto")
        now = take(&c, &mb)
        XCTAssertFalse(now.scrubWhileMoving)
        XCTAssertEqual(now.moveZ, -1)
        XCTAssertFalse(now.scrubHeld, "Space held across the switch back counts only once pressed again")
        c.release("k:44", lane: .appkit)
        _ = c.press("k:44", lane: .appkit, fresh: true)
        XCTAssertTrue(take(&c, &mb).scrubHeld)
    }

    func testToggleModeComesBackAndItsLatchGoesOff() {
        var stored: String? = ControlSettings.withChanges(Self.autoOnJ, { var ch = ControlChanges(); ch.scrubMode = .toggle; return ch }())
        var c = StageControls(stored: stored, platform: .mac)
        var mb = ControlMailbox()
        _ = c.press("k:44", lane: .appkit, fresh: true)
        c.release("k:44", lane: .appkit)
        XCTAssertTrue(take(&c, &mb).scrubHeld, "the latch is on: the Scrub on pill shows")
        XCTAssertEqual(toggle(&c, stored: &stored), .auto)
        XCTAssertFalse(take(&c, &mb).scrubHeld, "the latch goes off")
        XCTAssertEqual(toggle(&c, stored: &stored), .toggle)
        XCTAssertFalse(take(&c, &mb).scrubHeld)
    }

    func testRBOnTheControllerTogglesAndItsLabelNamesTheWayBack() {
        let c = StageControls(stored: Self.padRB, platform: .mac)
        XCTAssertEqual(c.action("p:5"), .toggleAutoScrub)
        let slot = ControlLegend.slot(.toggleAutoScrub, scheme: .pad, table: c.table)
        XCTAssertEqual(slot, "p:5")
        XCTAssertEqual(ControlLabeler(family: .xbox).label(slot!), "RB")
        XCTAssertEqual(ControlLabeler(family: .playstation).label(slot!), "R1")
        let kb = StageControls(stored: Self.autoOnJ, platform: .mac)
        XCTAssertEqual(ControlLegend.slot(.toggleAutoScrub, scheme: .wasd, table: kb.table).map { ControlLabeler().label($0) }, "J")
    }

    // MARK: The app's wiring (source text)

    private func source(_ path: String) throws -> String {
        try String(contentsOf: ControlMergeTests.root.appendingPathComponent(path), encoding: .utf8)
    }

    func testTheCoordinatorStoresRetablesAndToastsTheWayBack() throws {
        let coordinator = try source("native-apple/MouthLifeApp/AppCoordinator.swift")
        let start = try XCTUnwrap(coordinator.range(of: "private func toggleAutoScrubFromStage(lane: ControlLane) {"))
        let body = String(coordinator[start.upperBound...].prefix(2200))
        let rmw = try XCTUnwrap(body.range(of: "sceneController.toggleAutoScrubControls()"))
        let store = try XCTUnwrap(body.range(of: "storeControls("))
        let retable = try XCTUnwrap(body.range(of: "sceneController.retableControls()"))
        XCTAssertTrue(rmw.lowerBound < store.lowerBound && store.lowerBound < retable.lowerBound, body)
        XCTAssertTrue(body.contains(#"L10n.t("Auto-scrub on. {0} turns it off.")"#), body)
        XCTAssertTrue(body.contains(#"L10n.t("Auto-scrub off. {0} turns it on.")"#), body)
        XCTAssertTrue(body.contains("ControlLegend.slot(.toggleAutoScrub"), "the live label of the way back")
        XCTAssertTrue(body.contains("arcadePaused"), "only while the stage is at play")
        XCTAssertFalse(body.contains("resetStageInput"), "never a let-go")
        XCTAssertTrue(coordinator.contains("sceneController.onControlsImmediate = "))
        XCTAssertTrue(coordinator.contains("sceneController.onScrubLatchChanged = "))
    }

    func testTheKeyboardMouseAndControllerForwardTheAction() throws {
        let view = try source("native-apple/MouthLifeApp/Render/MouthLife3DViewport.swift")
        XCTAssertTrue(view.contains("controller?.controlsImmediate(action, lane: lane)"), "keys and mouse buttons forward it")
        let pad = try source("native-apple/MouthLifeApp/Render/StageGamepad.swift")
        XCTAssertTrue(pad.contains("scene.controlsImmediate(action, lane: .pad)"), "the controller forwards it")
    }

    func testTheHudShowsTheScrubOnPillAndTheAutoScrubPill() throws {
        let hud = try source("native-apple/MouthLifeApp/UI/ArcadeHudView.swift")
        XCTAssertTrue(hud.contains(#"Text(L10n.t("Scrub on"))"#))
        XCTAssertTrue(hud.contains("if scrubToggleOn { scrubTogglePill }"))
        // DESIGN-212 F2 (A51): only with key legends, in the legend's class.
        XCTAssertTrue(hud.contains("if showsKeyLegends && legendAutoScrubOn { autoScrubPill }"))
        let root = try source("native-apple/MouthLifeApp/UI/RootContentView.swift")
        XCTAssertTrue(root.contains("scrubToggleOn: coordinator.scrubToggleOn"))
        let pending = try source("src/config/controlsCopyPending.ts")
        for id in ["controls.scrub.togglePill", "controls.toast.autoOn", "controls.toast.autoOff"] {
            XCTAssertFalse(pending.contains("'\(id)'"), "\(id) has its caller now")
        }
    }
}
