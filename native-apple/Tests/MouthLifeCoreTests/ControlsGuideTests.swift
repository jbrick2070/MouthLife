import Foundation
import XCTest
@testable import MouthLifeCore

/// Slice 2.2g-a: the Controls screen's content model (A35). Its twin is tests/controlsGuide.test.ts;
/// both read tests/fixtures/controlBindings.json, guide.
final class ControlsGuideTests: XCTestCase {
    static var guide: [String: Any] { ControlModelTests.json["guide"] as! [String: Any] }

    private func env(_ d: [String: Any]) -> ControlsGuide.Env {
        var e = ControlsGuide.Env(platform: ControlsGuide.Platform(rawValue: d["platform"] as! String)!)
        e.coarse = d["coarse"] as! Bool
        e.fine = d["fine"] as! Bool
        e.maxTouchPoints = d["maxTouchPoints"] as! Int
        e.keyboardSeen = d["keyboardSeen"] as! Bool
        e.padName = d["padName"] as? String
        e.lastGameplayInput = (d["lastGameplayInput"] as? String).flatMap(ControlsGuide.Input.init(rawValue:))
        e.iosKeyboard = d["iosKeyboard"] as! Bool
        e.iosController = d["iosController"] as! Bool
        return e
    }

    func testInputsAndWhereItOpens() {
        for v in Self.guide["inputs"] as! [[String: Any]] {
            let e = env(v["env"] as! [String: Any])
            let want = (v["inputs"] as! [[Any]]).map { "\($0[0] as! String)|\(($0[1] as? String) ?? "-")" }
            XCTAssertEqual(ControlsGuide.inputs(e).map { "\($0.input.rawValue)|\($0.status?.rawValue ?? "-")" }, want, v["name"] as! String)
            XCTAssertEqual(ControlsGuide.opensOn(e).rawValue, v["opensOn"] as? String, v["name"] as! String)
        }
    }

    func testHowButtonsWork() {
        for v in Self.guide["block"] as! [[String: Any]] {
            let got = ControlsGuide.howButtonsWork(env(v["env"] as! [String: Any]), input: ControlsGuide.Input(rawValue: v["input"] as! String)!,
                                                   scrubMode: ScrubMode(rawValue: v["scrubMode"] as! String)!,
                                                   flossMode: (v["flossMode"] as? String).flatMap(FlossMode.init(rawValue:)) ?? .tap,
                                                   surgeMode: (v["surgeMode"] as? String).flatMap(SurgeMode.init(rawValue:)) ?? .press,
                                                   surgeAutoFireAvailable: v["surgeAutoFireAvailable"] as? Bool ?? ControlModel.surgeAutoFireAvailable)
            let e = v["expect"] as! [String: Any]
            let name = v["name"] as! String
            XCTAssertEqual(got.touchLine, e["touchLine"] as! Bool, name)
            func same(_ choices: [String]?, _ value: String?, _ key: String) {
                if let want = e[key] as? [String: Any] {
                    XCTAssertEqual(choices, want["choices"] as? [String], "\(name): \(key)")
                    XCTAssertEqual(value, want["value"] as? String, "\(name): \(key)")
                } else {
                    XCTAssertNil(choices, "\(name): \(key)")
                }
            }
            same(got.scrub?.choices.map(\.rawValue), got.scrub?.value.rawValue, "scrub")
            same(got.floss?.choices.map(\.rawValue), got.floss?.value.rawValue, "floss")
            same(got.surge?.choices.map(\.rawValue), got.surge?.value.rawValue, "surge")
        }
    }

    /// The fixture's row object for a Swift row, so the two can be compared as dictionaries.
    private func json(_ row: ControlsGuide.Row) -> NSDictionary {
        switch row {
        case let .move(tokens, stick):
            var d: [String: Any] = ["kind": "move", "tokens": Dictionary(uniqueKeysWithValues: tokens.map { ($0.key.rawValue, $0.value) })]
            if let stick { d["stick"] = stick.rawValue }
            return d as NSDictionary
        case let .action(a, tokens, note):
            var d: [String: Any] = ["kind": "action", "action": a.rawValue, "tokens": tokens]
            if note { d["note"] = "scrubsWhileYouMove" }
            return d as NSDictionary
        case let .fixed(id, stick):
            var d: [String: Any] = ["kind": "fixed", "id": id.rawValue]
            if let stick { d["stick"] = stick.rawValue }
            return d as NSDictionary
        case let .touch(id, steer):
            var d: [String: Any] = ["kind": "touch", "id": id.rawValue]
            if let steer { d["steer"] = steer }
            return d as NSDictionary
        }
    }

