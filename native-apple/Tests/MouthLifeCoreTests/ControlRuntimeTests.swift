import Foundation
import XCTest
@testable import MouthLifeCore

/// Slice 2.2: the resolver, mailbox, merge, legend and glyph twins. Its twin is
/// tests/controlRuntime.test.ts; both read tests/fixtures/controlBindings.json (resolver, pad, mailbox,
/// command, legend, labels, glyphs).
final class ControlRuntimeTests: XCTestCase {
    static let fx: [String: Any] = ControlModelTests.json

    private func section(_ name: String) -> [String: Any] { Self.fx[name] as! [String: Any] }
    private func table(_ platform: ControlPlatform, _ version: String) -> BindingTable {
        ControlBindings.effectiveTable(ControlModel.parse(nil), platform: platform, version: version == "legacy" ? .legacy : .v2)
    }

    /// Fills a mailbox from the fixture's partial object (missing fields zero or false).
    private func mailbox(_ d: [String: Any]) -> ControlMailbox {
        var m = ControlMailbox()
        for (k, v) in d {
            let n = (v as? NSNumber)?.doubleValue ?? 0, b = (v as? Bool) ?? false
            switch k {
            case "moveX": m.moveX = n
            case "moveZ": m.moveZ = n
            case "stickX": m.stickX = n
            case "stickZ": m.stickZ = n
            case "aimX": m.aimX = n
            case "aimZ": m.aimZ = n
            case "aimLive": m.aimLive = b
            case "scrubHeld": m.scrubHeld = b
            case "scrubWhileMoving": m.scrubWhileMoving = b
            case "flossHeld": m.flossHeld = b
            case "surgeAuto": m.surgeAuto = b
            case "flossFire": m.flossFire = b
            case "flossAimSet": m.flossAimSet = b
            case "flossAimX": m.flossAimX = n
            case "flossAimZ": m.flossAimZ = n
            case "surgeFire": m.surgeFire = b
            case "scanFire": m.scanFire = b
            default: XCTFail("unknown mailbox field \(k)")
            }
        }
        return m
    }

    private func check(_ m: ControlMailbox, _ expect: [String: Any], _ at: String) {
        let got: [String: Any] = [
            "moveX": m.moveX, "moveZ": m.moveZ, "stickX": m.stickX, "stickZ": m.stickZ, "aimX": m.aimX, "aimZ": m.aimZ,
            "aimLive": m.aimLive, "scrubHeld": m.scrubHeld, "scrubWhileMoving": m.scrubWhileMoving, "flossHeld": m.flossHeld,
            "surgeAuto": m.surgeAuto, "flossFire": m.flossFire, "flossAimSet": m.flossAimSet, "flossAimX": m.flossAimX,
            "flossAimZ": m.flossAimZ, "surgeFire": m.surgeFire, "scanFire": m.scanFire,
        ]
        for (k, want) in expect {
            if let w = want as? Bool, CFGetTypeID(want as CFTypeRef) == CFBooleanGetTypeID() {
                XCTAssertEqual(got[k] as? Bool, w, "\(at): \(k)")
            } else {
                XCTAssertEqual(got[k] as? Double, (want as! NSNumber).doubleValue, "\(at): \(k)")
            }
        }
    }

    /// Resolver settings from a fixture object (padScrubMode hold when missing; DESIGN-212 §2.2a).
    private func resolverSettings(_ s: [String: String]) -> ControlResolver.Settings {
        .init(scrubMode: ScrubMode(rawValue: s["scrubMode"]!)!, flossMode: FlossMode(rawValue: s["flossMode"]!)!,
              surgeMode: SurgeMode(rawValue: s["surgeMode"]!)!, padScrubMode: ScrubMode(rawValue: s["padScrubMode"] ?? "hold")!)
    }

    private func cls(_ step: [String: Any]) -> BindingClass { (step["cls"] as? String) == "pad" ? .pad : .kbm }

    /// resolver.vectors (A5, A6, A13-pure) and resolver.scrubByClass (DESIGN-212 A59).
    func testResolver() { runResolver(section("resolver")["vectors"] as! [[String: Any]]) }

    func testResolverScrubByClass() { runResolver(section("resolver")["scrubByClass"] as! [[String: Any]]) }

