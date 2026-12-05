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
        e.padActive = d["padActive"] as? Bool ?? false
        e.touchSeen = d["touchSeen"] as? Bool ?? false
        return e
    }

    // MARK: F5.1 (Q2), one rule for the How to Play guide and the Controls screen

    private typealias Pad = ControlsGuide.PadFact

    func testThePadNameComesFromTheFirstControllerWithAnExtendedGamepad() {
        XCTAssertNil(ControlsGuide.padName([]))
        XCTAssertNil(ControlsGuide.padName([Pad(name: "Siri Remote", extendedGamepad: false)]))
        XCTAssertEqual(ControlsGuide.padName([Pad(name: "Phantom", extendedGamepad: true)]), "Phantom")
        XCTAssertEqual(ControlsGuide.padName([Pad(name: nil, extendedGamepad: true)]), "Controller", "the web's fallback name")
        XCTAssertEqual(ControlsGuide.padName([Pad(name: "Siri Remote", extendedGamepad: false), Pad(name: "DualSense", extendedGamepad: true)]),
                       "DualSense")
    }

    func testNativeEnvironmentIsTheControlsScreens() {
        let ipad = ControlsGuide.nativeEnv(platform: .ipad, keyboardAttached: false, padName: nil, lastGameplayInput: nil)
        XCTAssertEqual(ipad.platform, .ipad)
        XCTAssertFalse(ipad.keyboardSeen)
        XCTAssertTrue(ipad.iosKeyboard)
        XCTAssertTrue(ipad.iosController)
        XCTAssertFalse(ipad.padActive, "native Home has no controller route: only the last gameplay input picks the pad")
        XCTAssertFalse(ipad.touchSeen)
        XCTAssertTrue(ControlsGuide.nativeEnv(platform: .ipad, keyboardAttached: true, padName: nil, lastGameplayInput: nil).keyboardSeen)
        XCTAssertTrue(ControlsGuide.nativeEnv(platform: .mac, keyboardAttached: false, padName: nil, lastGameplayInput: nil).keyboardSeen,
                      "a Mac always has a keyboard")
        let mac = ControlsGuide.nativeEnv(platform: .mac, keyboardAttached: true, padName: "Pad", lastGameplayInput: .pad)
        XCTAssertEqual(mac.padName, "Pad")
        XCTAssertEqual(mac.lastGameplayInput, .pad)
    }

    func testAPhantomControllerGivesTouchOnIPadUntilItIsTheLastGameplayInput() {
        // The iOS 27.2 iPad simulator reports an extended gamepad with nothing connected (QA Q2).
        let phantom = ControlsGuide.padName([Pad(name: "Phantom", extendedGamepad: true)])
        let env = ControlsGuide.nativeEnv(platform: .ipad, keyboardAttached: false, padName: phantom, lastGameplayInput: nil)
        XCTAssertEqual(ControlsGuide.opensOn(env), .touch)
        XCTAssertEqual(TutorialGuide.scheme(for: ControlsGuide.opensOn(env)), .touch)
        let played = ControlsGuide.nativeEnv(platform: .ipad, keyboardAttached: false, padName: phantom, lastGameplayInput: .pad)
        XCTAssertEqual(ControlsGuide.opensOn(played), .pad)
        XCTAssertEqual(TutorialGuide.scheme(for: ControlsGuide.opensOn(played)), .pad)
        // The same simulator with its hardware keyboard on: keys in both screens (R5).
        let keyboard = ControlsGuide.nativeEnv(platform: .ipad, keyboardAttached: true, padName: phantom, lastGameplayInput: nil)
        XCTAssertEqual(ControlsGuide.opensOn(keyboard), .kbm)
        XCTAssertEqual(TutorialGuide.scheme(for: ControlsGuide.opensOn(keyboard)), .keys)
        // A Mac with the phantom: keys.
        let mac = ControlsGuide.nativeEnv(platform: .mac, keyboardAttached: true, padName: phantom, lastGameplayInput: nil)
        XCTAssertEqual(TutorialGuide.scheme(for: ControlsGuide.opensOn(mac)), .keys)
        // The last gameplay input is the pad but none is connected now: not the pad.
        let gone = ControlsGuide.nativeEnv(platform: .ipad, keyboardAttached: false, padName: nil, lastGameplayInput: .pad)
        XCTAssertEqual(ControlsGuide.opensOn(gone), .touch)
    }

    func testTheGuideSchemeOfEachInput() {
        XCTAssertEqual(TutorialGuide.scheme(for: .touch), .touch)
        XCTAssertEqual(TutorialGuide.scheme(for: .kbm), .keys)
        XCTAssertEqual(TutorialGuide.scheme(for: .pad), .pad)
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

    /// Interim guard (J5, rewritten by 2.4): the Mac stage reads the live table, so the guide and the
    /// game agree by construction. The viewport and the pad adapter no longer carry key or button maps
    /// of their own, and the runtime table is `effectiveTable(ControlModel.parse(stored), .mac,
    /// ControlModel.defaultsVersion)` (`StageControls`). `legacyMacAction` stays as the fixture's
    /// record of today's keys and still equals `defaults.legacy`.
    func testTodaysMacInputEqualsTheLegacyDefaults() throws {
        let legacy = ControlBindings.defaults(.legacy, .mac)
        for row in ControlBindings.keyRows {
            let token = "k:\(row.hid.rawValue)"
            let fromTable = ControlAction.allCases.first { legacy[.kbm, $0].contains(token) }
            XCTAssertEqual(ControlBindings.legacyMacAction(hid: row.hid), fromTable, row.name)
        }
        // DESIGN-212 F4: 2.12 plays the v2 defaults, so no stored value is the lsemi table (legacyMacAction stays the record above).
        XCTAssertEqual(StageControls(stored: nil, platform: .mac).table, ControlBindings.defaults(.lsemi, .mac), "no stored value: the v2 table")
        XCTAssertEqual(StageControls(stored: nil, platform: .mac).table,
                       ControlBindings.effectiveTable(ControlModel.parse(nil), platform: .mac, version: ControlModel.defaultsVersion))
        let app = ControlMergeTests.root.appendingPathComponent("native-apple/MouthLifeApp/Render")
        for file in ["MouthLife3DViewport.swift", "StageGamepad.swift", "MouthLifeSceneController.swift"] {
            let src = try String(contentsOf: app.appendingPathComponent(file), encoding: .utf8)
            for stale in ["legacyMacAction", "macAction(", "MacStageGamepadState", "MacStageGamepadInput", "KeyboardStageActions"] {
                XCTAssertFalse(src.contains(stale), "\(file) still reads \(stale)")
            }
        }
        let scene = try String(contentsOf: app.appendingPathComponent("MouthLifeSceneController.swift"), encoding: .utf8)
        XCTAssertTrue(scene.contains("StageControls(stored: ControlSettingsStore().raw(), platform: .mac)"), "the one owner reads the stored value")
        XCTAssertFalse(scene.contains(".legacy"), "the stage never names the legacy defaults: it reads ControlModel.defaultsVersion")
        let pad = try String(contentsOf: app.appendingPathComponent("StageGamepad.swift"), encoding: .utf8)
        XCTAssertTrue(pad.contains("PadSampler"), "the pad goes through the shared sampler and the table")
        XCTAssertFalse(FileManager.default.fileExists(atPath: ControlMergeTests.root.appendingPathComponent("native-apple/Sources/MouthLifeCore/MacStageGamepadInput.swift").path))
    }
}
