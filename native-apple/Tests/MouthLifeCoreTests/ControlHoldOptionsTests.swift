import Foundation
import XCTest
@testable import MouthLifeCore

/// Slice 2.6a (lane T), the pure rules behind the hold options and the defaults flip: the RB toggle's
/// read-modify-write and its call order with resetScrub, the Fire when full hold-back flag, the
/// defaults version both editions read, and the one-time layout notice (A33). Its twin is
/// tests/controlHoldOptions.test.ts; both read tests/fixtures/controlBindings.json
/// (bindings.defaultsVersion; settings.toggleAutoScrub, surgeAutoFireAvailable, surgeModeInForce,
/// noticeVersion and layoutNotice; resolver.vectors runs the toggleAutoScrub op in ControlRuntimeTests).
final class ControlHoldOptionsTests: XCTestCase {
    private var settings: [String: Any] { ControlModelTests.settings }

    private func version(_ s: String) -> ControlModel.Version { s == "legacy" ? .legacy : .v2 }

    func testToggleAutoScrubReadModifyWrite() {
        for v in settings["toggleAutoScrub"] as! [[String: Any]] {
            let name = v["name"] as! String
            let version = self.version(v["version"] as? String ?? "legacy")
            let out = ControlSettings.withToggledAutoScrub(v["raw"] as? String, version: version)
            let stored = try? JSONSerialization.jsonObject(with: Data(out.utf8)) as? NSDictionary
            XCTAssertEqual(stored, v["stored"] as? NSDictionary, name)
            XCTAssertEqual(ControlModel.parse(out, version: version).scrubMode.rawValue, v["scrubMode"] as? String, name)
        }
    }

    func testTogglingTwiceComesBackToTheSameMode() {
        for start in [ScrubMode.hold, .toggle] {
            // Legacy: a stored hold with no scrubModeChosen is hold in force (under v2 it reads auto; A41).
            let there = ControlSettings.withToggledAutoScrub(#"{"v":1,"scrubMode":"\#(start.rawValue)"}"#, version: .legacy)
            XCTAssertEqual(ControlModel.parse(there, version: .legacy).scrubMode, .auto)
            XCTAssertEqual(ControlModel.parse(ControlSettings.withToggledAutoScrub(there, version: .legacy), version: .legacy).scrubMode, start)
        }
    }

    func testTheResolverStoresFirstThenResetsScrubWithTheNewMode() {
        let table = ControlBindings.effectiveTable(ControlModel.parse(nil), platform: .web, version: .legacy)
        var r = ControlResolver(table: table, settings: .init(scrubMode: .hold, flossMode: .tap, surgeMode: .press))
        var mb = ControlMailbox()
        _ = r.press("k:26", lane: .dom, fresh: true)
        _ = r.press("k:44", lane: .dom, fresh: true)
        let out = r.toggleAutoScrub(stored: #"{"v":1,"scrubMode":"hold"}"#, version: .legacy)
        XCTAssertEqual(out.scrubMode, .auto)
        // DESIGN-212 F1: a deliberate scrub write also stores scrubModeChosen.
        XCTAssertEqual(try? JSONSerialization.jsonObject(with: Data(out.raw.utf8)) as? NSDictionary,
                       ["v": 1, "scrubMode": "auto", "scrubModeBeforeAuto": "hold", "scrubModeChosen": true] as NSDictionary)
        XCTAssertEqual(r.settings.scrubMode, .auto)
        r.publish(into: &mb)
        let got = mb.take()
        XCTAssertEqual(got.moveZ, -1)
        XCTAssertTrue(got.scrubWhileMoving)
    }

    func testFireWhenFullHoldBack() {
        XCTAssertEqual(ControlModel.surgeAutoFireAvailable, settings["surgeAutoFireAvailable"] as? Bool)
        for v in settings["surgeModeInForce"] as! [[String: Any]] {
            let stored = SurgeMode(rawValue: v["stored"] as! String)!
            XCTAssertEqual(ControlModel.surgeModeInForce(stored, available: v["available"] as! Bool).rawValue, v["expect"] as? String, "\(v)")
        }
        XCTAssertEqual(ControlModel.parse(#"{"v":1,"surgeMode":"autoFire"}"#).surgeMode, .autoFire)
        let r = ControlResolver(table: ControlBindings.effectiveTable(ControlModel.parse(nil), platform: .mac, version: .v2),
                                settings: .init(scrubMode: .hold, flossMode: .tap, surgeMode: .autoFire))
        XCTAssertEqual(r.levels().surgeAuto, ControlModel.surgeAutoFireAvailable)
    }

    /// The Swift constant equals the fixture and the web's `CONTROLS_DEFAULTS_VERSION` (2.12 flips both).
    func testDefaultsVersionMatchesTheWeb() throws {
        XCTAssertEqual(ControlModel.defaultsVersion.rawValue, ControlModelTests.bindings["defaultsVersion"] as? String)
        let ts = try String(contentsOf: ControlMergeTests.root.appendingPathComponent("src/engine/controls/controlBindings.ts"), encoding: .utf8)
        let decl = try XCTUnwrap(ts.range(of: #"CONTROLS_DEFAULTS_VERSION: 'legacy' \| 'v2' = '(legacy|v2)'"#, options: .regularExpression))
        XCTAssertTrue(ts[decl].hasSuffix("'\(ControlModel.defaultsVersion.rawValue)'"), String(ts[decl]))
    }

    func testLayoutNotice() {
        for pair in settings["noticeVersion"] as! [[Any]] {
            XCTAssertEqual(ControlModel.layoutNoticeVersion(version(pair[0] as! String)), pair[1] as? Int)
        }
        for v in settings["layoutNotice"] as! [[String: Any]] {
            let name = v["name"] as! String
            let model = (v["raw"] as? String).map { ControlModel.parse($0) }
            let save = v["saveExists"] as! Bool, ver = version(v["version"] as! String)
            XCTAssertEqual(ControlModel.initialLayoutNoticeSeen(model, saveExists: save, version: ver), v["seen"] as? Int, name)
            XCTAssertEqual(ControlModel.layoutNoticeDue(model, saveExists: save, version: ver), v["due"] as? Bool, name)
        }
    }
}