    private func runResolver(_ vectors: [[String: Any]]) {
        XCTAssertFalse(vectors.isEmpty)
        for v in vectors {
            let name = v["name"] as! String
            let s = v["settings"] as! [String: String]
            let version: ControlModel.Version = v["version"] as! String == "legacy" ? .legacy : .v2
            var r = ControlResolver(table: table(ControlPlatform(rawValue: v["platform"] as! String)!, v["version"] as! String),
                                    settings: resolverSettings(s))
            var mb = ControlMailbox()
            for (i, step) in (v["steps"] as! [[String: Any]]).enumerated() {
                let at = "\(name) step \(i)"
                let lane = (step["lane"] as? String).flatMap(ControlLane.init(rawValue:))
                switch step["op"] as! String {
                case "press":
                    let aim = (step["aim"] as? [String: Double]).map { Vec2(x: $0["x"]!, z: $0["z"]!) }
                    let got = r.press(step["token"] as! String, lane: lane!, fresh: step["fresh"] as? Bool ?? true, aim: aim)
                    XCTAssertEqual(got.map(\.rawValue), step["immediate"] as? [String] ?? [], at)
                case "release": r.release(step["token"] as! String, lane: lane!)
                case "letGo": r.letGo()
                case "resetScrub": r.resetScrub(ScrubMode(rawValue: step["mode"] as! String)!, cls: cls(step))
                case "toggleAutoScrub":
                    // 2.6a: the read-modify-write first, then resetScrub with the new mode, for the class pressed.
                    let c = cls(step)
                    let out = r.toggleAutoScrub(stored: step["raw"] as? String, version: version, cls: c)
                    let stored = try? JSONSerialization.jsonObject(with: Data(out.raw.utf8)) as? NSDictionary
                    XCTAssertEqual(stored, step["stored"] as? NSDictionary, at)
                    XCTAssertEqual(out.scrubMode.rawValue, step["mode"] as? String, at)
                    XCTAssertEqual((c == .pad ? r.settings.padScrubMode : r.settings.scrubMode).rawValue, step["mode"] as? String, at)
                    if let pm = step["padMode"] as? String { XCTAssertEqual(r.settings.padScrubMode.rawValue, pm, at) }
                case "paused": r.setPaused(step["value"] as! Bool)
                case "baseline": r.baseline(lane!, downTokens: step["tokens"] as! [String])
                case "retable":
                    let model = try! JSONSerialization.data(withJSONObject: step["model"]!)
                    let st = step["settings"] as! [String: String]
                    r.retable(ControlBindings.effectiveTable(ControlModel.parse(String(decoding: model, as: UTF8.self)),
                                                             platform: ControlPlatform(rawValue: v["platform"] as! String)!,
                                                             version: version),
                              settings: resolverSettings(st))
                case "letGoLane": r.letGo(lane: lane!)
                case "dropEdges": r.dropEdges(lane: lane!)
                case "publish": r.publish(into: &mb)
                default:
                    let a = step["analog"] as? [String: Double]
                    r.publish(into: &mb, analog: .init(stickX: a?["stickX"] ?? 0, stickZ: a?["stickZ"] ?? 0))
                    check(mb.take(), step["expect"] as! [String: Any], at)
                }
            }
        }
    }

    func testPadButtons() {
        for v in section("pad")["vectors"] as! [[String: Any]] {
            let index = v["index"] as! Int
            var mask: UInt16 = 0
            let got = (v["values"] as! [Double]).map { value -> Bool in
                var values = [Double](repeating: 0, count: 16)
                values[index] = value
                mask = PadButtons.nextHeld(mask, values: values)
                return mask & (1 << index) != 0
            }
            XCTAssertEqual(got, v["expect"] as! [Bool], v["name"] as! String)
        }
        XCTAssertEqual(PadButtons.Element.allCases.map(\.token), (0..<16).map { "p:\($0)" })
        XCTAssertEqual(PadButtons.changes(from: 0b1, to: 0b10).map(\.token), ["p:0", "p:1"])
    }

    func testMailbox() {
        for v in section("mailbox")["vectors"] as! [[String: Any]] {
            var mb = ControlMailbox()
            for o in v["ops"] as! [[String: Any]] {
                switch o["op"] as! String {
                case "merge": mb.merge(mailbox(o["update"] as! [String: Any]))
                case "clear": mb.clear()
                default: check(mb.take(), o["expect"] as! [String: Any], v["name"] as! String)
                }
            }
        }
    }

