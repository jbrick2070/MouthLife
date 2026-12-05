import Foundation
import XCTest
@testable import MouthLifeCore

/// DESIGN-212 F1 (§2.2, §2.2a): the scrub mode in force, by defaults version, and the writers that
/// mark a deliberate choice with `scrubModeChosen`. A40 (`settings.scrubInForce`) and A41
/// (`settings.scrubWrites`) read tests/fixtures/controlBindings.json; the web twin is
/// tests/controlScrubDefault.test.ts. Each case names its version, so the cases mean the same before
/// and after the 2.12 flip (lane F4).
final class ControlScrubDefaultTests: XCTestCase {
    private var settings: [String: Any] { ControlModelTests.settings }

    private func version(_ v: [String: Any]) -> ControlModel.Version { (v["version"] as? String) == "v2" ? .v2 : .legacy }
    private func mode(_ s: Any?) -> ScrubMode { ScrubMode(rawValue: s as! String)! }
    private func cls(_ v: [String: Any]) -> BindingClass { (v["cls"] as? String) == "pad" ? .pad : .kbm }

    private func object(_ text: String?) -> [String: Any]? {
        guard let text, let o = try? JSONSerialization.jsonObject(with: Data(text.utf8), options: [.fragmentsAllowed]) as? [String: Any],
              let v = o["v"] as? NSNumber, CFGetTypeID(v) != CFBooleanGetTypeID(), v.doubleValue == 1 else { return nil }
        return o
    }

    // MARK: A40

    func testScrubModeInForce() {
        let cases = settings["scrubInForce"] as! [[String: Any]]
        XCTAssertTrue(cases.contains { ($0["version"] as? String) == "legacy" })
        XCTAssertTrue(cases.contains { ($0["version"] as? String) == "v2" })
        XCTAssertTrue(cases.contains { ($0["padScrubMode"] as? String) != "hold" })
        for v in cases {
            let name = "\(v["version"]!): \(v["name"]!)"
            let raw = v["raw"] as? String, version = version(v)
            let want = mode(v["scrubMode"]), wantPad = mode(v["padScrubMode"])
            let s = ControlSettings.parse(raw, version: version)
            let m = ControlModel.parse(raw, version: version)
            XCTAssertEqual(s.scrubMode, want, name)
            XCTAssertEqual(s.scrubWhileMoving, want == .auto, name)
            XCTAssertEqual(m.scrubMode, want, name)
            XCTAssertEqual(m.scrubModeChosen, v["scrubModeChosen"] as? Bool, name)
            XCTAssertEqual(m.padScrubMode, wantPad, name)
            XCTAssertEqual(ControlSettings.scrubModeInForce(object(raw), version: version), want, name)
            XCTAssertEqual(ControlModel.padScrubModeInForce(object(raw)), wantPad, name)
        }
    }

    // MARK: A41

    /// A generic change from the fixture's patch (null removes scrubModeChosen; padScrubMode and
    /// padScrubModeBeforeAuto null remove both, as Reset all does).
    private func changes(_ patch: [String: Any]) -> ControlChanges {
        var c = ControlChanges()
        if let s = patch["scrubMode"] as? String { c.scrubMode = ScrubMode(rawValue: s) }
        if patch.keys.contains("scrubModeChosen") { c.scrubModeChosen = (patch["scrubModeChosen"] as? Bool) == true }
        if let s = patch["padScrubMode"] as? String { c.padScrubMode = ScrubMode(rawValue: s) }
        if let s = patch["padScrubModeBeforeAuto"] as? String { c.padScrubModeBeforeAuto = ScrubMode(rawValue: s) }
        if patch["padScrubMode"] is NSNull || patch["padScrubModeBeforeAuto"] is NSNull { c.clearsPadScrubMode = true }
        c.padGlyphs = (patch["padGlyphs"] as? String).flatMap(PadGlyphs.init(rawValue:))
        if let lists = patch["kbm"] as? [String: [String]] {
            c.kbm = .update(Dictionary(uniqueKeysWithValues: lists.map { (ControlAction(rawValue: $0.key)!, Optional($0.value)) }))
        }
        return c
    }

    /// The value after one operation of the case, as the native edition does it.
    private func apply(_ v: [String: Any]) -> String? {
        let raw = v["raw"] as? String, version = version(v)
        switch v["op"] as! String {
        case "setScrubWhileMoving": return ControlSettings.withScrubWhileMoving(raw, v["on"] as! Bool, version: version)
        case "toggleAutoScrub": return ControlSettings.withToggledAutoScrub(raw, version: version, cls: cls(v))
        case "changes": return ControlSettings.withChanges(raw, changes(v["patch"] as! [String: Any]))
        case "leftShift": return ControlSettings.withScrubWithLeftShift(raw, v["on"] as! Bool)
        case "resetAll":
            var remap = ControlsRemap(raw: raw, platform: .mac, version: version)
            remap.askReset(.all)
            XCTAssertEqual(remap.confirmReset(), .stored)
            return remap.raw
        case "setScrubMode":
            var remap = ControlsRemap(raw: raw, platform: .mac, version: version)
            XCTAssertEqual(remap.setScrubMode(mode(v["mode"]), cls: cls(v)), .stored)
            return remap.raw
        default:
            XCTFail("unknown op \(v["op"]!)")
            return nil
        }
    }

