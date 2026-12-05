import Foundation
import XCTest
@testable import MouthLifeCore

/// Slice 2.1, the model twins (A1–A4, A3-global). Its twin is tests/controlModel.test.ts; both read
/// tests/fixtures/controlBindings.json (bindings.actions … effective, settings.model and write).
final class ControlModelTests: XCTestCase {
    static let json: [String: Any] = {
        let url = ControlMergeTests.root.appendingPathComponent("tests/fixtures/controlBindings.json")
        return try! JSONSerialization.jsonObject(with: Data(contentsOf: url)) as! [String: Any]
    }()
    static var bindings: [String: Any] { json["bindings"] as! [String: Any] }
    static var settings: [String: Any] { json["settings"] as! [String: Any] }

    private func table(_ json: Any?) -> BindingTable {
        let d = json as! [String: [String: [String]]]
        func side(_ key: String) -> [ControlAction: [String]] {
            Dictionary(uniqueKeysWithValues: (d[key] ?? [:]).map { (ControlAction(rawValue: $0.key)!, $0.value) })
        }
        return BindingTable(kbm: side("kbm"), pad: side("pad"))
    }

    private func defaults(raw: String?, version: String, platform: ControlPlatform) -> BindingTable {
        if version == "legacy" { return ControlBindings.defaults(.legacy, platform) }
        return ControlBindings.defaults(ControlModel.parse(raw).preset == .jkl ? .jkl : .lsemi, platform)
    }

    private func base(_ name: String, _ platform: ControlPlatform) -> (table: BindingTable, defaults: BindingTable) {
        let b = (Self.bindings["bases"] as! [String: [String: Any]])[name]!
        let raw = b["raw"] as? String, version = b["version"] as! String
        let t = ControlBindings.effectiveTable(ControlModel.parse(raw), platform: platform, version: version == "legacy" ? .legacy : .v2)
        return (t, defaults(raw: raw, version: version, platform: platform))
    }

    private func check(_ t: BindingTable, _ expect: [String: Any], _ name: String) {
        for cls in BindingClass.allCases {
            for (action, tokens) in (expect[cls.rawValue] as? [String: [String]]) ?? [:] {
                XCTAssertEqual(t[cls, ControlAction(rawValue: action)!], tokens, "\(name): \(cls).\(action)")
            }
        }
    }

    func testActionsAndScopes() {
        let actions = Self.bindings["actions"] as! [[String: String]]
        XCTAssertEqual(ControlAction.allCases.map(\.rawValue), actions.map { $0["name"]! })
        XCTAssertEqual(ControlAction.allCases.map(\.scope.rawValue), actions.map { $0["scope"]! })
        for (platform, names) in Self.bindings["available"] as! [String: [String]] {
            XCTAssertEqual(ControlBindings.availableActions(ControlPlatform(rawValue: platform)!).map(\.rawValue), names, platform)
        }
    }

    func testDefaultTables() {
        for (version, platforms) in Self.bindings["defaults"] as! [String: [String: Any]] {
            for (platform, t) in platforms {
                XCTAssertEqual(ControlBindings.defaults(DefaultsVersion(rawValue: version)!, ControlPlatform(rawValue: platform)!), table(t), "\(version) \(platform)")
            }
        }
        for v in [DefaultsVersion.legacy, .lsemi, .jkl] {
            XCTAssertEqual(ControlBindings.defaults(v, .ios), ControlBindings.defaults(v, .mac))
        }
    }

    func testEffectiveTables() {
        for v in Self.bindings["effective"] as! [[String: Any]] {
            let name = v["name"] as! String
            let platform = ControlPlatform(rawValue: v["platform"] as! String)!
            let t = ControlBindings.effectiveTable(ControlModel.parse(v["raw"] as? String), platform: platform,
                                                   version: (v["version"] as! String) == "legacy" ? .legacy : .v2)
            check(t, v["expect"] as! [String: Any], name)
            for cls in BindingClass.allCases {
                let all = ControlAction.allCases.flatMap { t[cls, $0] }
                XCTAssertEqual(Set(all).count, all.count, "\(name): one action per token")
            }
        }
    }

    func testValidation() {
        for v in Self.bindings["validate"] as! [[String: Any]] {
            let name = v["name"] as! String
            let platform = ControlPlatform(rawValue: v["platform"] as! String)!
            let (t, d) = base(v["base"] as! String, platform)
            let got = ControlBindings.validate(t, defaults: d, platform: platform, action: ControlAction(rawValue: v["action"] as! String)!,
                                               cls: BindingClass(rawValue: v["class"] as! String)!, token: v["token"] as! String,
                                               mode: ControlBindings.EditMode(rawValue: v["mode"] as! String)!, oldToken: v["oldToken"] as? String)
            let e = v["expect"] as! [String: Any]
            let warning = (e["warning"] as? String).flatMap(ControlBindings.BindingWarning.init(rawValue:))
            let expected: ControlBindings.Validation
            switch e["status"] as! String {
            case "ok": expected = .ok(warning: warning)
            case "refused": expected = .refused(ControlBindings.RefusalReason(rawValue: e["reason"] as! String)!)
            case "duplicate": expected = .duplicate
            default:
                expected = .conflict(other: ControlAction(rawValue: e["other"] as! String)!,
                                     offers: (e["offers"] as! [String]).map { ControlBindings.ConflictOffer(rawValue: $0)! },
                                     replaceBlocked: e["replaceBlocked"] != nil, warning: warning)
            }
            XCTAssertEqual(got, expected, name)
        }
    }