    private func command(_ d: [String: Any]) -> SessionInputCommand {
        let aim = (d["aimWorldPos"] as? [String: Double]).map { Vec2(x: $0["x"]!, z: $0["z"]!) }
        return SessionInputCommand(moveX: (d["moveX"] as! NSNumber).doubleValue, moveZ: (d["moveZ"] as! NSNumber).doubleValue,
                                   scrubHeld: d["scrubHeld"] as! Bool, aimWorldPos: aim, fireFlossRequested: d["fireFlossRequested"] as! Bool,
                                   fireRinseRequested: d["fireRinseRequested"] as! Bool, fireDiscloseRequested: d["fireDiscloseRequested"] as! Bool)
    }

    func testMergeCommand() {
        let c = section("command")
        let probe = c["probe"] as! [String: Double]
        for v in c["vectors"] as! [[String: Any]] {
            var state = ControlMergeState()
            for (i, s) in (v["steps"] as! [[String: Any]]).enumerated() {
                let got = ControlMerge.merge(command(s["base"] as! [String: Any]), mailbox(s["mailbox"] as! [String: Any]),
                                             probe: Vec2(x: probe["x"]!, z: probe["z"]!), flossLength: (c["flossLength"] as! NSNumber).doubleValue,
                                             zipActive: s["zipActive"] as! Bool,
                                             // A step that omits surgeAutoReady reads true (command._comment26a).
                                             surgeAutoReady: s["surgeAutoReady"] as? Bool ?? true, state: &state)
                let at = "\(v["name"] as! String) step \(i)"
                for (k, want) in s["expect"] as! [String: Any] {
                    switch k {
                    case "moveX": XCTAssertEqual(got.moveX, (want as! NSNumber).doubleValue, at)
                    case "moveZ": XCTAssertEqual(got.moveZ, (want as! NSNumber).doubleValue, at)
                    case "scrubHeld": XCTAssertEqual(got.scrubHeld, want as! Bool, at)
                    case "fireFlossRequested": XCTAssertEqual(got.fireFlossRequested, want as! Bool, at)
                    case "fireRinseRequested": XCTAssertEqual(got.fireRinseRequested, want as! Bool, at)
                    case "fireDiscloseRequested": XCTAssertEqual(got.fireDiscloseRequested, want as! Bool, at)
                    case "aimWorldPos":
                        XCTAssertEqual(got.aimWorldPos, (want as? [String: Double]).map { Vec2(x: $0["x"]!, z: $0["z"]!) }, at)
                    default: XCTFail("unknown command field \(k)")
                    }
                }
            }
        }
    }

    func testLegends() {
        let l = section("legend")
        for v in l["scheme"] as! [[String: Any]] {
            let i = v["inputs"] as! [String: Any]
            XCTAssertEqual(ControlLegend.scheme(lastGameplayFromPad: i["lastGameplayFromPad"] as! Bool, lastMoveWasArrow: i["lastMoveWasArrow"] as! Bool,
                                                lastPointerMs: (i["lastPointerMs"] as? NSNumber)?.doubleValue, nowMs: (i["nowMs"] as! NSNumber).doubleValue).rawValue,
                           v["expect"] as? String, v["name"] as! String)
        }
        for v in l["slot"] as! [[String: Any]] {
            let slot = ControlLegend.slot(ControlAction(rawValue: v["action"] as! String)!, scheme: ControlLegend.Scheme(rawValue: v["scheme"] as! String)!,
                                          table: table(.web, v["version"] as! String))
            XCTAssertEqual(slot, v["expect"] as? String, "\(v)")
            if let label = v["label"] as? String { XCTAssertEqual(PadGlyphTable.glyph(.xbox, token: slot ?? "")?.label, label) }
        }
    }