    func testRows() {
        for v in Self.guide["rows"] as! [[String: Any]] {
            let platform = ControlsGuide.Platform(rawValue: v["platform"] as! String)!
            let tablePlatform: ControlPlatform = platform == .web ? .web : platform == .mac ? .mac : .ios
            var o = ControlsGuide.Options(platform: platform,
                                          table: ControlBindings.effectiveTable(ControlModel.parse(nil), platform: tablePlatform, version: .legacy))
            o.scrubMode = ScrubMode(rawValue: v["scrubMode"] as! String)!
            o.swapSticks = v["swapSticks"] as! Bool
            o.steer = v["steer"] as! Bool
            o.duoFoldSeen = v["duoFoldSeen"] as! Bool
            let got = ControlsGuide.rows(ControlsGuide.Input(rawValue: v["input"] as! String)!, o)
                .map { ["group": $0.group.rawValue, "rows": $0.rows.map(json)] as NSDictionary }
            XCTAssertEqual(got, (v["expect"] as! [[String: Any]]).map { $0 as NSDictionary }, v["name"] as! String)
        }
    }

    func testOptionsAndSteer() {
        for t in Self.guide["options"] as! [[Any]] {
            XCTAssertEqual(ControlsGuide.options(ControlsGuide.Input(rawValue: t[1] as! String)!, platform: ControlsGuide.Platform(rawValue: t[0] as! String)!,
                                                 duoFoldSeen: t[2] as! Bool).map(\.rawValue), t[3] as? [String], "\(t)")
        }
        for t in Self.guide["steer"] as! [[Any]] {
            XCTAssertEqual(ControlsGuide.steerEnabled(stored: t[0] as? String, coarse: t[1] as! Bool), t[2] as! Bool, "\(t)")
        }
    }

    /// Interim guard (J5): until 2.4 routes the Mac through the table, the keys and buttons the game
    /// reads are `legacyMacAction` and `MacStageGamepadState`. They must equal `defaults.legacy`, so the
    /// guide cannot disagree with the game.
    func testTodaysMacInputEqualsTheLegacyDefaults() throws {
        let legacy = ControlBindings.defaults(.legacy, .mac)
        for row in ControlBindings.keyRows {
            let token = "k:\(row.hid.rawValue)"
            let fromTable = ControlAction.allCases.first { legacy[.kbm, $0].contains(token) }
            XCTAssertEqual(ControlBindings.legacyMacAction(hid: row.hid), fromTable, row.name)
        }
        let src = try String(contentsOf: ControlMergeTests.root.appendingPathComponent("native-apple/Sources/MouthLifeCore/MacStageGamepadInput.swift"), encoding: .utf8)
        let names = ["p:0": ".a", "p:1": ".b", "p:2": ".x", "p:3": ".y", "p:4": ".leftShoulder", "p:5": ".rightShoulder", "p:9": ".menu",
                     "p:12": ".up", "p:13": ".down", "p:14": ".left", "p:15": ".right"]
        XCTAssertEqual(legacy[.pad, .floss], ["p:2", "p:5"])
        XCTAssertTrue(src.contains("private static let flossButtons: Buttons = [\(legacy[.pad, .floss].map { names[$0]! }.joined(separator: ", "))]"))
        XCTAssertTrue(src.contains("private static let surgeButtons: Buttons = [\(legacy[.pad, .surge].map { names[$0]! }.joined(separator: ", "))]"))
        XCTAssertEqual(legacy[.pad, .scrub], ["p:0", "p:7"])
        XCTAssertTrue(src.contains("input.scrub = sample.buttons.contains(\(names["p:0"]!)) || triggerHeld"))
        XCTAssertTrue(src.contains("input.scan = !previous.contains(\(names[legacy[.pad, .scan][0]]!)) && sample.buttons.contains(\(names[legacy[.pad, .scan][0]]!))"))
        XCTAssertTrue(src.contains("sample.buttons.contains(\(names[legacy[.pad, .pause][0]]!))"))
        for (action, sign) in [(ControlAction.moveRight, "right"), (.moveLeft, "left"), (.moveDown, "down"), (.moveUp, "up")] {
            XCTAssertEqual(names[legacy[.pad, action][0]], ".\(sign)")
        }
    }
}