    func testEdits() {
        for v in Self.bindings["edits"] as! [[String: Any]] {
            let name = v["name"] as! String
            let platform = ControlPlatform(rawValue: v["platform"] as! String)!
            var (t, d) = base(v["base"] as! String, platform)
            var status = ControlBindings.EditStatus.ok
            var reason: ControlBindings.RefusalReason?
            for e in v["edits"] as! [[String: String]] {
                let edit = ControlBindings.Edit(op: .init(rawValue: e["op"]!)!, cls: BindingClass(rawValue: e["class"]!)!,
                                                action: ControlAction(rawValue: e["action"]!)!, token: e["token"]!,
                                                oldToken: e["oldToken"], resolve: e["resolve"].flatMap(ControlBindings.Edit.Resolve.init(rawValue:)))
                (t, status, reason) = ControlBindings.apply(edit, to: t, defaults: d, platform: platform)
            }
            let expect = v["expect"] as! [String: Any]
            XCTAssertEqual(status.rawValue, expect["status"] as? String, name)
            XCTAssertEqual(reason?.rawValue, expect["reason"] as? String, name)
            check(t, expect, name)
        }
    }

    func testModelParse() {
        for v in Self.settings["model"] as! [[String: Any]] {
            let name = v["name"] as! String
            let version: ControlModel.Version = (v["version"] as? String) == "v2" ? .v2 : .legacy
            let m = ControlModel.parse(v["raw"] as? String, version: version)
            let e = v["expect"] as! [String: Any]
            XCTAssertEqual(m.preset.rawValue, e["preset"] as? String, name)
            for (key, side) in [("kbm", m.kbm), ("pad", m.pad)] {
                let exp = (e[key] as? [String: [String]]) ?? [:]
                XCTAssertEqual(Dictionary(uniqueKeysWithValues: side.map { ($0.key.rawValue, $0.value) }), exp, "\(name) \(key)")
            }
            XCTAssertEqual(m.scrubMode.rawValue, e["scrubMode"] as? String, name)
            XCTAssertEqual(m.scrubModeChosen, e["scrubModeChosen"] as? Bool, name)
            XCTAssertEqual(m.scrubModeBeforeAuto.rawValue, e["scrubModeBeforeAuto"] as? String, name)
            XCTAssertEqual(m.padScrubMode.rawValue, e["padScrubMode"] as? String, name)
            XCTAssertEqual(m.padScrubModeBeforeAuto.rawValue, e["padScrubModeBeforeAuto"] as? String, name)
            XCTAssertEqual(m.flossMode.rawValue, e["flossMode"] as? String, name)
            XCTAssertEqual(m.surgeMode.rawValue, e["surgeMode"] as? String, name)
            XCTAssertEqual(m.swapSticks, e["swapSticks"] as? Bool, name)
            XCTAssertEqual(m.padGlyphs.rawValue, e["padGlyphs"] as? String, name)
            XCTAssertNil(e["layoutNoticeSeen"], "DESIGN-212 F2: layoutNoticeSeen is no longer a model field (\(name))")
            XCTAssertEqual(m.fkaOfferShown, (e["fkaOffer"] as? String) == "shown", name)
        }
    }

    private func changes(_ patch: [String: Any]) -> ControlChanges {
        var c = ControlChanges()
        c.preset = (patch["preset"] as? String).flatMap(ControlPreset.init(rawValue:))
        c.scrubMode = (patch["scrubMode"] as? String).flatMap(ScrubMode.init(rawValue:))
        c.flossMode = (patch["flossMode"] as? String).flatMap(FlossMode.init(rawValue:))
        c.surgeMode = (patch["surgeMode"] as? String).flatMap(SurgeMode.init(rawValue:))
        c.swapSticks = patch["swapSticks"] as? Bool
        c.padGlyphs = (patch["padGlyphs"] as? String).flatMap(PadGlyphs.init(rawValue:))
        if let f = patch["fkaOffer"] { c.fkaOfferShown = (f as? String) == "shown" }
        for key in ["kbm", "pad"] where patch.keys.contains(key) {
            let o: ControlChanges.Overrides
            if let lists = patch[key] as? [String: Any] {
                o = .update(Dictionary(uniqueKeysWithValues: lists.map { (ControlAction(rawValue: $0.key)!, $0.value as? [String]) }))
            } else {
                o = .removeAll
            }
            if key == "kbm" { c.kbm = o } else { c.pad = o }
        }
        return c
    }

    func testReadModifyWrite() {
        for v in Self.settings["write"] as! [[String: Any]] {
            let name = v["name"] as! String
            let c = changes(v["patch"] as! [String: Any])
            let out = ControlSettings.withChanges(v["raw"] as? String, c)
            let stored = try? JSONSerialization.jsonObject(with: Data(out.utf8)) as? NSDictionary
            XCTAssertEqual(stored, v["stored"] as? NSDictionary, name)
            XCTAssertEqual(ControlSettings.withChanges(out, c), out, name)
            XCTAssertFalse(out.contains("layoutNoticeSeen"), name)
        }
    }
}