    func testScrubWrites() throws {
        for v in settings["scrubWrites"] as! [[String: Any]] {
            let name = "\(v["version"]!), \(v["op"]!): \(v["name"]!)"
            let out = try XCTUnwrap(apply(v), name)
            let stored = try XCTUnwrap(try JSONSerialization.jsonObject(with: Data(out.utf8)) as? NSDictionary, name)
            if let want = v["stored"] as? NSDictionary { XCTAssertEqual(stored, want, name) }
            for (k, want) in v["storedHas"] as? [String: Any] ?? [:] {
                XCTAssertEqual(stored[k] as? NSObject, want as? NSObject, "\(name): \(k)")
            }
            for k in v["storedLacks"] as? [String] ?? [] { XCTAssertNil(stored[k], "\(name): \(k)") }
            let m = ControlModel.parse(out, version: version(v))
            XCTAssertEqual(m.scrubMode, mode(v["scrubMode"]), name)
            XCTAssertEqual(m.padScrubMode, mode(v["padScrubMode"]), name)
            XCTAssertEqual(ControlSettings.parse(out, version: version(v)).scrubMode, mode(v["scrubMode"]), name)
        }
    }

    /// A41 threading: the resolver's toggle takes the version and the class.
    func testTheResolverToggleTakesTheVersionAndTheClass() {
        for v in (settings["scrubWrites"] as! [[String: Any]]) where v["op"] as? String == "toggleAutoScrub" {
            let name = v["name"] as! String, c = cls(v)
            var r = ControlResolver(table: ControlBindings.effectiveTable(ControlModel.parse(nil, version: .legacy), platform: .mac, version: version(v)),
                                    settings: .init(scrubMode: .hold, flossMode: .tap, surgeMode: .press, padScrubMode: .hold))
            let out = r.toggleAutoScrub(stored: v["raw"] as? String, version: version(v), cls: c)
            XCTAssertEqual(try? JSONSerialization.jsonObject(with: Data(out.raw.utf8)) as? NSDictionary, v["stored"] as? NSDictionary, name)
            let want = mode(c == .pad ? v["padScrubMode"] : v["scrubMode"])
            XCTAssertEqual(out.scrubMode, want, name)
            XCTAssertEqual(c == .pad ? r.settings.padScrubMode : r.settings.scrubMode, want, name)
        }
    }

    func testADeliberateWriterReadsTheModeInForce() {
        let raw = #"{"v":1,"scrubMode":"hold"}"#
        XCTAssertEqual(ControlModel.parse(raw, version: .v2).scrubMode, .auto)
        XCTAssertEqual(ControlModel.parse(ControlSettings.withToggledAutoScrub(raw, version: .v2), version: .v2).scrubMode, .hold)
        XCTAssertEqual(ControlModel.parse(ControlSettings.withScrubWhileMoving(raw, false, version: .v2), version: .v2).scrubMode, .hold)
    }

    /// Rule 2: a change that sets scrubMode writes the flag unless it names it; false removes it.
    func testTheGenericWriterMarksAScrubModeChange() {
        var c = ControlChanges()
        c.scrubMode = .toggle
        let once = ControlSettings.withChanges(#"{"v":1,"future":{"x":1},"scrubMode":"hold"}"#, c)
        XCTAssertEqual(ControlSettings.withChanges(once, c), once)
        XCTAssertEqual(try? JSONSerialization.jsonObject(with: Data(once.utf8)) as? NSDictionary,
                       ["v": 1, "future": ["x": 1], "scrubMode": "toggle", "scrubModeChosen": true] as NSDictionary)
        var off = ControlChanges()
        off.scrubModeChosen = false
        XCTAssertFalse(ControlSettings.withChanges(once, off).contains("scrubModeChosen"))
    }

    /// The pad toggle remembers the class of the token that raised it, so the app's call needs no class.
    func testStageControlsTogglesTheClassOfTheTokenPressed() {
        var stage = StageControls(stored: #"{"v":1,"scrubMode":"hold","scrubModeChosen":true,"pad":{"toggleAutoScrub":["p:5"]},"kbm":{"toggleAutoScrub":["k:23"]}}"#,
                                  platform: .mac, version: .v2)
        XCTAssertEqual(stage.press("p:5", lane: .pad, fresh: true), [.toggleAutoScrub])
        let pad = stage.toggleAutoScrub(stored: #"{"v":1,"scrubMode":"hold","scrubModeChosen":true}"#)
        XCTAssertEqual(pad.scrubMode, .auto)
        XCTAssertTrue(pad.raw.contains(#""padScrubMode":"auto""#), pad.raw)
        XCTAssertEqual(stage.settings.padScrubMode, .auto)
        XCTAssertEqual(stage.settings.scrubMode, .hold)
        stage.release("p:5", lane: .pad)
        XCTAssertEqual(stage.press("k:23", lane: .appkit, fresh: true), [.toggleAutoScrub])
        let kbm = stage.toggleAutoScrub(stored: pad.raw)
        XCTAssertEqual(kbm.scrubMode, .auto)
        XCTAssertEqual(ControlModel.parse(kbm.raw, version: .v2).scrubMode, .auto)
        XCTAssertEqual(ControlModel.parse(kbm.raw, version: .v2).padScrubMode, .auto)
        XCTAssertEqual(stage.settings.scrubMode, .auto)
    }
}