    func testLabels() {
        let l = section("labels")
        for pair in l["us"] as! [[String]] { XCTAssertEqual(ControlLegend.usKeyLabel(pair[0]), pair[1], pair[0]) }
        for row in ControlBindings.keyRows { XCTAssertNotNil(ControlLegend.usKeyLabel("k:\(row.hid.rawValue)"), row.name) }
        for m in 0...4 { XCTAssertNotNil(ControlLegend.usKeyLabel("m:\(m)")) }
        for v in l["learn"] as! [[String: Any]] {
            let mods = v["mods"] as! [String: Bool]
            XCTAssertEqual(ControlLegend.learnKeyLabel(v["key"] as! String, shift: mods["shift"] ?? false, alt: mods["alt"] ?? false,
                                                       altGraph: mods["altGraph"] ?? false), v["expect"] as? String, "\(v)")
        }
        for v in l["shown"] as! [[String: Any]] {
            XCTAssertEqual(ControlLegend.keyLabel(v["token"] as! String, learned: v["learned"] as! [String: String]), v["expect"] as? String)
        }
        for t in l["spoken"] as! [[String]] { XCTAssertEqual(ControlLegend.spokenKeyName(t[0], printed: t[1]), t[2]) }
        for v in l["fill"] as! [[String: Any]] {
            XCTAssertEqual(ControlLegend.fillLabels(v["template"] as! String, v["labels"] as! [String]), v["expect"] as? String)
        }
        for pair in l["compactToast"] as! [[String]] {
            XCTAssertEqual(compactToastText(pair[0], compactViewport: true), pair[1])
            XCTAssertEqual(compactToastText(pair[0], compactViewport: false), pair[0])
        }
    }

    func testGlyphFamilies() {
        let g = section("glyphs")
        for t in g["ids"] as! [[String]] { XCTAssertEqual(PadGlyphTable.family(gamepadID: t[0], mapping: t[1]).rawValue, t[2], t[0]) }
        for t in g["categories"] as! [[String]] { XCTAssertEqual(PadGlyphTable.family(productCategory: t[0]).rawValue, t[1], t[0]) }
        let fixture = g["table"] as! [String: [[String: String]]]
        XCTAssertEqual(Set(fixture.keys), Set(PadFamily.allCases.map(\.rawValue)))
        for family in PadFamily.allCases {
            let rows = PadGlyphTable.table[family]!
            XCTAssertEqual(rows.count, 16)
            XCTAssertEqual(rows.map { ["label": $0.label, "spoken": $0.spoken, "symbol": $0.symbol] }, fixture[family.rawValue], family.rawValue)
        }
        XCTAssertEqual(PadFamily.allCases.map { PadGlyphTable.glyph($0, 0)!.spoken }, ["A", "Cross", "B", "bottom face button"])
        for v in g["resolve"] as! [[String: Any]] {
            let got = PadGlyphTable.resolve(choice: PadGlyphs(rawValue: v["choice"] as! String)!,
                                            detected: (v["detected"] as? String).flatMap(PadFamily.init(rawValue:)),
                                            lastSeen: (v["lastSeen"] as? String).flatMap(PadFamily.init(rawValue:)),
                                            host: PadGlyphTable.Host(rawValue: v["host"] as! String)!)
            XCTAssertEqual(got.rawValue, v["expect"] as? String, "\(v)")
        }
    }

    /// A24r: what the render step reads is plain values, and the step never touches the resolver or
    /// the stored settings.
    func testRenderThreadProof() throws {
        for value in [Mirror(reflecting: ControlMailbox()), Mirror(reflecting: ControlMergeState())] {
            for child in value.children {
                XCTAssertTrue(child.value is Bool || child.value is Double || child.value is Int, "\(child.label ?? "?") is \(type(of: child.value))")
            }
        }
        let src = try String(contentsOf: ControlMergeTests.root.appendingPathComponent("native-apple/MouthLifeApp/Render/MouthLifeSceneController.swift"), encoding: .utf8)
        let start = try XCTUnwrap(src.range(of: "public func renderer(_ renderer: any SCNSceneRenderer, updateAtTime time: TimeInterval)"))
        let end = try XCTUnwrap(src.range(of: "private func syncStageEntities(", range: start.upperBound..<src.endIndex))
        let step = src[start.lowerBound..<end.lowerBound]
        for banned in ["ControlResolver", "ControlSettings", "UserDefaults", "ControlModel", "BindingTable", "StageControls", "TIS", "UCKeyTranslate"] { XCTAssertFalse(step.contains(banned), banned) }
    }
}
